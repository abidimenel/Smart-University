"""Private 1-to-1 and per-teacher/class space channel messaging with live WebSocket push."""

import uuid
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import and_, or_
from sqlalchemy.orm import Session

from auth import get_current_user, require_teacher_or_staff
from database import get_db, get_or_404
from models import Enseignant, Message, Notification, SupportSpace, User
from routes_ops import ws_manager
from routes_supports import _owns_space, _teacher_for_user
from schemas import MessageCreate, MessageRead

router = APIRouter(prefix="/api/messages", tags=["messages"])


def _check_space_access(db: Session, user: User, sp: SupportSpace):
    if user.role == "etudiant" and user.groupe_id != sp.groupe_id:
        raise HTTPException(403, "Accès refusé à ce canal")
    if user.role == "enseignant" and not _owns_space(db, user, sp):
        raise HTTPException(403, "Ce canal appartient à un autre enseignant")


@router.get("/contacts")
def list_contacts(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    if user.role == "etudiant":
        users = (
            db.query(User)
            .filter(User.is_active.is_(True), User.role.in_(["enseignant", "admin", "responsable"]))
            .order_by(User.full_name)
            .all()
        )
        spaces = (
            db.query(SupportSpace).filter(SupportSpace.groupe_id == user.groupe_id).order_by(SupportSpace.id).all()
            if user.groupe_id
            else []
        )
    else:
        users = (
            db.query(User)
            .filter(User.is_active.is_(True), User.id != user.id)
            .order_by(User.role, User.full_name)
            .all()
        )
        sq = db.query(SupportSpace)
        if user.role == "enseignant":
            ens = _teacher_for_user(db, user)
            sq = sq.filter(
                or_(SupportSpace.created_by == user.id, SupportSpace.enseignant_id == (ens.id if ens else -1))
            )
        spaces = sq.order_by(SupportSpace.id).all()

    return {
        "users": [{"id": u.id, "full_name": u.full_name, "role": u.role} for u in users],
        "spaces": [
            {
                "id": sp.id,
                "matiere_nom": sp.matiere.nom,
                "groupe_nom": sp.groupe.nom,
                "groupe_id": sp.groupe_id,
                "active_call_room": sp.active_call_room,
            }
            for sp in spaces
        ],
    }


@router.get("/unread")
def get_unread(db: Session = Depends(get_db), me: User = Depends(get_current_user)):
    rows = (
        db.query(Message.sender_id)
        .filter(Message.recipient_id == me.id, Message.is_read.is_(False))
        .all()
    )
    return {"total": len(rows), "sender_ids": sorted({r[0] for r in rows})}


@router.get("", response_model=list[MessageRead])
def list_messages(
    user_id: int | None = None,
    space_id: int | None = None,
    db: Session = Depends(get_db),
    me: User = Depends(get_current_user),
):
    if (user_id is None) == (space_id is None):
        raise HTTPException(400, "Précisez user_id ou space_id")

    if space_id is not None:
        sp = get_or_404(db, SupportSpace, space_id)
        _check_space_access(db, me, sp)
        rows = db.query(Message).filter(Message.space_id == space_id).order_by(Message.id).all()
    else:
        db.query(Message).filter(
            Message.sender_id == user_id,
            Message.recipient_id == me.id,
            Message.is_read.is_(False),
        ).update({"is_read": True}, synchronize_session=False)
        db.commit()
        rows = (
            db.query(Message)
            .filter(
                Message.space_id.is_(None),
                or_(
                    and_(Message.sender_id == me.id, Message.recipient_id == user_id),
                    and_(Message.sender_id == user_id, Message.recipient_id == me.id),
                ),
            )
            .order_by(Message.id)
            .all()
        )
    return [MessageRead.from_orm_enriched(m) for m in rows]


@router.post("", response_model=MessageRead, status_code=201)
async def send_message(
    body: MessageCreate,
    db: Session = Depends(get_db),
    me: User = Depends(get_current_user),
):
    if (body.recipient_id is None) == (body.space_id is None):
        raise HTTPException(400, "Précisez recipient_id ou space_id")

    sp = None
    if body.space_id is not None:
        sp = get_or_404(db, SupportSpace, body.space_id)
        _check_space_access(db, me, sp)
    elif not db.get(User, body.recipient_id):
        raise HTTPException(404, "Destinataire introuvable")

    m = Message(
        sender_id=me.id,
        recipient_id=body.recipient_id,
        space_id=sp.id if sp else None,
        groupe_id=sp.groupe_id if sp else None,
        content=body.content.strip(),
    )
    db.add(m)
    db.commit()
    db.refresh(m)

    out = MessageRead.from_orm_enriched(m)
    payload = {"event": "message", **out.model_dump(mode="json")}
    if sp is not None:
        # Only students in that class + the assigned teacher
        targets = {
            uid
            for (uid,) in db.query(User.id).filter(User.groupe_id == sp.groupe_id).all()
        } | {sp.created_by}
        if sp.enseignant:
            if sp.enseignant.user_id:
                targets.add(sp.enseignant.user_id)
            elif sp.enseignant.email:
                u = db.query(User.id).filter(User.email == sp.enseignant.email).first()
                if u:
                    targets.add(u[0])
    else:
        targets = {me.id, body.recipient_id}

    for uid in targets:
        await ws_manager.push(uid, payload)

    return out


def _space_student_ids(db: Session, sp: SupportSpace) -> set[int]:
    return {uid for (uid,) in db.query(User.id).filter(User.groupe_id == sp.groupe_id).all()}


@router.post("/spaces/{space_id}/call/start")
async def start_call(
    space_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_teacher_or_staff),
):
    sp = get_or_404(db, SupportSpace, space_id)
    if not _owns_space(db, user, sp):
        raise HTTPException(403, "Accès refusé")
    if not sp.active_call_room:
        sp.active_call_room = f"iteam-smart-{sp.id}-{uuid.uuid4().hex[:8]}"
        db.commit()

    student_ids = _space_student_ids(db, sp)
    notifs = []
    for uid in student_ids:
        n = Notification(
            user_id=uid,
            titre=f"Appel vidéo — {sp.matiere.nom}",
            message=f"{user.full_name} a démarré un appel pour {sp.groupe.nom}.",
        )
        db.add(n)
        notifs.append(n)
    db.commit()

    for n in notifs:
        await ws_manager.push(
            n.user_id,
            {
                "id": n.id,
                "titre": n.titre,
                "message": n.message,
                "is_read": False,
                "created_at": n.created_at.isoformat() if n.created_at else "",
            },
        )
    for uid in student_ids | {user.id}:
        await ws_manager.push(uid, {"event": "call", "space_id": sp.id, "room": sp.active_call_room})

    return {"room": sp.active_call_room}


@router.post("/spaces/{space_id}/call/end")
async def end_call(
    space_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_teacher_or_staff),
):
    sp = get_or_404(db, SupportSpace, space_id)
    if not _owns_space(db, user, sp):
        raise HTTPException(403, "Accès refusé")
    sp.active_call_room = None
    db.commit()

    for uid in _space_student_ids(db, sp) | {user.id}:
        await ws_manager.push(uid, {"event": "call", "space_id": sp.id, "room": None})

    return {"room": None}
