from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import or_
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from auth import get_current_user, require_staff
from database import get_db
from models import (
    BesoinCours,
    Contrainte,
    DisponibiliteEnseignant,
    Groupe,
    Salle,
    Seance,
)
from schemas import (
    BesoinCoursIn,
    BesoinCoursRead,
    ContrainteIn,
    ContrainteRead,
    SeanceCalendarRead,
    SeanceIn,
)
from solver_adapter import build_solver_input, get_slots_and_days

router = APIRouter(prefix="/api/planning", tags=["planning"])


def _commit_or_409(db: Session, obj):
    try:
        db.commit()
        db.refresh(obj)
        return obj
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Référence invalide ou conflit d'intégrité")


def _register_crud(path: str, model, in_schema, out_schema):
    @router.get(path, response_model=list[out_schema], name=f"plan_list_{path}")
    def list_items(db: Session = Depends(get_db), _=Depends(get_current_user)):
        return db.query(model).order_by(model.id).all()

    @router.post(path, response_model=out_schema, status_code=201, name=f"plan_create_{path}")
    def create_item(body: in_schema, db: Session = Depends(get_db), _=Depends(require_staff)):
        obj = model(**body.model_dump())
        db.add(obj)
        return _commit_or_409(db, obj)

    @router.put(f"{path}/{{item_id}}", response_model=out_schema, name=f"plan_update_{path}")
    def update_item(
        item_id: int, body: in_schema, db: Session = Depends(get_db), _=Depends(require_staff)
    ):
        obj = db.get(model, item_id)
        if not obj:
            raise HTTPException(404, "Élément introuvable")
        for k, v in body.model_dump().items():
            setattr(obj, k, v)
        return _commit_or_409(db, obj)

    @router.delete(f"{path}/{{item_id}}", status_code=204, name=f"plan_delete_{path}")
    def delete_item(item_id: int, db: Session = Depends(get_db), _=Depends(require_staff)):
        obj = db.get(model, item_id)
        if not obj:
            raise HTTPException(404, "Élément introuvable")
        db.delete(obj)
        db.commit()


# US-12 & US-13
_register_crud("/besoins", BesoinCours, BesoinCoursIn, BesoinCoursRead)
_register_crud("/contraintes", Contrainte, ContrainteIn, ContrainteRead)


# US-14: Weekly calendar query with filters
@router.get("/calendar", response_model=list[SeanceCalendarRead])
def get_calendar(
    enseignant_id: int | None = None,
    groupe_id: int | None = None,
    salle_id: int | None = None,
    periode_id: int | None = None,
    db: Session = Depends(get_db),
    _=Depends(get_current_user),
):
    q = db.query(Seance)
    if enseignant_id is not None:
        q = q.filter(Seance.enseignant_id == enseignant_id)
    if groupe_id is not None:
        q = q.filter(Seance.groupe_id == groupe_id)
    if salle_id is not None:
        q = q.filter(Seance.salle_id == salle_id)
    if periode_id is not None:
        q = q.filter(Seance.periode_id == periode_id)
    return [
        SeanceCalendarRead.from_orm_enriched(s)
        for s in q.order_by(Seance.jour, Seance.heure_debut).all()
    ]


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


@router.post("/seances", response_model=SeanceCalendarRead, status_code=201)
def create_seance(body: SeanceIn, db: Session = Depends(get_db), _=Depends(require_staff)):
    _validate_seance(db, body)
    s = Seance(**body.model_dump(exclude={"type_seance"}))
    db.add(s)
    _commit_or_409(db, s)
    return SeanceCalendarRead.from_orm_enriched(s)


@router.put("/seances/{seance_id}", response_model=SeanceCalendarRead)
def update_seance(
    seance_id: int, body: SeanceIn, db: Session = Depends(get_db), _=Depends(require_staff)
):
    s = db.get(Seance, seance_id)
    if not s:
        raise HTTPException(404, "Séance introuvable")
    _validate_seance(db, body, exclude_id=seance_id)
    for k, v in body.model_dump(exclude={"type_seance"}).items():
        setattr(s, k, v)
    _commit_or_409(db, s)
    return SeanceCalendarRead.from_orm_enriched(s)


# US-19: Draft state validation / cancellation (must come before /seances/{seance_id})
@router.post("/seances/validate-drafts")
def validate_drafts(periode_id: int | None = None, db: Session = Depends(get_db), _=Depends(require_staff)):
    q = db.query(Seance).filter(Seance.statut == "brouillon")
    if periode_id is not None:
        q = q.filter(Seance.periode_id == periode_id)
    count = q.update({"statut": "valide"}, synchronize_session=False)
    db.commit()
    return {"validated": count}


@router.delete("/seances/drafts")
def cancel_drafts(periode_id: int | None = None, db: Session = Depends(get_db), _=Depends(require_staff)):
    q = db.query(Seance).filter(Seance.statut == "brouillon")
    if periode_id is not None:
        q = q.filter(Seance.periode_id == periode_id)
    count = q.delete(synchronize_session=False)
    db.commit()
    return {"cancelled": count}


@router.delete("/seances/{seance_id}", status_code=204)
def delete_seance(seance_id: int, db: Session = Depends(get_db), _=Depends(require_staff)):
    s = db.get(Seance, seance_id)
    if not s:
        raise HTTPException(404, "Séance introuvable")
    db.delete(s)
    db.commit()


# US-20: Solver adapter preview
@router.get("/solver-preview")
def solver_preview(periode_id: int | None = None, db: Session = Depends(get_db), _=Depends(require_staff)):
    return build_solver_input(db, periode_id)
