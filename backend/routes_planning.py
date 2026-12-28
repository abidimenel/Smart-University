import uuid
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException
from fastapi.responses import StreamingResponse
from sqlalchemy import or_
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from auth import get_current_user, require_staff
from database import SessionLocal, commit_or_409, get_db, get_or_404, register_crud
from export_service import build_excel, build_pdf
from routes_ops import log_action, notify_users
from models import (
    BesoinCours,
    Contrainte,
    DisponibiliteEnseignant,
    Enseignant,
    Filiere,
    Groupe,
    Niveau,
    Salle,
    Seance,
    User,
)
from schemas import (
    BesoinCoursIn,
    BesoinCoursRead,
    ContrainteIn,
    ContrainteRead,
    GenerateRequest,
    SeanceCalendarRead,
    SeanceIn,
)
from solver import get_department_group_ids, solve_timetable
from solver_adapter import build_solver_input, get_slots_and_days

router = APIRouter(prefix="/api/planning", tags=["planning"])


# US-12 & US-13
register_crud(router, "plan", "/besoins", BesoinCours, BesoinCoursIn, BesoinCoursRead, get_current_user, require_staff)
register_crud(router, "plan", "/contraintes", Contrainte, ContrainteIn, ContrainteRead, get_current_user, require_staff)


