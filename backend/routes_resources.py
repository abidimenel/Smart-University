from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import or_
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from auth import get_current_user, require_staff, require_teacher_or_staff
from database import commit_or_409, get_db, get_or_404, register_crud
from models import (
    Batiment,
    DisponibiliteEnseignant,
    Enseignant,
    IndisponibiliteSalle,
    Matiere,
    Salle,
    User,
)
from schemas import (
    BatimentIn,
    BatimentRead,
    DispoEnseignantIn,
    DispoEnseignantRead,
    EnseignantIn,
    EnseignantRead,
    IndispoSalleIn,
    IndispoSalleRead,
    SalleIn,
    SalleRead,
)

router = APIRouter(prefix="/api/resources", tags=["resources"])


# US-9 & US-10
register_crud(router, "res", "/batiments", Batiment, BatimentIn, BatimentRead, get_current_user, require_staff)
register_crud(router, "res", "/salles", Salle, SalleIn, SalleRead, get_current_user, require_staff, "batiment_id")
register_crud(router, "res", "/indisponibilites", IndisponibiliteSalle, IndispoSalleIn, IndispoSalleRead, get_current_user, require_staff, "salle_id")


def _assert_owns_dispo(db: Session, user: User, enseignant_id: int):
    """Teachers may only manage their own availability rows."""
    if user.role != "enseignant":
        return
    ens = (
        db.query(Enseignant)
        .filter(or_(Enseignant.user_id == user.id, Enseignant.email == user.email))
        .first()
    )
    if not ens or ens.id != enseignant_id:
        raise HTTPException(403, "Vous ne pouvez modifier que vos propres disponibilités")


# US-11: Enseignant availability with ownership check
@router.get("/disponibilites", response_model=list[DispoEnseignantRead])
def list_disponibilites(
    parent_id: int | None = None,
    db: Session = Depends(get_db),
    _=Depends(get_current_user),
):
    q = db.query(DisponibiliteEnseignant)
    if parent_id is not None:
        q = q.filter(DisponibiliteEnseignant.enseignant_id == parent_id)
    return q.order_by(DisponibiliteEnseignant.id).all()


@router.post("/disponibilites", response_model=DispoEnseignantRead, status_code=201)
def create_disponibilite(
    body: DispoEnseignantIn,
    db: Session = Depends(get_db),
    user: User = Depends(require_teacher_or_staff),
):
    _assert_owns_dispo(db, user, body.enseignant_id)
    obj = DisponibiliteEnseignant(**body.model_dump())
    db.add(obj)
    return commit_or_409(db, obj)


@router.put("/disponibilites/{item_id}", response_model=DispoEnseignantRead)
def update_disponibilite(
    item_id: int,
    body: DispoEnseignantIn,
    db: Session = Depends(get_db),
    user: User = Depends(require_teacher_or_staff),
):
    obj = get_or_404(db, DisponibiliteEnseignant, item_id)
    _assert_owns_dispo(db, user, obj.enseignant_id)
    _assert_owns_dispo(db, user, body.enseignant_id)
    for k, v in body.model_dump().items():
        setattr(obj, k, v)
    return commit_or_409(db, obj)


@router.delete("/disponibilites/{item_id}", status_code=204)
def delete_disponibilite(
    item_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_teacher_or_staff),
):
    obj = get_or_404(db, DisponibiliteEnseignant, item_id)
    _assert_owns_dispo(db, user, obj.enseignant_id)
    db.delete(obj)
    db.commit()


# US-8: Enseignants with matiere_ids M2M association
@router.get("/enseignants", response_model=list[EnseignantRead])
def list_enseignants(db: Session = Depends(get_db), _=Depends(get_current_user)):
    return [EnseignantRead.from_orm_with_matieres(e) for e in db.query(Enseignant).order_by(Enseignant.id).all()]


@router.post("/enseignants", response_model=EnseignantRead, status_code=201)
def create_enseignant(body: EnseignantIn, db: Session = Depends(get_db), _=Depends(require_staff)):
    e = Enseignant(**body.model_dump(exclude={"matiere_ids"}))
    if body.matiere_ids:
        e.matieres = db.query(Matiere).filter(Matiere.id.in_(body.matiere_ids)).all()
    db.add(e)
    commit_or_409(db, e)
    return EnseignantRead.from_orm_with_matieres(e)


@router.put("/enseignants/{item_id}", response_model=EnseignantRead)
def update_enseignant(
    item_id: int, body: EnseignantIn, db: Session = Depends(get_db), _=Depends(require_staff)
):
    e = get_or_404(db, Enseignant, item_id)
    for k, v in body.model_dump(exclude={"matiere_ids"}).items():
        setattr(e, k, v)
    e.matieres = (
        db.query(Matiere).filter(Matiere.id.in_(body.matiere_ids)).all()
        if body.matiere_ids
        else []
    )
    commit_or_409(db, e)
    return EnseignantRead.from_orm_with_matieres(e)


@router.delete("/enseignants/{item_id}", status_code=204)
def delete_enseignant(item_id: int, db: Session = Depends(get_db), _=Depends(require_staff)):
    e = get_or_404(db, Enseignant, item_id)
    db.delete(e)
    db.commit()
