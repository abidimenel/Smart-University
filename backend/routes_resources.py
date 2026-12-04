from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from auth import get_current_user, require_staff, require_teacher_or_staff
from database import get_db
from models import (
    Batiment,
    DisponibiliteEnseignant,
    Enseignant,
    IndisponibiliteSalle,
    Matiere,
    Salle,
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


def _commit_or_409(db: Session, obj=None):
    try:
        db.commit()
        if obj is not None:
            db.refresh(obj)
        return obj
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Conflit d'intégrité (code/email déjà existant ou référence invalide)")


def _get_or_404(db: Session, model, item_id: int):
    obj = db.get(model, item_id)
    if not obj:
        raise HTTPException(404, "Élément introuvable")
    return obj


def _register_crud(
    path: str,
    model,
    in_schema,
    out_schema,
    write_dep=require_staff,
    filter_field: str | None = None,
):
    @router.get(path, response_model=list[out_schema], name=f"res_list_{path}")
    def list_items(
        parent_id: int | None = None,
        db: Session = Depends(get_db),
        _=Depends(get_current_user),
    ):
        q = db.query(model)
        if filter_field and parent_id is not None:
            q = q.filter(getattr(model, filter_field) == parent_id)
        return q.order_by(model.id).all()

    @router.post(path, response_model=out_schema, status_code=201, name=f"res_create_{path}")
    def create_item(body: in_schema, db: Session = Depends(get_db), _=Depends(write_dep)):
        obj = model(**body.model_dump())
        db.add(obj)
        return _commit_or_409(db, obj)

    @router.put(f"{path}/{{item_id}}", response_model=out_schema, name=f"res_update_{path}")
    def update_item(
        item_id: int, body: in_schema, db: Session = Depends(get_db), _=Depends(write_dep)
    ):
        obj = _get_or_404(db, model, item_id)
        for k, v in body.model_dump().items():
            setattr(obj, k, v)
        return _commit_or_409(db, obj)

    @router.delete(f"{path}/{{item_id}}", status_code=204, name=f"res_delete_{path}")
    def delete_item(item_id: int, db: Session = Depends(get_db), _=Depends(write_dep)):
        obj = _get_or_404(db, model, item_id)
        db.delete(obj)
        db.commit()


# US-9 & US-10 & US-11
_register_crud("/batiments", Batiment, BatimentIn, BatimentRead)
_register_crud("/salles", Salle, SalleIn, SalleRead, filter_field="batiment_id")
_register_crud("/indisponibilites", IndisponibiliteSalle, IndispoSalleIn, IndispoSalleRead, filter_field="salle_id")
_register_crud(
    "/disponibilites",
    DisponibiliteEnseignant,
    DispoEnseignantIn,
    DispoEnseignantRead,
    write_dep=require_teacher_or_staff,
    filter_field="enseignant_id",
)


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
    _commit_or_409(db, e)
    return EnseignantRead.from_orm_with_matieres(e)


@router.put("/enseignants/{item_id}", response_model=EnseignantRead)
def update_enseignant(
    item_id: int, body: EnseignantIn, db: Session = Depends(get_db), _=Depends(require_staff)
):
    e = _get_or_404(db, Enseignant, item_id)
    for k, v in body.model_dump(exclude={"matiere_ids"}).items():
        setattr(e, k, v)
    e.matieres = (
        db.query(Matiere).filter(Matiere.id.in_(body.matiere_ids)).all()
        if body.matiere_ids
        else []
    )
    _commit_or_409(db, e)
    return EnseignantRead.from_orm_with_matieres(e)


@router.delete("/enseignants/{item_id}", status_code=204)
def delete_enseignant(item_id: int, db: Session = Depends(get_db), _=Depends(require_staff)):
    e = _get_or_404(db, Enseignant, item_id)
    db.delete(e)
    db.commit()
