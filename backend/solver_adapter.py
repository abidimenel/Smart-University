"""US-20: Adapter mapping PostgreSQL planning data into OR-Tools solver input."""

from sqlalchemy.orm import Session
from models import (
    BesoinCours,
    Contrainte,
    CreneauHoraire,
    DisponibiliteEnseignant,
    Enseignant,
    Groupe,
    PeriodeAcademique,
    Salle,
    Seance,
)

DEFAULT_SLOTS = [
    ("08:00", "09:30"),
    ("09:45", "11:15"),
    ("11:30", "13:00"),
    ("14:00", "15:30"),
    ("15:45", "17:15"),
]
DEFAULT_DAYS = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi"]


def get_slots_and_days(db: Session, periode_id: int | None = None):
    days = DEFAULT_DAYS
    if periode_id:
        p = db.get(PeriodeAcademique, periode_id)
        if p and p.jours_ouvrables:
            days = [d.strip() for d in p.jours_ouvrables.split(",") if d.strip()]
        creneaux = (
            db.query(CreneauHoraire)
            .filter(CreneauHoraire.periode_id == periode_id)
            .order_by(CreneauHoraire.heure_debut)
            .all()
        )
    else:
        creneaux = db.query(CreneauHoraire).order_by(CreneauHoraire.heure_debut).all()
    slots = [(c.heure_debut, c.heure_fin) for c in creneaux] or DEFAULT_SLOTS
    return days, slots


def build_solver_input(db: Session, periode_id: int | None = None) -> dict:
    days, slots = get_slots_and_days(db, periode_id)
    besoins_q = db.query(BesoinCours)
    if periode_id is not None:
        besoins_q = besoins_q.filter(BesoinCours.periode_id == periode_id)

    return {
        "days": days,
        "slots": [{"heure_debut": s[0], "heure_fin": s[1]} for s in slots],
        "teachers": [
            {"id": e.id, "nom": f"{e.prenom} {e.nom}"}
            for e in db.query(Enseignant).all()
        ],
        "rooms": [
            {"id": r.id, "nom": r.nom, "capacite": r.capacite, "type": r.type}
            for r in db.query(Salle).all()
        ],
        "groups": [
            {"id": g.id, "nom": g.nom, "effectif": g.effectif}
            for g in db.query(Groupe).all()
        ],
        "needs": [
            {
                "id": b.id,
                "matiere_id": b.matiere_id,
                "enseignant_id": b.enseignant_id,
                "groupe_id": b.groupe_id,
                "type_salle_requis": b.type_salle_requis,
                "seances_par_semaine": b.seances_par_semaine,
            }
            for b in besoins_q.all()
        ],
        "teacher_unavailabilities": [
            {
                "enseignant_id": d.enseignant_id,
                "jour": d.jour,
                "heure_debut": d.heure_debut,
                "heure_fin": d.heure_fin,
            }
            for d in db.query(DisponibiliteEnseignant)
            .filter(DisponibiliteEnseignant.type == "indisponible")
            .all()
        ],
        "constraints": [
            {"id": c.id, "nom": c.nom, "type": c.type, "categorie": c.categorie}
            for c in db.query(Contrainte).filter(Contrainte.actif.is_(True)).all()
        ],
        "existing_sessions": [
            {
                "id": s.id,
                "jour": s.jour,
                "heure_debut": s.heure_debut,
                "heure_fin": s.heure_fin,
                "enseignant_id": s.enseignant_id,
                "groupe_id": s.groupe_id,
                "salle_id": s.salle_id,
            }
            for s in (
                db.query(Seance).filter(Seance.periode_id == periode_id).all()
                if periode_id is not None
                else db.query(Seance).all()
            )
        ],
    }
