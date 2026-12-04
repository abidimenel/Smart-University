from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from auth import get_current_user, require_staff
from database import get_db
from models import (
    CreneauHoraire,
    Departement,
    Filiere,
    Groupe,
    Matiere,
    Niveau,
    PeriodeAcademique,
    Semestre,
)
from schemas import (
    CreneauIn,
    CreneauRead,
    DepartementIn,
    DepartementRead,
    FiliereIn,
    FiliereRead,
    GroupeIn,
    GroupeRead,
    MatiereIn,
    MatiereRead,
    NiveauIn,
    NiveauRead,
    PeriodeIn,
    PeriodeRead,
    SemestreIn,
    SemestreRead,
)

router = APIRouter(prefix="/api/academic", tags=["academic"])


def _commit_or_409(db: Session, obj=None):
    try:
        db.commit()
        if obj is not None:
            db.refresh(obj)
        return obj
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Conflit d'intégrité (code déjà existant ou référence invalide)")


def _get_or_404(db: Session, model, item_id: int):
    obj = db.get(model, item_id)
    if not obj:
        raise HTTPException(404, "Élément introuvable")
    return obj


def _register_crud(path: str, model, in_schema, out_schema, filter_field: str | None = None):
    """Register standard GET/POST/PUT/DELETE endpoints for simple academic entities."""

    @router.get(path, response_model=list[out_schema], name=f"list_{path}")
    def list_items(
        parent_id: int | None = None,
        db: Session = Depends(get_db),
        _=Depends(get_current_user),
    ):
        q = db.query(model)
        if filter_field and parent_id is not None:
            q = q.filter(getattr(model, filter_field) == parent_id)
        return q.order_by(model.id).all()

    @router.post(path, response_model=out_schema, status_code=201, name=f"create_{path}")
    def create_item(body: in_schema, db: Session = Depends(get_db), _=Depends(require_staff)):
        obj = model(**body.model_dump())
        db.add(obj)
        return _commit_or_409(db, obj)

    @router.put(f"{path}/{{item_id}}", response_model=out_schema, name=f"update_{path}")
    def update_item(
        item_id: int, body: in_schema, db: Session = Depends(get_db), _=Depends(require_staff)
    ):
        obj = _get_or_404(db, model, item_id)
        for k, v in body.model_dump().items():
            setattr(obj, k, v)
        return _commit_or_409(db, obj)

    @router.delete(f"{path}/{{item_id}}", status_code=204, name=f"delete_{path}")
    def delete_item(item_id: int, db: Session = Depends(get_db), _=Depends(require_staff)):
        obj = _get_or_404(db, model, item_id)
        db.delete(obj)
        db.commit()


# US-4 & US-5 & US-7 standard CRUDs
_register_crud("/departements", Departement, DepartementIn, DepartementRead)
_register_crud("/filieres", Filiere, FiliereIn, FiliereRead, "departement_id")
_register_crud("/niveaux", Niveau, NiveauIn, NiveauRead, "filiere_id")
_register_crud("/semestres", Semestre, SemestreIn, SemestreRead, "niveau_id")
_register_crud("/groupes", Groupe, GroupeIn, GroupeRead, "niveau_id")
_register_crud("/periodes", PeriodeAcademique, PeriodeIn, PeriodeRead)
_register_crud("/creneaux", CreneauHoraire, CreneauIn, CreneauRead, "periode_id")


# US-6: Matieres with groupe_ids M2M association
@router.get("/matieres", response_model=list[MatiereRead])
def list_matieres(
    niveau_id: int | None = None,
    db: Session = Depends(get_db),
    _=Depends(get_current_user),
):
    q = db.query(Matiere)
    if niveau_id is not None:
        q = q.filter(Matiere.niveau_id == niveau_id)
    return [MatiereRead.from_orm_with_groups(m) for m in q.order_by(Matiere.id).all()]


@router.post("/matieres", response_model=MatiereRead, status_code=201)
def create_matiere(body: MatiereIn, db: Session = Depends(get_db), _=Depends(require_staff)):
    data = body.model_dump(exclude={"groupe_ids"})
    m = Matiere(**data)
    if body.groupe_ids:
        m.groupes = db.query(Groupe).filter(Groupe.id.in_(body.groupe_ids)).all()
    db.add(m)
    _commit_or_409(db, m)
    return MatiereRead.from_orm_with_groups(m)


@router.put("/matieres/{item_id}", response_model=MatiereRead)
def update_matiere(
    item_id: int, body: MatiereIn, db: Session = Depends(get_db), _=Depends(require_staff)
):
    m = _get_or_404(db, Matiere, item_id)
    for k, v in body.model_dump(exclude={"groupe_ids"}).items():
        setattr(m, k, v)
    m.groupes = (
        db.query(Groupe).filter(Groupe.id.in_(body.groupe_ids)).all()
        if body.groupe_ids
        else []
    )
    _commit_or_409(db, m)
    return MatiereRead.from_orm_with_groups(m)


@router.delete("/matieres/{item_id}", status_code=204)
def delete_matiere(item_id: int, db: Session = Depends(get_db), _=Depends(require_staff)):
    m = _get_or_404(db, Matiere, item_id)
    db.delete(m)
    db.commit()