# US-14 & US-25: Weekly calendar query with filters (non-staff only sees published sessions)
@router.get("/calendar", response_model=list[SeanceCalendarRead])
def get_calendar(
    enseignant_id: int | None = None,
    groupe_id: int | None = None,
    salle_id: int | None = None,
    matiere_id: int | None = None,
    departement_id: int | None = None,
    periode_id: int | None = None,
    statut: str | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    q = db.query(Seance)
    if user.role not in ("admin", "responsable"):
        q = q.filter(Seance.statut == "publie")
    elif statut:
        q = q.filter(Seance.statut == statut)
    if enseignant_id is not None:
        q = q.filter(Seance.enseignant_id == enseignant_id)
    if groupe_id is not None:
        q = q.filter(Seance.groupe_id == groupe_id)
    if salle_id is not None:
        q = q.filter(Seance.salle_id == salle_id)
    if matiere_id is not None:
        q = q.filter(Seance.matiere_id == matiere_id)
    if departement_id is not None:
        q = (
            q.join(Groupe, Seance.groupe_id == Groupe.id)
            .join(Niveau, Groupe.niveau_id == Niveau.id)
            .join(Filiere, Niveau.filiere_id == Filiere.id)
            .filter(Filiere.departement_id == departement_id)
        )
    if periode_id is not None:
        q = q.filter(Seance.periode_id == periode_id)
    return [
        SeanceCalendarRead.from_orm_enriched(s)
        for s in q.order_by(Seance.jour, Seance.heure_debut).all()
    ]


# US-27 & US-28: Student / Teacher portal timetable + weekly workload
@router.get("/my-timetable")
def get_my_timetable(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    q = db.query(Seance).filter(Seance.statut == "publie")
    if user.role == "etudiant":
        if not user.groupe_id:
            return {"sessions": [], "total_hours": 0.0, "has_group": False}
        grp = db.get(Groupe, user.groupe_id)
        if not grp:
            return {"sessions": [], "total_hours": 0.0, "has_group": False}
        group_ids = [grp.id] + ([grp.parent_id] if grp.parent_id else [])
        q = q.filter(Seance.groupe_id.in_(group_ids))
    elif user.role == "enseignant":
        ens = (
            db.query(Enseignant)
            .filter(or_(Enseignant.user_id == user.id, Enseignant.email == user.email))
            .first()
        )
        if not ens:
            return {"sessions": [], "total_hours": 0.0, "has_group": True}
        q = q.filter(Seance.enseignant_id == ens.id)

    sessions = q.order_by(Seance.jour, Seance.heure_debut).all()
    total_mins = 0
    for s in sessions:
        h1, m1 = map(int, s.heure_debut.split(":"))
        h2, m2 = map(int, s.heure_fin.split(":"))
        total_mins += (h2 * 60 + m2) - (h1 * 60 + m1)

    return {
        "sessions": [SeanceCalendarRead.from_orm_enriched(s) for s in sessions],
        "total_hours": round(total_mins / 60, 2),
        "has_group": True,
    }


@router.get("/dashboard")
def get_dashboard(db: Session = Depends(get_db), _=Depends(require_staff)):
    seances = db.query(Seance).all()
    rooms = db.query(Salle).order_by(Salle.nom).all()
    teachers = db.query(Enseignant).order_by(Enseignant.nom).all()

    room_counts: dict[int, int] = {}
    teacher_mins: dict[int, int] = {}
    teacher_counts: dict[int, int] = {}
    for s in seances:
        room_counts[s.salle_id] = room_counts.get(s.salle_id, 0) + 1
        teacher_counts[s.enseignant_id] = teacher_counts.get(s.enseignant_id, 0) + 1
        h1, m1 = map(int, s.heure_debut.split(":"))
        h2, m2 = map(int, s.heure_fin.split(":"))
        teacher_mins[s.enseignant_id] = teacher_mins.get(s.enseignant_id, 0) + ((h2 * 60 + m2) - (h1 * 60 + m1))

    return {
        "counts": {
            "seances": len(seances),
            "brouillons": sum(1 for s in seances if s.statut == "brouillon"),
            "valides": sum(1 for s in seances if s.statut == "valide"),
            "publies": sum(1 for s in seances if s.statut == "publie"),
            "groupes": db.query(Groupe).count(),
            "enseignants": len(teachers),
            "salles": len(rooms),
            "besoins": db.query(BesoinCours).count(),
        },
        "rooms": sorted(
            [{"nom": r.nom, "type": r.type, "seances": room_counts.get(r.id, 0)} for r in rooms],
            key=lambda x: x["seances"],
            reverse=True,
        ),
        "teachers": sorted(
            [
                {
                    "nom": f"{t.prenom} {t.nom}",
                    "seances": teacher_counts.get(t.id, 0),
                    "hours": round(teacher_mins.get(t.id, 0) / 60, 2),
                }
                for t in teachers
            ],
            key=lambda x: x["hours"],
            reverse=True,
        ),
    }


def _suggest_slots(
    db: Session, body: SeanceIn, exclude_id: int | None = None, limit: int = 5
) -> list[dict]:
    """US-18: Find free (jour, heure_debut, heure_fin) slots for teacher, room, and group."""
    days, slots = get_slots_and_days(db, body.periode_id)
    busy = db.query(Seance).filter(
        or_(
            Seance.enseignant_id == body.enseignant_id,
            Seance.salle_id == body.salle_id,
            Seance.groupe_id == body.groupe_id,
        )
    )
    if body.periode_id is not None:
        busy = busy.filter(Seance.periode_id == body.periode_id)
    if exclude_id is not None:
        busy = busy.filter(Seance.id != exclude_id)
    busy_list = busy.all()

    unavail = (
        db.query(DisponibiliteEnseignant)
        .filter(
            DisponibiliteEnseignant.enseignant_id == body.enseignant_id,
            DisponibiliteEnseignant.type == "indisponible",
        )
        .all()
    )

    suggestions = []
    for d in days:
        for h_deb, h_fin in slots:
            if d == body.jour and h_deb == body.heure_debut:
                continue
            has_seance = any(
                s.jour == d and s.heure_debut < h_fin and s.heure_fin > h_deb for s in busy_list
            )
            has_unavail = any(
                u.jour == d and u.heure_debut < h_fin and u.heure_fin > h_deb for u in unavail
            )
            if not has_seance and not has_unavail:
                suggestions.append({"jour": d, "heure_debut": h_deb, "heure_fin": h_fin})
                if len(suggestions) >= limit:
                    return suggestions
    return suggestions


def _validate_seance(db: Session, body: SeanceIn, exclude_id: int | None = None):
    """US-16, US-17 & US-18: Check capacity, room type, teacher unavailability, and overlaps."""
    salle = db.get(Salle, body.salle_id)
    groupe = db.get(Groupe, body.groupe_id)
    if not salle or not groupe:
        raise HTTPException(404, "Salle ou groupe introuvable")

    if groupe.effectif > salle.capacite:
        raise HTTPException(
            400,
            f"Capacité insuffisante : {salle.nom} ({salle.capacite} places) < {groupe.nom} ({groupe.effectif} étudiants)",
        )
    if body.type_seance and salle.type != body.type_seance:
        raise HTTPException(
            400,
            f"Type de salle incompatible : {salle.nom} est '{salle.type}', requis '{body.type_seance}'",
        )

    # Teacher unavailability check
    unavail = (
        db.query(DisponibiliteEnseignant)
        .filter(
            DisponibiliteEnseignant.enseignant_id == body.enseignant_id,
            DisponibiliteEnseignant.type == "indisponible",
            DisponibiliteEnseignant.jour == body.jour,
            DisponibiliteEnseignant.heure_debut < body.heure_fin,
            DisponibiliteEnseignant.heure_fin > body.heure_debut,
        )
        .first()
    )
    if unavail:
        raise HTTPException(
            409,
            {
                "message": f"Enseignant indisponible sur {body.jour} {body.heure_debut}-{body.heure_fin}",
                "suggestions": _suggest_slots(db, body, exclude_id),
            },
        )

    q = db.query(Seance).filter(
        Seance.jour == body.jour,
        Seance.heure_debut < body.heure_fin,
        Seance.heure_fin > body.heure_debut,
        or_(
            Seance.enseignant_id == body.enseignant_id,
            Seance.salle_id == body.salle_id,
            Seance.groupe_id == body.groupe_id,
        ),
    )
    if body.periode_id is not None:
        q = q.filter(Seance.periode_id == body.periode_id)
    if exclude_id is not None:
        q = q.filter(Seance.id != exclude_id)

    conflicts = q.all()
    if conflicts:
        reasons = []
        if any(c.enseignant_id == body.enseignant_id for c in conflicts):
            reasons.append("Enseignant")
        if any(c.salle_id == body.salle_id for c in conflicts):
            reasons.append("Salle")
        if any(c.groupe_id == body.groupe_id for c in conflicts):
            reasons.append("Groupe")
        raise HTTPException(
            409,
            {
                "message": f"Conflit d'horaire ({', '.join(reasons)}) sur {body.jour} {body.heure_debut}-{body.heure_fin}",
                "suggestions": _suggest_slots(db, body, exclude_id),
            },
        )


def _recipients_for_seances(db: Session, seances: list[Seance]) -> set[int]:
    """Find user IDs of students in the affected groups and teachers."""
    groupe_ids = {s.groupe_id for s in seances}
    ens_ids = {s.enseignant_id for s in seances}
    user_ids: set[int] = set()
    if groupe_ids:
        child_gids = [gid for (gid,) in db.query(Groupe.id).filter(Groupe.parent_id.in_(groupe_ids)).all()]
        all_gids = groupe_ids | set(child_gids)
        for (uid,) in db.query(User.id).filter(User.groupe_id.in_(all_gids)).all():
            user_ids.add(uid)
    if ens_ids:
        for ens in db.query(Enseignant).filter(Enseignant.id.in_(ens_ids)).all():
            if ens.user_id:
                user_ids.add(ens.user_id)
            elif ens.email:
                u = db.query(User.id).filter(User.email == ens.email).first()
                if u:
                    user_ids.add(u[0])
    return user_ids


def _export_sessions(
    db: Session,
    user: User,
    enseignant_id: int | None,
    groupe_id: int | None,
    salle_id: int | None,
    matiere_id: int | None,
    departement_id: int | None,
    periode_id: int | None,
) -> list[SeanceCalendarRead]:
    if user.role in ("etudiant", "enseignant"):
        return get_my_timetable(db=db, user=user)["sessions"]
    return get_calendar(
        enseignant_id=enseignant_id,
        groupe_id=groupe_id,
        salle_id=salle_id,
        matiere_id=matiere_id,
        departement_id=departement_id,
        periode_id=periode_id,
        db=db,
        user=user,
    )


@router.get("/export/excel")
def export_excel_route(
    enseignant_id: int | None = None,
    groupe_id: int | None = None,
    salle_id: int | None = None,
    matiere_id: int | None = None,
    departement_id: int | None = None,
    periode_id: int | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    sessions = _export_sessions(db, user, enseignant_id, groupe_id, salle_id, matiere_id, departement_id, periode_id)
    buf = build_excel(sessions, "Emploi du Temps - iTeam University")
    return StreamingResponse(
        buf,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": "attachment; filename=emploi_du_temps.xlsx"},
    )


@router.get("/export/pdf")
def export_pdf_route(
    enseignant_id: int | None = None,
    groupe_id: int | None = None,
    salle_id: int | None = None,
    matiere_id: int | None = None,
    departement_id: int | None = None,
    periode_id: int | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    sessions = _export_sessions(db, user, enseignant_id, groupe_id, salle_id, matiere_id, departement_id, periode_id)
    buf = build_pdf(sessions, "Emploi du Temps - iTeam University")
    return StreamingResponse(
        buf,
        media_type="application/pdf",
        headers={"Content-Disposition": "attachment; filename=emploi_du_temps.pdf"},
    )


@router.post("/seances", response_model=SeanceCalendarRead, status_code=201)
def create_seance(body: SeanceIn, db: Session = Depends(get_db), user: User = Depends(require_staff)):
    _validate_seance(db, body)
    s = Seance(**body.model_dump(exclude={"type_seance"}))
    db.add(s)
    log_action(db, user, "CREATE_SEANCE", f"{body.jour} {body.heure_debut}-{body.heure_fin}")
    commit_or_409(db, s)
    return SeanceCalendarRead.from_orm_enriched(s)


@router.put("/seances/{seance_id}", response_model=SeanceCalendarRead)
def update_seance(
    seance_id: int, body: SeanceIn, db: Session = Depends(get_db), user: User = Depends(require_staff)
):
    s = db.get(Seance, seance_id)
    if not s:
        raise HTTPException(404, "Séance introuvable")
    was_published = s.statut == "publie"
    _validate_seance(db, body, exclude_id=seance_id)
    for k, v in body.model_dump(exclude={"type_seance"}).items():
        setattr(s, k, v)
    log_action(db, user, "UPDATE_SEANCE", f"Séance #{seance_id} -> {body.jour} {body.heure_debut}")
    if was_published or s.statut == "publie":
        notify_users(
            db,
            _recipients_for_seances(db, [s]),
            "Modification d'une séance",
            f"Séance déplacée/modifiée : {s.jour} {s.heure_debut}-{s.heure_fin}.",
        )
    commit_or_409(db, s)
    return SeanceCalendarRead.from_orm_enriched(s)


# US-19: Draft state validation / cancellation (must come before /seances/{seance_id})
@router.post("/seances/validate-drafts")
def validate_drafts(periode_id: int | None = None, db: Session = Depends(get_db), user: User = Depends(require_staff)):
    q = db.query(Seance).filter(Seance.statut == "brouillon")
    if periode_id is not None:
        q = q.filter(Seance.periode_id == periode_id)
    count = q.update({"statut": "valide"}, synchronize_session=False)
    log_action(db, user, "VALIDATE_DRAFTS", f"{count} séance(s) validée(s)")
    db.commit()
    return {"validated": count}


@router.delete("/seances/drafts")
def cancel_drafts(periode_id: int | None = None, db: Session = Depends(get_db), user: User = Depends(require_staff)):
    q = db.query(Seance).filter(Seance.statut == "brouillon")
    if periode_id is not None:
        q = q.filter(Seance.periode_id == periode_id)
    count = q.delete(synchronize_session=False)
    log_action(db, user, "CANCEL_DRAFTS", f"{count} brouillon(s) annulé(s)")
    db.commit()
    return {"cancelled": count}


# US-26 & US-29: Publish validated sessions + notify
@router.post("/seances/publish")
def publish_sessions(periode_id: int | None = None, db: Session = Depends(get_db), user: User = Depends(require_staff)):
    q = db.query(Seance).filter(Seance.statut == "valide")
    if periode_id is not None:
        q = q.filter(Seance.periode_id == periode_id)
    target_seances = q.all()
    for s in target_seances:
        s.statut = "publie"
    notify_users(
        db,
        _recipients_for_seances(db, target_seances),
        "Emploi du temps publié",
        f"{len(target_seances)} nouvelle(s) séance(s) publiée(s).",
    )
    log_action(db, user, "PUBLISH_TIMETABLE", f"{len(target_seances)} séance(s) publiée(s)")
    db.commit()
    return {"published": len(target_seances)}


@router.delete("/seances/{seance_id}", status_code=204)
def delete_seance(seance_id: int, db: Session = Depends(get_db), user: User = Depends(require_staff)):
    s = db.get(Seance, seance_id)
    if not s:
        raise HTTPException(404, "Séance introuvable")
    if s.statut == "publie":
        notify_users(
            db,
            _recipients_for_seances(db, [s]),
            "Séance annulée",
            f"La séance du {s.jour} {s.heure_debut}-{s.heure_fin} a été annulée.",
        )
    log_action(db, user, "DELETE_SEANCE", f"Séance #{seance_id} supprimée")
    db.delete(s)
    db.commit()


# US-20: Solver adapter preview
@router.get("/solver-preview")
def solver_preview(periode_id: int | None = None, db: Session = Depends(get_db), _=Depends(require_staff)):
    return build_solver_input(db, periode_id)


# US-21, US-22 & US-23: Background timetable generation
# shortcut: in-memory job store; move to DB/Redis if running multiple uvicorn workers
JOBS: dict[str, dict] = {}


def _run_generation_job(job_id: str, req: GenerateRequest):
    JOBS[job_id] = {"job_id": job_id, "status": "running", "progress": 25, "created": 0, "message": "Résolution OR-Tools..."}
    db = SessionLocal()
    try:
        if req.clear_drafts:
            q = db.query(Seance).filter(Seance.statut == "brouillon")
            if req.periode_id is not None:
                q = q.filter(Seance.periode_id == req.periode_id)
            if req.scope == "groupe" and req.target_id is not None:
                q = q.filter(Seance.groupe_id == req.target_id)
            elif req.scope == "departement" and req.target_id is not None:
                dept_gids = get_department_group_ids(db, req.target_id)
                q = q.filter(Seance.groupe_id.in_(dept_gids))
            q.delete(synchronize_session=False)
            db.commit()

        sessions, msg = solve_timetable(db, req.periode_id, req.scope, req.target_id)
        JOBS[job_id]["progress"] = 80
        if not sessions:
            JOBS[job_id] = {"job_id": job_id, "status": "failed", "progress": 100, "created": 0, "message": msg}
            return

        for s in sessions:
            db.add(Seance(**s))
        db.commit()
        JOBS[job_id] = {"job_id": job_id, "status": "done", "progress": 100, "created": len(sessions), "message": msg}
    except Exception as exc:
        db.rollback()
        JOBS[job_id] = {"job_id": job_id, "status": "failed", "progress": 100, "created": 0, "message": str(exc)}
    finally:
        db.close()


@router.post("/generate", status_code=202)
def start_generation(
    body: GenerateRequest,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    user: User = Depends(require_staff),
):
    if len(JOBS) >= 50:
        JOBS.pop(next(iter(JOBS)))
    log_action(db, user, "GENERATE_TIMETABLE", f"scope={body.scope} target={body.target_id}")
    db.commit()
    job_id = uuid.uuid4().hex[:12]
    JOBS[job_id] = {"job_id": job_id, "status": "pending", "progress": 0, "created": 0, "message": "En file d'attente..."}
    background_tasks.add_task(_run_generation_job, job_id, body)
    return {"job_id": job_id}


@router.get("/generate/{job_id}")
def get_generation_status(job_id: str, _=Depends(require_staff)):
    job = JOBS.get(job_id)
    if not job:
        raise HTTPException(404, "Tâche introuvable")
    return job
