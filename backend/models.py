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
