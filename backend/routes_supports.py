"""Course spaces (per subject & class), folders, and file upload/download."""

from pathlib import Path
import uuid
import boto3
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse, StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import or_
from sqlalchemy.orm import Session

from auth import get_current_user, require_admin, require_teacher_or_staff
from config import settings
from database import get_db, get_or_404
from models import Enseignant, Groupe, SupportCours, SupportFolder, SupportSpace, User
from routes_ops import log_action
from schemas import SupportRead

router = APIRouter(prefix="/api/supports", tags=["supports"])

UPLOAD_DIR = Path("uploads")
UPLOAD_DIR.mkdir(exist_ok=True)
ALLOWED_EXTS = {".pdf", ".doc", ".docx", ".ppt", ".pptx"}
MAX_BYTES = 20 * 1024 * 1024  # 20 MB


def _s3_client():
    if not settings.S3_BUCKET:
        return None
    return boto3.client(
        "s3",
        endpoint_url=settings.S3_ENDPOINT or None,
        aws_access_key_id=settings.S3_ACCESS_KEY,
        aws_secret_access_key=settings.S3_SECRET_KEY,
    )


class SpaceCreate(BaseModel):
    matiere_id: int
    groupe_id: int
    enseignant_id: int | None = None


class FolderCreate(BaseModel):
    nom: str = Field(min_length=1, max_length=100)


def _teacher_for_user(db: Session, user: User) -> Enseignant | None:
    return (
        db.query(Enseignant)
        .filter(or_(Enseignant.user_id == user.id, Enseignant.email == user.email))
        .first()
    )


def _owns_space(db: Session, user: User, sp: SupportSpace) -> bool:
    if user.role in ("admin", "responsable"):
        return True
    ens = _teacher_for_user(db, user)
    return sp.created_by == user.id or (ens is not None and sp.enseignant_id == ens.id)


def _space_dict(sp: SupportSpace) -> dict:
    return {
        "id": sp.id,
        "matiere_id": sp.matiere_id,
        "matiere_nom": sp.matiere.nom,
        "groupe_id": sp.groupe_id,
        "groupe_nom": sp.groupe.nom,
        "enseignant_id": sp.enseignant_id,
        "created_by": sp.created_by,
        "folders": [{"id": f.id, "nom": f.nom} for f in sorted(sp.folders, key=lambda x: x.id)],
    }


@router.get("/spaces")
def list_spaces(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    q = db.query(SupportSpace)
    if user.role == "etudiant":
        if not user.groupe_id:
            return []
        q = q.filter(SupportSpace.groupe_id == user.groupe_id)
    elif user.role == "enseignant":
        ens = _teacher_for_user(db, user)
        q = q.filter(
            or_(SupportSpace.created_by == user.id, SupportSpace.enseignant_id == (ens.id if ens else -1))
        )
    return [_space_dict(sp) for sp in q.order_by(SupportSpace.id).all()]


@router.post("/spaces", status_code=201)
def create_space(
    body: SpaceCreate,
    db: Session = Depends(get_db),
    user: User = Depends(require_admin),
):
    existing = (
        db.query(SupportSpace)
        .filter(SupportSpace.matiere_id == body.matiere_id, SupportSpace.groupe_id == body.groupe_id)
        .first()
    )
    if existing:
        raise HTTPException(409, "Cet espace existe déjà pour cette matière et cette classe")

    sp = SupportSpace(
        matiere_id=body.matiere_id,
        groupe_id=body.groupe_id,
        enseignant_id=body.enseignant_id,
        created_by=user.id,
    )
    db.add(sp)
    db.flush()
    db.add(SupportFolder(space_id=sp.id, nom="Général"))
    db.commit()
    db.refresh(sp)
    return _space_dict(sp)


@router.post("/spaces/{space_id}/folders", status_code=201)
def create_folder(
    space_id: int,
    body: FolderCreate,
    db: Session = Depends(get_db),
    user: User = Depends(require_teacher_or_staff),
):
    sp = get_or_404(db, SupportSpace, space_id)
    if not _owns_space(db, user, sp):
        raise HTTPException(403, "Accès refusé")
    f = SupportFolder(space_id=sp.id, nom=body.nom.strip())
    db.add(f)
    db.commit()
    db.refresh(f)
    return {"id": f.id, "nom": f.nom}


@router.delete("/folders/{folder_id}", status_code=204)
def delete_folder(
    folder_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_teacher_or_staff),
):
    f = get_or_404(db, SupportFolder, folder_id)
    sp = get_or_404(db, SupportSpace, f.space_id)
    if not _owns_space(db, user, sp):
        raise HTTPException(403, "Accès refusé")
    db.delete(f)
    db.commit()


