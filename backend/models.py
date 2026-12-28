from sqlalchemy import (
    Boolean,
    Column,
    Date,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Table,
    func,
)
from sqlalchemy.orm import relationship
from database import Base


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    email = Column(String, unique=True, nullable=False, index=True)
    hashed_pwd = Column(String, nullable=False)
    full_name = Column(String, nullable=False)
    role = Column(String, nullable=False, default="etudiant")  # admin | responsable | enseignant | etudiant
    is_active = Column(Boolean, nullable=False, default=True)
    must_change_password = Column(Boolean, nullable=False, default=False)
    groupe_id = Column(Integer, ForeignKey("groupes.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())


class PasswordResetToken(Base):
    __tablename__ = "password_reset_tokens"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    token_hash = Column(String(64), unique=True, nullable=False, index=True)
    code_hash = Column(String(64), nullable=False, index=True)
    expires_at = Column(DateTime(timezone=True), nullable=False)
    used_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())


# --- Sprint 2: Academic Structure ---

matiere_groupe = Table(
    "matiere_groupe",
    Base.metadata,
    Column("matiere_id", Integer, ForeignKey("matieres.id", ondelete="CASCADE"), primary_key=True),
    Column("groupe_id", Integer, ForeignKey("groupes.id", ondelete="CASCADE"), primary_key=True),
)


class Departement(Base):
    __tablename__ = "departements"

    id = Column(Integer, primary_key=True, index=True)
    nom = Column(String(120), nullable=False)
    code = Column(String(20), unique=True, nullable=False)


class Filiere(Base):
    __tablename__ = "filieres"

    id = Column(Integer, primary_key=True, index=True)
    nom = Column(String(120), nullable=False)
    code = Column(String(20), unique=True, nullable=False)
    departement_id = Column(Integer, ForeignKey("departements.id", ondelete="CASCADE"), nullable=False)


class Niveau(Base):
    __tablename__ = "niveaux"

    id = Column(Integer, primary_key=True, index=True)
    nom = Column(String(60), nullable=False)
    filiere_id = Column(Integer, ForeignKey("filieres.id", ondelete="CASCADE"), nullable=False)


class Semestre(Base):
    __tablename__ = "semestres"

    id = Column(Integer, primary_key=True, index=True)
    nom = Column(String(60), nullable=False)
    niveau_id = Column(Integer, ForeignKey("niveaux.id", ondelete="CASCADE"), nullable=False)


class Groupe(Base):
    __tablename__ = "groupes"

    id = Column(Integer, primary_key=True, index=True)
    nom = Column(String(80), nullable=False)
    effectif = Column(Integer, nullable=False)
    niveau_id = Column(Integer, ForeignKey("niveaux.id", ondelete="CASCADE"), nullable=False)
    # Null = main group; set = subgroup of parent_id
    parent_id = Column(Integer, ForeignKey("groupes.id", ondelete="CASCADE"), nullable=True)


class Matiere(Base):
    __tablename__ = "matieres"

    id = Column(Integer, primary_key=True, index=True)
    nom = Column(String(120), nullable=False)
    code = Column(String(20), unique=True, nullable=False)
    volume_horaire = Column(Integer, nullable=False, default=21)
    niveau_id = Column(Integer, ForeignKey("niveaux.id", ondelete="CASCADE"), nullable=False)
    semestre_id = Column(Integer, ForeignKey("semestres.id", ondelete="SET NULL"), nullable=True)

    groupes = relationship("Groupe", secondary=matiere_groupe, lazy="selectin")


class PeriodeAcademique(Base):
    __tablename__ = "periodes_academiques"

    id = Column(Integer, primary_key=True, index=True)
    nom = Column(String(80), nullable=False)
    date_debut = Column(Date, nullable=False)
    date_fin = Column(Date, nullable=False)
    # shortcut: comma-separated working days instead of a separate table
    jours_ouvrables = Column(String(120), nullable=False, default="Lundi,Mardi,Mercredi,Jeudi,Vendredi,Samedi")
    is_active = Column(Boolean, nullable=False, default=True)


class CreneauHoraire(Base):
    __tablename__ = "creneaux_horaires"

    id = Column(Integer, primary_key=True, index=True)
    libelle = Column(String(60), nullable=False)
    heure_debut = Column(String(5), nullable=False)  # "08:00"
    heure_fin = Column(String(5), nullable=False)    # "09:30"
    periode_id = Column(Integer, ForeignKey("periodes_academiques.id", ondelete="CASCADE"), nullable=False)


# --- Sprint 3: Resources (Teachers, Buildings, Rooms, Availabilities) ---

enseignant_matiere = Table(
    "enseignant_matiere",
    Base.metadata,
    Column("enseignant_id", Integer, ForeignKey("enseignants.id", ondelete="CASCADE"), primary_key=True),
    Column("matiere_id", Integer, ForeignKey("matieres.id", ondelete="CASCADE"), primary_key=True),
)


class Enseignant(Base):
    __tablename__ = "enseignants"

    id = Column(Integer, primary_key=True, index=True)
    nom = Column(String(80), nullable=False)
    prenom = Column(String(80), nullable=False)
    email = Column(String(255), unique=True, nullable=True)
    grade = Column(String(80), nullable=False, default="Enseignant")
    user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)

    matieres = relationship("Matiere", secondary=enseignant_matiere, lazy="selectin")


