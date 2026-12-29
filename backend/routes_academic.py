from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from auth import get_current_user, require_staff
from database import commit_or_409, get_db, get_or_404, register_crud
from models import (
    BesoinCours,
    CreneauHoraire,
    Departement,
    Enseignant,
    Filiere,
    Groupe,
    Matiere,
    Niveau,
    PeriodeAcademique,
    Seance,
    Semestre,
    SupportSpace,
    User,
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


@router.get("/groupes/{groupe_id}/students")
def list_group_details(groupe_id: int, db: Session = Depends(get_db), _=Depends(require_staff)):
    get_or_404(db, Groupe, groupe_id)
    students = (
        db.query(User)
        .filter(User.role == "etudiant", User.groupe_id == groupe_id)
        .order_by(User.full_name)
        .all()
    )

    # Collect teachers assigned to this class via BesoinCours, Seance, or SupportSpace
    pairs: dict[tuple[int, int], tuple[Enseignant, Matiere]] = {}
    for model in (BesoinCours, Seance, SupportSpace):
        for row in db.query(model).filter(model.groupe_id == groupe_id).all():
            if row.enseignant_id and row.matiere_id:
                ens = db.get(Enseignant, row.enseignant_id)
                mat = db.get(Matiere, row.matiere_id)
                if ens and mat:
                    pairs[(ens.id, mat.id)] = (ens, mat)

    teachers = [
        {"id": ens.id, "full_name": f"{ens.prenom} {ens.nom}", "matiere": mat.nom}
        for ens, mat in sorted(pairs.values(), key=lambda x: (x[0].nom, x[1].nom))
    ]
    return {
        "students": [{"id": u.id, "full_name": u.full_name, "email": u.email} for u in students],
        "teachers": teachers,
    }