@router.get("", response_model=list[SupportRead])
def list_supports(
    folder_id: int | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    q = db.query(SupportCours)
    if folder_id is not None:
        q = q.filter(SupportCours.folder_id == folder_id)
    if user.role == "etudiant":
        if not user.groupe_id:
            return []
        q = q.filter(SupportCours.groupes.any(Groupe.id == user.groupe_id))
    elif user.role == "enseignant":
        q = q.filter(SupportCours.uploaded_by == user.id)
    return [SupportRead.from_orm_enriched(s) for s in q.order_by(SupportCours.id.desc()).all()]


@router.post("", response_model=SupportRead, status_code=201)
async def upload_support(
    titre: str = Form(..., min_length=2, max_length=150),
    groupe_ids: str = Form(...),
    matiere_id: int | None = Form(None),
    folder_id: int | None = Form(None),
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    user: User = Depends(require_teacher_or_staff),
):
    ext = Path(file.filename or "").suffix.lower()
    if ext not in ALLOWED_EXTS:
        raise HTTPException(400, "Format non autorisé (PDF, Word ou PowerPoint uniquement)")

    content = await file.read()
    if len(content) > MAX_BYTES:
        raise HTTPException(400, "Fichier trop volumineux (max 20 Mo)")

    try:
        gids = [int(x) for x in groupe_ids.split(",") if x.strip()]
    except ValueError:
        raise HTTPException(400, "groupe_ids invalide")
    if not gids:
        raise HTTPException(400, "Sélectionnez au moins une classe")

    stored_name = f"{uuid.uuid4().hex}{ext}"
    s3 = _s3_client()
    if s3:
        s3.put_object(Bucket=settings.S3_BUCKET, Key=stored_name, Body=content)
    else:
        (UPLOAD_DIR / stored_name).write_bytes(content)

    s = SupportCours(
        titre=titre.strip(),
        filename=Path(file.filename or stored_name).name,
        stored_name=stored_name,
        matiere_id=matiere_id,
        folder_id=folder_id,
        uploaded_by=user.id,
        groupes=db.query(Groupe).filter(Groupe.id.in_(gids)).all(),
    )
    db.add(s)
    log_action(db, user, "UPLOAD_SUPPORT", f"{s.titre} ({s.filename})")
    db.commit()
    db.refresh(s)
    return SupportRead.from_orm_enriched(s)


@router.get("/{support_id}/download")
def download_support(
    support_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)
):
    s = get_or_404(db, SupportCours, support_id)
    if user.role == "etudiant" and (not user.groupe_id or user.groupe_id not in {g.id for g in s.groupes}):
        raise HTTPException(403, "Accès refusé pour votre classe")
    s3 = _s3_client()
    if s3:
        obj = s3.get_object(Bucket=settings.S3_BUCKET, Key=s.stored_name)
        return StreamingResponse(
            obj["Body"],
            media_type="application/octet-stream",
            headers={"Content-Disposition": f'attachment; filename="{s.filename}"'},
        )
    path = UPLOAD_DIR / s.stored_name
    if not path.exists():
        raise HTTPException(404, "Fichier introuvable sur le serveur")
    return FileResponse(path, filename=s.filename)


@router.delete("/{support_id}", status_code=204)
def delete_support(
    support_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_teacher_or_staff),
):
    s = get_or_404(db, SupportCours, support_id)
    if user.role == "enseignant" and s.uploaded_by != user.id:
        raise HTTPException(403, "Vous ne pouvez supprimer que vos propres supports")
    s3 = _s3_client()
    if s3:
        s3.delete_object(Bucket=settings.S3_BUCKET, Key=s.stored_name)
    else:
        (UPLOAD_DIR / s.stored_name).unlink(missing_ok=True)
    log_action(db, user, "DELETE_SUPPORT", s.titre)
    db.delete(s)
    db.commit()
