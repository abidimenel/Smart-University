"""Private 1-to-1 and per-class channel messaging with live WebSocket push."""

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import and_, or_
from sqlalchemy.orm import Session

from auth import get_current_user
from database import get_db
from models import Groupe, Message, User
from routes_ops import ws_manager
from schemas import MessageCreate, MessageRead

router = APIRouter(prefix="/api/messages", tags=["messages"])


def _check_group_access(user: User, groupe_id: int):
    if user.role == "etudiant" and user.groupe_id != groupe_id:
        raise HTTPException(403, "Accès refusé à ce canal de classe")


@router.get("/contacts")
def list_contacts(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    if user.role == "etudiant":
        users = (
            db.query(User)
            .filter(User.is_active.is_(True), User.role.in_(["enseignant", "admin", "responsable"]))
            .order_by(User.full_name)
            .all()
        )
        groupes = db.query(Groupe).filter(Groupe.id == user.groupe_id).all() if user.groupe_id else []
    else:
        users = (
            db.query(User)
            .filter(User.is_active.is_(True), User.id != user.id)
            .order_by(User.role, User.full_name)
            .all()
        )
        groupes = db.query(Groupe).order_by(Groupe.nom).all()

    return {
        "users": [{"id": u.id, "full_name": u.full_name, "role": u.role} for u in users],
        "groupes": [{"id": g.id, "nom": g.nom} for g in groupes],
    }


@router.get("/unread")
def get_unread(db: Session = Depends(get_db), me: User = Depends(get_current_user)):
    rows = (
        db.query(Message.sender_id)
        .filter(Message.recipient_id == me.id, Message.is_read.is_(False))
        .all()
    )
    sender_ids = sorted({r[0] for r in rows})
    return {"total": len(rows), "sender_ids": sender_ids}


@router.get("", response_model=list[MessageRead])
def list_messages(
    user_id: int | None = None,
    groupe_id: int | None = None,
    db: Session = Depends(get_db),
    me: User = Depends(get_current_user),
):
    if (user_id is None) == (groupe_id is None):
        raise HTTPException(400, "Précisez user_id ou groupe_id")

    if groupe_id is not None:
        _check_group_access(me, groupe_id)
        rows = db.query(Message).filter(Message.groupe_id == groupe_id).order_by(Message.id).all()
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
                Message.groupe_id.is_(None),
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
    if (body.recipient_id is None) == (body.groupe_id is None):
        raise HTTPException(400, "Précisez recipient_id ou groupe_id")

    if body.groupe_id is not None:
        _check_group_access(me, body.groupe_id)
        if not db.get(Groupe, body.groupe_id):
            raise HTTPException(404, "Classe introuvable")
    elif not db.get(User, body.recipient_id):
        raise HTTPException(404, "Destinataire introuvable")

    m = Message(
        sender_id=me.id,
        recipient_id=body.recipient_id,
        groupe_id=body.groupe_id,
        content=body.content.strip(),
    )
    db.add(m)
    db.commit()
    db.refresh(m)

    out = MessageRead.from_orm_enriched(m)
    payload = {"event": "message", **out.model_dump(mode="json")}
    if body.groupe_id is not None:
        targets = {
            uid
            for (uid,) in db.query(User.id)
            .filter(or_(User.groupe_id == body.groupe_id, User.role != "etudiant"))
            .all()
        }
    else:
        targets = {me.id, body.recipient_id}

    for uid in targets:
        await ws_manager.push(uid, payload)

    return out
