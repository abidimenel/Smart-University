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


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(min_length=6)
    new_password: str = Field(min_length=6)


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ResetPasswordRequest(BaseModel):
    token: str | None = None
    email: EmailStr | None = None
    code: str | None = None
    new_password: str = Field(min_length=6)


# --- Users ---

class UserCreate(BaseModel):
    email: EmailStr
    password: str = Field(min_length=6)
    full_name: str = Field(min_length=2, max_length=150)
    role: Literal["admin", "responsable", "enseignant", "etudiant"] = "etudiant"
    groupe_id: int | None = None
    must_change_password: bool | None = None


class UserRead(BaseModel):
    id: int
    email: str
    full_name: str
    role: str
    is_active: bool
    must_change_password: bool = False
    groupe_id: int | None = None
    created_at: datetime
    model_config = ConfigDict(from_attributes=True)


class UserUpdate(BaseModel):
    email: EmailStr | None = None
    full_name: str | None = None
    role: Literal["admin", "responsable", "enseignant", "etudiant"] | None = None
    groupe_id: int | None = None
    password: str | None = Field(default=None, min_length=6)
    must_change_password: bool | None = None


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


# --- Sprint 7: Automatic Generation ---

class GenerateRequest(BaseModel):
    periode_id: int | None = None
    scope: Literal["institution", "departement", "groupe"] = "institution"
    target_id: int | None = None
    clear_drafts: bool = True


# --- Sprint 9: Notifications & Audit ---

class NotificationRead(BaseModel):
    id: int
    titre: str
    message: str
    is_read: bool
    created_at: datetime
    model_config = ConfigDict(from_attributes=True)


class AuditLogRead(BaseModel):
    id: int
    user_email: str
    action: str
    details: str
    created_at: datetime
    model_config = ConfigDict(from_attributes=True)


# --- Course Supports ---

class SupportRead(BaseModel):
    id: int
    titre: str
    filename: str
    matiere_id: int | None
    matiere_nom: str | None
    uploaded_by: int
    groupe_ids: list[int]
    groupe_noms: list[str]
    created_at: datetime

    @classmethod
    def from_orm_enriched(cls, s):
        return cls(
            id=s.id,
            titre=s.titre,
            filename=s.filename,
            matiere_id=s.matiere_id,
            matiere_nom=s.matiere.nom if s.matiere else None,
            uploaded_by=s.uploaded_by,
            groupe_ids=[g.id for g in s.groupes],
            groupe_noms=[g.nom for g in s.groupes],
            created_at=s.created_at,
        )


# --- Messaging ---

class MessageCreate(BaseModel):
    recipient_id: int | None = None
    space_id: int | None = None
    content: str = Field(min_length=1, max_length=1000)


class MessageRead(BaseModel):
    id: int
    sender_id: int
    sender_name: str
    sender_role: str
    recipient_id: int | None
    space_id: int | None
    content: str
    created_at: datetime

    @classmethod
    def from_orm_enriched(cls, m):
        return cls(
            id=m.id,
            sender_id=m.sender_id,
            sender_name=m.sender.full_name,
            sender_role=m.sender.role,
            recipient_id=m.recipient_id,
            space_id=m.space_id,
            content=m.content,
            created_at=m.created_at,
        )


class CreneauRead(CreneauIn):
    id: int
    model_config = ConfigDict(from_attributes=True)


# --- Sprint 3: Resources ---

class EnseignantIn(BaseModel):
    nom: str = Field(min_length=2, max_length=80)
    prenom: str = Field(min_length=2, max_length=80)
    email: EmailStr | None = None
    grade: str = Field(min_length=2, max_length=80, default="Enseignant")
    user_id: int | None = None
    matiere_ids: list[int] = []


class EnseignantRead(BaseModel):
    id: int
    nom: str
    prenom: str
    email: str | None
    grade: str
    user_id: int | None
    matiere_ids: list[int] = []
    model_config = ConfigDict(from_attributes=True)

    @classmethod
    def from_orm_with_matieres(cls, e):
        return cls(
            id=e.id,
            nom=e.nom,
            prenom=e.prenom,
            email=e.email,
            grade=e.grade,
            user_id=e.user_id,
            matiere_ids=[m.id for m in e.matieres],
        )


class BatimentIn(BaseModel):
    code: str = Field(min_length=1, max_length=20)
    nom: str = Field(min_length=2, max_length=120)


