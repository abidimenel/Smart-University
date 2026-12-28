from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from auth import hash_password, require_admin
from database import get_db
from models import User
from routes_ops import log_action
from schemas import UserCreate, UserRead, UserUpdate

router = APIRouter(prefix="/api/users", tags=["users"])


@router.get("", response_model=list[UserRead])
def list_users(
    role: str | None = None,
    is_active: bool | None = None,
    q: str | None = None,
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
    db: Session = Depends(get_db),
    _=Depends(require_admin),
):
    query = db.query(User)
    if role:
        query = query.filter(User.role == role)
    if is_active is not None:
        query = query.filter(User.is_active == is_active)
    if q:
        query = query.filter(User.full_name.ilike(f"%{q}%") | User.email.ilike(f"%{q}%"))
    return query.order_by(User.id).offset(skip).limit(limit).all()


@router.post("", response_model=UserRead, status_code=201)
def create_user(body: UserCreate, db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    if db.query(User).filter(User.email == body.email).first():
        raise HTTPException(409, "Email déjà utilisé")
    must_change = (
        body.must_change_password
        if body.must_change_password is not None
        else (body.role != "admin")
    )
    user = User(
        email=body.email,
        hashed_pwd=hash_password(body.password),
        full_name=body.full_name,
        role=body.role,
        groupe_id=body.groupe_id,
        must_change_password=must_change,
    )
    db.add(user)
    log_action(db, admin, "CREATE_USER", f"{body.email} ({body.role})")
    db.commit()
    db.refresh(user)
    return user


@router.get("/{user_id}", response_model=UserRead)
def get_user(user_id: int, db: Session = Depends(get_db), _=Depends(require_admin)):
    user = db.get(User, user_id)
    if not user:
        raise HTTPException(404, "Utilisateur introuvable")
    return user


@router.put("/{user_id}", response_model=UserRead)
def update_user(
    user_id: int, body: UserUpdate, db: Session = Depends(get_db), _=Depends(require_admin)
):
    user = db.get(User, user_id)
    if not user:
        raise HTTPException(404, "Utilisateur introuvable")
    if body.email and body.email != user.email:
        if db.query(User).filter(User.email == body.email).first():
            raise HTTPException(409, "Email déjà utilisé")
    updates = body.model_dump(exclude_unset=True)
    new_password = updates.pop("password", None)
    for field, value in updates.items():
        setattr(user, field, value)
    if new_password:
        user.hashed_pwd = hash_password(new_password)
        if "must_change_password" not in updates:
            user.must_change_password = user.role != "admin"
    db.commit()
    db.refresh(user)
    return user


@router.patch("/{user_id}/activate", response_model=UserRead)
def activate_user(user_id: int, db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    user = db.get(User, user_id)
    if not user:
        raise HTTPException(404)
    user.is_active = True
    log_action(db, admin, "ACTIVATE_USER", user.email)
    db.commit()
    db.refresh(user)
    return user


@router.patch("/{user_id}/deactivate", response_model=UserRead)
def deactivate_user(user_id: int, db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    user = db.get(User, user_id)
    if not user:
        raise HTTPException(404)
    user.is_active = False
    log_action(db, admin, "DEACTIVATE_USER", user.email)
    db.commit()
    db.refresh(user)
    return user


@router.delete("/{user_id}", status_code=204)
def delete_user(user_id: int, db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    user = db.get(User, user_id)
    if not user:
        raise HTTPException(404)
    log_action(db, admin, "DELETE_USER", user.email)
    db.delete(user)
    db.commit()
