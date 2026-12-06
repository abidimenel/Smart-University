"""JWT + bcrypt + FastAPI dependencies for auth and RBAC."""

from datetime import datetime, timedelta, timezone

from fastapi import Depends, HTTPException
from fastapi.security import OAuth2PasswordBearer
from jose import jwt, JWTError
from passlib.context import CryptContext
from sqlalchemy.orm import Session

from config import settings
from database import get_db
from models import User

pwd_ctx = CryptContext(schemes=["bcrypt"], deprecated="auto")
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/auth/login")


def hash_password(password: str) -> str:
    return pwd_ctx.hash(password)


def verify_password(plain: str, hashed: str) -> bool:
    return pwd_ctx.verify(plain, hashed)


def _create_token(data: dict, expires_delta: timedelta) -> str:
    return jwt.encode(
        {**data, "exp": datetime.now(timezone.utc) + expires_delta},
        settings.SECRET_KEY,
        algorithm=settings.ALGORITHM,
    )


def create_access_token(user_id: int, role: str) -> str:
    return _create_token(
        {"sub": str(user_id), "role": role},
        timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES),
    )


def create_refresh_token(user_id: int) -> str:
    return _create_token(
        {"sub": str(user_id), "type": "refresh"},
        timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS),
    )


def get_current_user(
    token: str = Depends(oauth2_scheme), db: Session = Depends(get_db)
) -> User:
    """Decode the JWT, load the user, reject if inactive."""
    try:
        payload = jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.ALGORITHM])
        if payload.get("type") == "refresh":
            raise ValueError
        user_id = int(payload["sub"])
    except (JWTError, ValueError, KeyError):
        raise HTTPException(401, "Token invalide")
    user = db.get(User, user_id)
    if not user or not user.is_active:
        raise HTTPException(401, "Utilisateur introuvable ou désactivé")
    return user


class RoleChecker:
    """FastAPI dependency: Depends(RoleChecker(["admin"]))"""

    def __init__(self, allowed: list[str]):
        self.allowed = allowed

    def __call__(self, user: User = Depends(get_current_user)) -> User:
        if user.role not in self.allowed:
            raise HTTPException(403, "Accès refusé")
        return user


require_admin = RoleChecker(["admin"])
require_staff = RoleChecker(["admin", "responsable"])
require_teacher_or_staff = RoleChecker(["admin", "responsable", "enseignant"])
