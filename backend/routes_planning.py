from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from auth import get_current_user, require_staff
from database import get_db
from models import BesoinCours, Contrainte, Seance
from schemas import (
    BesoinCoursIn,
    BesoinCoursRead,
    ContrainteIn,
    ContrainteRead,
    SeanceCalendarRead,
)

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
