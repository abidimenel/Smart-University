"""US-29 (WebSocket + REST notifications) & US-31 (Audit log)."""

import asyncio
from collections import defaultdict
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, Query, WebSocket, WebSocketDisconnect
from jose import JWTError, jwt
from sqlalchemy.orm import Session

from auth import get_current_user, require_admin
from config import settings
from database import SessionLocal, get_db
from models import AuditLog, Groupe, Notification, SupportSpace, User
from schemas import AuditLogRead, NotificationRead

router = APIRouter(prefix="/api", tags=["ops"])


class ConnectionManager:
    def __init__(self):
        self.active: dict[int, list[WebSocket]] = defaultdict(list)
        self.loop: asyncio.AbstractEventLoop | None = None

    def set_loop(self, loop: asyncio.AbstractEventLoop):
        self.loop = loop

    async def connect(self, user_id: int, ws: WebSocket):
        self.loop = asyncio.get_running_loop()
        await ws.accept()
        self.active[user_id].append(ws)

    def disconnect(self, user_id: int, ws: WebSocket):
        conns = self.active.get(user_id)
        if conns and ws in conns:
            conns.remove(ws)
            if not conns:
                del self.active[user_id]

    async def push(self, user_id: int, payload: dict):
        for ws in list(self.active.get(user_id, [])):
            try:
                await ws.send_json(payload)
            except Exception:
                self.disconnect(user_id, ws)

    def push_sync(self, user_id: int, payload: dict):
        """Schedule a WebSocket push safely from either async or sync worker-thread handlers."""
        if not self.active.get(user_id):
            return
        try:
            running = asyncio.get_running_loop()
        except RuntimeError:
            running = None
        if running and running is self.loop:
            running.create_task(self.push(user_id, payload))
        elif self.loop and self.loop.is_running():
            asyncio.run_coroutine_threadsafe(self.push(user_id, payload), self.loop)


ws_manager = ConnectionManager()


def notify_users(db: Session, user_ids: set[int], titre: str, message: str):
    """Persist notifications in DB and push over active WebSockets (best-effort)."""
    if not user_ids:
        return
    rows = []
    for uid in user_ids:
        n = Notification(user_id=uid, titre=titre, message=message)
        db.add(n)
        rows.append(n)
    db.flush()

    now_iso = datetime.now(timezone.utc).isoformat()
    for n in rows:
        payload = {
            "id": n.id,
            "titre": n.titre,
            "message": n.message,
            "is_read": n.is_read,
            "created_at": n.created_at.isoformat() if n.created_at else now_iso,
        }
        ws_manager.push_sync(n.user_id, payload)


def log_action(db: Session, user: User | None, action: str, details: str = ""):
    db.add(
        AuditLog(
            user_id=user.id if user else None,
            user_email=user.email if user else "system",
            action=action,
            details=details[:255],
        )
    )


@router.websocket("/ws/notifications")
async def ws_notifications(ws: WebSocket, token: str = Query(...)):
    try:
        payload = jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.ALGORITHM])
        if payload.get("type") == "refresh":
            raise ValueError
        user_id = int(payload["sub"])
        with SessionLocal() as db:
            user = db.get(User, user_id)
            if not user or not user.is_active:
                await ws.close(code=1008)
                return
    except (JWTError, ValueError, KeyError):
        await ws.close(code=1008)
        return

    await ws_manager.connect(user_id, ws)
    try:
        while True:
            data = await ws.receive_json()
            if data.get("event") == "ping":
                await ws.send_json({"event": "pong"})
                continue
            # Relay real-time whiteboard strokes to channel members
            if data.get("event") in ("draw", "clear_board") and data.get("space_id"):
                with SessionLocal() as db:
                    sp = db.get(SupportSpace, int(data["space_id"]))
                    if sp:
                        child_gids = [
                            gid for (gid,) in db.query(Groupe.id).filter(Groupe.parent_id == sp.groupe_id).all()
                        ]
                        targets = {
                            uid
                            for (uid,) in db.query(User.id).filter(User.groupe_id.in_([sp.groupe_id, *child_gids])).all()
                        } | {sp.created_by}
                        if sp.enseignant and sp.enseignant.user_id:
                            targets.add(sp.enseignant.user_id)
                        for uid in targets:
                            if uid != user_id:
                                await ws_manager.push(uid, data)
    except WebSocketDisconnect:
        ws_manager.disconnect(user_id, ws)
    except Exception:
        ws_manager.disconnect(user_id, ws)


@router.get("/notifications", response_model=list[NotificationRead])
def list_notifications(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return (
        db.query(Notification)
        .filter(Notification.user_id == user.id)
        .order_by(Notification.id.desc())
        .limit(50)
        .all()
    )


@router.patch("/notifications/read-all")
def read_all_notifications(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    db.query(Notification).filter(
        Notification.user_id == user.id, Notification.is_read.is_(False)
    ).update({"is_read": True}, synchronize_session=False)
    db.commit()
    return {"ok": True}


@router.patch("/notifications/{notif_id}/read", response_model=NotificationRead)
def read_notification(
    notif_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)
):
    n = db.get(Notification, notif_id)
    if not n or n.user_id != user.id:
        raise HTTPException(404, "Notification introuvable")
    n.is_read = True
    db.commit()
    db.refresh(n)
    return n


@router.get("/audit", response_model=list[AuditLogRead])
def list_audit(
    action: str | None = None,
    limit: int = Query(100, ge=1, le=500),
    db: Session = Depends(get_db),
    _=Depends(require_admin),
):
    q = db.query(AuditLog)
    if action:
        q = q.filter(AuditLog.action == action)
    return q.order_by(AuditLog.id.desc()).limit(limit).all()
