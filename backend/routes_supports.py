"""Upload & download of course files (Word, PDF, PowerPoint) per class."""

from pathlib import Path
import uuid
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from auth import get_current_user, require_teacher_or_staff
from database import get_db, get_or_404
from models import Groupe, SupportCours, User
from routes_ops import log_action
from schemas import SupportRead

router = APIRouter(prefix="/api/supports", tags=["supports"])

UPLOAD_DIR = Path("uploads")
UPLOAD_DIR.mkdir(exist_ok=True)
ALLOWED_EXTS = {".pdf", ".doc", ".docx", ".ppt", ".pptx"}
MAX_BYTES = 20 * 1024 * 1024  # 20 MB


@router.get("", response_model=list[SupportRead])
def list_supports(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    q = db.query(SupportCours)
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
    groupe_ids: str = Form(...),  # comma-separated group IDs, e.g. "1,2"
    matiere_id: int | None = Form(None),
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
    (UPLOAD_DIR / stored_name).write_bytes(content)

    s = SupportCours(
        titre=titre.strip(),
        filename=Path(file.filename or stored_name).name,
        stored_name=stored_name,
        matiere_id=matiere_id,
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
    (UPLOAD_DIR / s.stored_name).unlink(missing_ok=True)
    log_action(db, user, "DELETE_SUPPORT", s.titre)
    db.delete(s)
    db.commit()