class Batiment(Base):
    __tablename__ = "batiments"

    id = Column(Integer, primary_key=True, index=True)
    code = Column(String(20), unique=True, nullable=False)
    nom = Column(String(120), nullable=False)


class Salle(Base):
    __tablename__ = "salles"

    id = Column(Integer, primary_key=True, index=True)
    nom = Column(String(80), nullable=False)
    capacite = Column(Integer, nullable=False)
    type = Column(String(20), nullable=False, default="cours")  # cours | TD | TP | laboratoire
    etage = Column(String(20), nullable=False, default="RDC")
    batiment_id = Column(Integer, ForeignKey("batiments.id", ondelete="CASCADE"), nullable=False)


class IndisponibiliteSalle(Base):
    __tablename__ = "indisponibilites_salles"

    id = Column(Integer, primary_key=True, index=True)
    salle_id = Column(Integer, ForeignKey("salles.id", ondelete="CASCADE"), nullable=False)
    date_debut = Column(Date, nullable=False)
    date_fin = Column(Date, nullable=False)
    motif = Column(String(150), nullable=False, default="Maintenance")


class DisponibiliteEnseignant(Base):
    __tablename__ = "disponibilites_enseignants"

    id = Column(Integer, primary_key=True, index=True)
    enseignant_id = Column(Integer, ForeignKey("enseignants.id", ondelete="CASCADE"), nullable=False)
    jour = Column(String(15), nullable=False)       # Lundi..Samedi
    heure_debut = Column(String(5), nullable=False)  # "08:00"
    heure_fin = Column(String(5), nullable=False)    # "12:00"
    type = Column(String(20), nullable=False, default="disponible")  # disponible | indisponible | preference


# --- Sprint 4: Course Needs, Constraints & Timetable Sessions ---

class BesoinCours(Base):
    __tablename__ = "besoins_cours"

    id = Column(Integer, primary_key=True, index=True)
    matiere_id = Column(Integer, ForeignKey("matieres.id", ondelete="CASCADE"), nullable=False)
    enseignant_id = Column(Integer, ForeignKey("enseignants.id", ondelete="CASCADE"), nullable=False)
    groupe_id = Column(Integer, ForeignKey("groupes.id", ondelete="CASCADE"), nullable=False)
    periode_id = Column(Integer, ForeignKey("periodes_academiques.id", ondelete="CASCADE"), nullable=False)
    type_seance = Column(String(20), nullable=False, default="cours")  # cours | TD | TP | laboratoire
    duree_minutes = Column(Integer, nullable=False, default=90)
    seances_par_semaine = Column(Integer, nullable=False, default=1)
    type_salle_requis = Column(String(20), nullable=False, default="cours")


class Contrainte(Base):
    __tablename__ = "contraintes"

    id = Column(Integer, primary_key=True, index=True)
    nom = Column(String(120), nullable=False)
    type = Column(String(15), nullable=False, default="dure")  # dure | souple
    categorie = Column(String(30), nullable=False, default="horaire")  # enseignant | salle | groupe | horaire
    description = Column(String(255), nullable=False, default="")
    actif = Column(Boolean, nullable=False, default=True)
    periode_id = Column(Integer, ForeignKey("periodes_academiques.id", ondelete="SET NULL"), nullable=True)