class BatimentRead(BatimentIn):
    id: int
    model_config = ConfigDict(from_attributes=True)


class SalleIn(BaseModel):
    nom: str = Field(min_length=1, max_length=80)
    capacite: int = Field(gt=0)
    type: Literal["cours", "TD", "TP", "laboratoire"] = "cours"
    etage: str = Field(min_length=1, max_length=20, default="RDC")
    batiment_id: int


class SalleRead(SalleIn):
    id: int
    model_config = ConfigDict(from_attributes=True)


class IndispoSalleIn(BaseModel):
    salle_id: int
    date_debut: date
    date_fin: date
    motif: str = Field(min_length=2, max_length=150, default="Maintenance")

    @field_validator("date_fin")
    @classmethod
    def check_dates(cls, v, info):
        if "date_debut" in info.data and v < info.data["date_debut"]:
            raise ValueError("date_fin doit être >= date_debut")
        return v


class IndispoSalleRead(IndispoSalleIn):
    id: int
    model_config = ConfigDict(from_attributes=True)


class DispoEnseignantIn(BaseModel):
    enseignant_id: int
    jour: Literal["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi"]
    heure_debut: str = Field(pattern=r"^\d{2}:\d{2}$")
    heure_fin: str = Field(pattern=r"^\d{2}:\d{2}$")
    type: Literal["disponible", "indisponible", "preference"] = "disponible"

    @field_validator("heure_fin")
    @classmethod
    def check_hours(cls, v, info):
        if "heure_debut" in info.data and v <= info.data["heure_debut"]:
            raise ValueError("heure_fin doit être après heure_debut")
        return v


# --- Sprint 7: Automatic Generation ---

class GenerateRequest(BaseModel):
    periode_id: int | None = None
    scope: Literal["institution", "departement", "groupe"] = "institution"
    target_id: int | None = None
    clear_drafts: bool = True


# --- Sprint 9: Notifications & Audit ---

class NotificationRead(BaseModel):
    id: int
    titre: str
    message: str
    is_read: bool
    created_at: datetime
    model_config = ConfigDict(from_attributes=True)


class AuditLogRead(BaseModel):
    id: int
    user_email: str
    action: str
    details: str
    created_at: datetime
    model_config = ConfigDict(from_attributes=True)


# --- Course Supports ---

class SupportRead(BaseModel):
    id: int
    titre: str
    filename: str
    matiere_id: int | None
    matiere_nom: str | None
    uploaded_by: int
    groupe_ids: list[int]
    groupe_noms: list[str]
    created_at: datetime

    @classmethod
    def from_orm_enriched(cls, s):
        return cls(
            id=s.id,
            titre=s.titre,
            filename=s.filename,
            matiere_id=s.matiere_id,
            matiere_nom=s.matiere.nom if s.matiere else None,
            uploaded_by=s.uploaded_by,
            groupe_ids=[g.id for g in s.groupes],
            groupe_noms=[g.nom for g in s.groupes],
            created_at=s.created_at,
        )


# --- Messaging ---

class MessageCreate(BaseModel):
    recipient_id: int | None = None
    space_id: int | None = None
    content: str = Field(min_length=1, max_length=1000)


class MessageRead(BaseModel):
    id: int
    sender_id: int
    sender_name: str
    sender_role: str
    recipient_id: int | None
    space_id: int | None
    content: str
    created_at: datetime

    @classmethod
    def from_orm_enriched(cls, m):
        return cls(
            id=m.id,
            sender_id=m.sender_id,
            sender_name=m.sender.full_name,
            sender_role=m.sender.role,
            recipient_id=m.recipient_id,
            space_id=m.space_id,
            content=m.content,
            created_at=m.created_at,
        )


class DispoEnseignantRead(DispoEnseignantIn):
    id: int
    model_config = ConfigDict(from_attributes=True)


# --- Sprint 4: Course Needs, Constraints & Calendar ---

class BesoinCoursIn(BaseModel):
    matiere_id: int
    enseignant_id: int
    groupe_id: int
    periode_id: int
    type_seance: Literal["cours", "TD", "TP", "laboratoire"] = "cours"
    duree_minutes: int = Field(gt=0, default=90)
    seances_par_semaine: int = Field(gt=0, default=1)
    type_salle_requis: Literal["cours", "TD", "TP", "laboratoire"] = "cours"


class BesoinCoursRead(BesoinCoursIn):
    id: int
    model_config = ConfigDict(from_attributes=True)


