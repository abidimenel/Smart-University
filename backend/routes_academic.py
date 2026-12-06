from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from auth import get_current_user, require_staff
from database import commit_or_409, get_db, get_or_404, register_crud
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

for args in [
    ("/departements", Departement, DepartementIn, DepartementRead, None),
    ("/filieres", Filiere, FiliereIn, FiliereRead, "departement_id"),
    ("/niveaux", Niveau, NiveauIn, NiveauRead, "filiere_id"),
    ("/semestres", Semestre, SemestreIn, SemestreRead, "niveau_id"),
    ("/groupes", Groupe, GroupeIn, GroupeRead, "niveau_id"),
    ("/periodes", PeriodeAcademique, PeriodeIn, PeriodeRead, None),
    ("/creneaux", CreneauHoraire, CreneauIn, CreneauRead, "periode_id"),
]:
    register_crud(router, "acad", *args[:4], get_current_user, require_staff, args[4])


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
    m = Matiere(**body.model_dump(exclude={"groupe_ids"}))
    if body.groupe_ids:
        m.groupes = db.query(Groupe).filter(Groupe.id.in_(body.groupe_ids)).all()
    db.add(m)
    commit_or_409(db, m)
    return MatiereRead.from_orm_with_groups(m)


@router.put("/matieres/{item_id}", response_model=MatiereRead)
def update_matiere(
    item_id: int, body: MatiereIn, db: Session = Depends(get_db), _=Depends(require_staff)
):
    m = get_or_404(db, Matiere, item_id)
    for k, v in body.model_dump(exclude={"groupe_ids"}).items():
        setattr(m, k, v)
    m.groupes = (
        db.query(Groupe).filter(Groupe.id.in_(body.groupe_ids)).all()
        if body.groupe_ids
        else []
    )
    commit_or_409(db, m)
    return MatiereRead.from_orm_with_groups(m)


@router.delete("/matieres/{item_id}", status_code=204)
def delete_matiere(item_id: int, db: Session = Depends(get_db), _=Depends(require_staff)):
    m = get_or_404(db, Matiere, item_id)
    db.delete(m)
    db.commit()