class Seance(Base):
    __tablename__ = "seances"

    id = Column(Integer, primary_key=True, index=True)
    besoin_id = Column(Integer, ForeignKey("besoins_cours.id", ondelete="SET NULL"), nullable=True)
    matiere_id = Column(Integer, ForeignKey("matieres.id", ondelete="CASCADE"), nullable=False)
    enseignant_id = Column(Integer, ForeignKey("enseignants.id", ondelete="CASCADE"), nullable=False, index=True)
    groupe_id = Column(Integer, ForeignKey("groupes.id", ondelete="CASCADE"), nullable=False, index=True)
    salle_id = Column(Integer, ForeignKey("salles.id", ondelete="CASCADE"), nullable=False, index=True)
    periode_id = Column(Integer, ForeignKey("periodes_academiques.id", ondelete="SET NULL"), nullable=True)
    jour = Column(String(15), nullable=False, index=True)       # Lundi..Samedi
    heure_debut = Column(String(5), nullable=False)  # "08:00"
    heure_fin = Column(String(5), nullable=False)    # "09:30"
    statut = Column(String(20), nullable=False, default="valide", index=True)  # brouillon | valide | publie

    matiere = relationship("Matiere", lazy="joined")
    enseignant = relationship("Enseignant", lazy="joined")
    groupe = relationship("Groupe", lazy="joined")
    salle = relationship("Salle", lazy="joined")


# --- Sprint 9: Notifications & Audit ---

class Notification(Base):
    __tablename__ = "notifications"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    titre = Column(String(120), nullable=False)
    message = Column(String(255), nullable=False)
    is_read = Column(Boolean, nullable=False, default=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    user_email = Column(String(255), nullable=False)
    action = Column(String(60), nullable=False)
    details = Column(String(255), nullable=False, default="")
    created_at = Column(DateTime(timezone=True), server_default=func.now())


# --- Course Supports (Word / PDF / PowerPoint) ---

support_groupe = Table(
    "support_groupe",
    Base.metadata,
    Column("support_id", Integer, ForeignKey("supports_cours.id", ondelete="CASCADE"), primary_key=True),
    Column("groupe_id", Integer, ForeignKey("groupes.id", ondelete="CASCADE"), primary_key=True),
)


class SupportSpace(Base):
    __tablename__ = "support_spaces"

    id = Column(Integer, primary_key=True, index=True)
    matiere_id = Column(Integer, ForeignKey("matieres.id", ondelete="CASCADE"), nullable=False)
    groupe_id = Column(Integer, ForeignKey("groupes.id", ondelete="CASCADE"), nullable=False)
    enseignant_id = Column(Integer, ForeignKey("enseignants.id", ondelete="SET NULL"), nullable=True)
    created_by = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    active_call_room = Column(String(120), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    matiere = relationship("Matiere", lazy="joined")
    groupe = relationship("Groupe", lazy="joined")
    enseignant = relationship("Enseignant", lazy="joined")
    folders = relationship("SupportFolder", cascade="all, delete-orphan", lazy="selectin")


class SupportFolder(Base):
    __tablename__ = "support_folders"

    id = Column(Integer, primary_key=True, index=True)
    space_id = Column(Integer, ForeignKey("support_spaces.id", ondelete="CASCADE"), nullable=False, index=True)
    nom = Column(String(100), nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())


class SupportCours(Base):
    __tablename__ = "supports_cours"

    id = Column(Integer, primary_key=True, index=True)
    titre = Column(String(150), nullable=False)
    filename = Column(String(255), nullable=False)
    stored_name = Column(String(255), nullable=False)
    matiere_id = Column(Integer, ForeignKey("matieres.id", ondelete="SET NULL"), nullable=True)
    folder_id = Column(Integer, ForeignKey("support_folders.id", ondelete="CASCADE"), nullable=True, index=True)
    uploaded_by = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    groupes = relationship("Groupe", secondary=support_groupe, lazy="selectin")
    matiere = relationship("Matiere", lazy="joined")


# --- Messaging (Private 1-to-1 & Class Channels) ---

class Message(Base):
    __tablename__ = "messages"

    id = Column(Integer, primary_key=True, index=True)
    sender_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    recipient_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=True, index=True)
    groupe_id = Column(Integer, ForeignKey("groupes.id", ondelete="CASCADE"), nullable=True, index=True)
    space_id = Column(Integer, ForeignKey("support_spaces.id", ondelete="CASCADE"), nullable=True, index=True)
    content = Column(String(1000), nullable=False)
    is_read = Column(Boolean, nullable=False, default=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    sender = relationship("User", foreign_keys=[sender_id], lazy="joined")