class ContrainteIn(BaseModel):
    nom: str = Field(min_length=2, max_length=120)
    type: Literal["dure", "souple"] = "dure"
    categorie: Literal["enseignant", "salle", "groupe", "horaire"] = "horaire"
    description: str = ""
    actif: bool = True
    periode_id: int | None = None


class ContrainteRead(ContrainteIn):
    id: int
    model_config = ConfigDict(from_attributes=True)


class SeanceCalendarRead(BaseModel):
    id: int
    jour: str
    heure_debut: str
    heure_fin: str
    statut: str
    matiere_id: int
    matiere_nom: str
    enseignant_id: int
    enseignant_nom: str
    groupe_id: int
    groupe_nom: str
    salle_id: int
    salle_nom: str
    periode_id: int | None

    @classmethod
    def from_orm_enriched(cls, s):
        return cls(
            id=s.id,
            jour=s.jour,
            heure_debut=s.heure_debut,
            heure_fin=s.heure_fin,
            statut=s.statut,
            matiere_id=s.matiere_id,
            matiere_nom=s.matiere.nom,
            enseignant_id=s.enseignant_id,
            enseignant_nom=f"{s.enseignant.prenom} {s.enseignant.nom}",
            groupe_id=s.groupe_id,
            groupe_nom=s.groupe.nom,
            salle_id=s.salle_id,
            salle_nom=s.salle.nom,
            periode_id=s.periode_id,
        )


# --- Sprint 5: Manual Scheduling ---

class SeanceIn(BaseModel):
    besoin_id: int | None = None
    matiere_id: int
    enseignant_id: int
    groupe_id: int
    salle_id: int
    periode_id: int | None = None
    jour: Literal["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi"]
    heure_debut: str = Field(pattern=r"^\d{2}:\d{2}$")
    heure_fin: str = Field(pattern=r"^\d{2}:\d{2}$")
    type_seance: Literal["cours", "TD", "TP", "laboratoire"] | None = None
    statut: Literal["brouillon", "valide", "publie"] = "valide"

    @field_validator("heure_fin")
    @classmethod
    def check_hours(cls, v, info):
        if "heure_debut" in info.data and v <= info.data["heure_debut"]:
            raise ValueError("heure_fin doit être après heure_debut")
        return v


# --- Sprint 7: Automatic Generation ---

class GenerateRequest(BaseModel):
    periode_id: int | None = None
    scope: Literal["institution", "departement", "groupe"] = "institution"
    target_id: int | None = None
    clear_drafts: bool = True


# --- Sprint 9: Notifications & Audit ---

class NotificationRead(BaseModel):
    id: int
    titre: str
    message: str
    is_read: bool
    created_at: datetime
    model_config = ConfigDict(from_attributes=True)


class AuditLogRead(BaseModel):
    id: int
    user_email: str
    action: str
    details: str
    created_at: datetime
    model_config = ConfigDict(from_attributes=True)


# --- Course Supports ---

class SupportRead(BaseModel):
    id: int
    titre: str
    filename: str
    matiere_id: int | None
    matiere_nom: str | None
    uploaded_by: int
    groupe_ids: list[int]
    groupe_noms: list[str]
    created_at: datetime

    @classmethod
    def from_orm_enriched(cls, s):
        return cls(
            id=s.id,
            titre=s.titre,
            filename=s.filename,
            matiere_id=s.matiere_id,
            matiere_nom=s.matiere.nom if s.matiere else None,
            uploaded_by=s.uploaded_by,
            groupe_ids=[g.id for g in s.groupes],
            groupe_noms=[g.nom for g in s.groupes],
            created_at=s.created_at,
        )


# --- Messaging ---

class MessageCreate(BaseModel):
    recipient_id: int | None = None
    space_id: int | None = None
    content: str = Field(min_length=1, max_length=1000)


class MessageRead(BaseModel):
    id: int
    sender_id: int
    sender_name: str
    sender_role: str
    recipient_id: int | None
    space_id: int | None
    content: str
    created_at: datetime

    @classmethod
    def from_orm_enriched(cls, m):
        return cls(
            id=m.id,
            sender_id=m.sender_id,
            sender_name=m.sender.full_name,
            sender_role=m.sender.role,
            recipient_id=m.recipient_id,
            space_id=m.space_id,
            content=m.content,
            created_at=m.created_at,
        )
