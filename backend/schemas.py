from datetime import date, datetime
from typing import Literal
from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator


# --- Auth ---

class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=6)


class RefreshRequest(BaseModel):
    refresh_token: str


class TokenResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    user: "UserRead"


# --- Users ---

class UserCreate(BaseModel):
    email: EmailStr
    password: str = Field(min_length=6)
    full_name: str = Field(min_length=2, max_length=150)
    role: Literal["admin", "responsable", "enseignant", "etudiant"] = "etudiant"


class UserRead(BaseModel):
    id: int
    email: str
    full_name: str
    role: str
    is_active: bool
    created_at: datetime
    model_config = ConfigDict(from_attributes=True)


class UserUpdate(BaseModel):
    email: EmailStr | None = None
    full_name: str | None = None
    role: Literal["admin", "responsable", "enseignant", "etudiant"] | None = None


# --- Sprint 2: Academic Structure ---

class DepartementIn(BaseModel):
    nom: str = Field(min_length=2, max_length=120)
    code: str = Field(min_length=1, max_length=20)


class DepartementRead(DepartementIn):
    id: int
    model_config = ConfigDict(from_attributes=True)


class FiliereIn(BaseModel):
    nom: str = Field(min_length=2, max_length=120)
    code: str = Field(min_length=1, max_length=20)
    departement_id: int


class FiliereRead(FiliereIn):
    id: int
    model_config = ConfigDict(from_attributes=True)


class NiveauIn(BaseModel):
    nom: str = Field(min_length=1, max_length=60)
    filiere_id: int


class NiveauRead(NiveauIn):
    id: int
    model_config = ConfigDict(from_attributes=True)


class SemestreIn(BaseModel):
    nom: str = Field(min_length=1, max_length=60)
    niveau_id: int


class SemestreRead(SemestreIn):
    id: int
    model_config = ConfigDict(from_attributes=True)


class GroupeIn(BaseModel):
    nom: str = Field(min_length=1, max_length=80)
    effectif: int = Field(gt=0)
    niveau_id: int
    parent_id: int | None = None


class GroupeRead(GroupeIn):
    id: int
    model_config = ConfigDict(from_attributes=True)


class MatiereIn(BaseModel):
    nom: str = Field(min_length=2, max_length=120)
    code: str = Field(min_length=1, max_length=20)
    volume_horaire: int = Field(gt=0, default=21)
    niveau_id: int
    semestre_id: int | None = None
    groupe_ids: list[int] = []


class MatiereRead(BaseModel):
    id: int
    nom: str
    code: str
    volume_horaire: int
    niveau_id: int
    semestre_id: int | None
    groupe_ids: list[int] = []
    model_config = ConfigDict(from_attributes=True)

    @classmethod
    def from_orm_with_groups(cls, m):
        return cls(
            id=m.id,
            nom=m.nom,
            code=m.code,
            volume_horaire=m.volume_horaire,
            niveau_id=m.niveau_id,
            semestre_id=m.semestre_id,
            groupe_ids=[g.id for g in m.groupes],
        )


class PeriodeIn(BaseModel):
    nom: str = Field(min_length=2, max_length=80)
    date_debut: date
    date_fin: date
    jours_ouvrables: str = "Lundi,Mardi,Mercredi,Jeudi,Vendredi,Samedi"
    is_active: bool = True

    @field_validator("date_fin")
    @classmethod
    def check_dates(cls, v, info):
        if "date_debut" in info.data and v <= info.data["date_debut"]:
            raise ValueError("date_fin doit être après date_debut")
        return v


class PeriodeRead(PeriodeIn):
    id: int
    model_config = ConfigDict(from_attributes=True)


class CreneauIn(BaseModel):
    libelle: str = Field(min_length=1, max_length=60)
    heure_debut: str = Field(pattern=r"^\d{2}:\d{2}$")
    heure_fin: str = Field(pattern=r"^\d{2}:\d{2}$")
    periode_id: int

    @field_validator("heure_fin")
    @classmethod
    def check_hours(cls, v, info):
        if "heure_debut" in info.data and v <= info.data["heure_debut"]:
            raise ValueError("heure_fin doit être après heure_debut")
        return v


class CreneauRead(CreneauIn):
    id: int
    model_config = ConfigDict(from_attributes=True)
