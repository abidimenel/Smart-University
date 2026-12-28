from datetime import datetime, timedelta, timezone
import hashlib
import secrets

from fastapi import APIRouter, Depends, HTTPException
from jose import jwt, JWTError
from sqlalchemy import func
from sqlalchemy.orm import Session

from auth import (
    hash_password,
    verify_password,
    create_access_token,
    create_refresh_token,
    get_current_user,
)
from config import settings
from database import get_db
from email_service import SMTPNotConfiguredError, send_password_reset_email
from models import PasswordResetToken, User
from routes_ops import log_action
from schemas import (
    ChangePasswordRequest,
    ForgotPasswordRequest,
    LoginRequest,
    RefreshRequest,
    ResetPasswordRequest,
    TokenResponse,
    UserRead,
)

router = APIRouter(prefix="/api/auth", tags=["auth"])


def _hash_secret(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


@router.post("/login", response_model=TokenResponse)
def login(body: LoginRequest, db: Session = Depends(get_db)):
    user = db.query(User).filter(func.lower(User.email) == body.email.strip().lower()).first()
    if not user or not verify_password(body.password, user.hashed_pwd):
        raise HTTPException(401, "Email ou mot de passe incorrect")
    if not user.is_active:
        raise HTTPException(403, "Compte désactivé")
    return TokenResponse(
        access_token=create_access_token(user.id, user.role),
        refresh_token=create_refresh_token(user.id),
        user=UserRead.model_validate(user),
    )


@router.post("/refresh")
def refresh(body: RefreshRequest, db: Session = Depends(get_db)):
    try:
        payload = jwt.decode(
            body.refresh_token, settings.SECRET_KEY, algorithms=[settings.ALGORITHM]
        )
        if payload.get("type") != "refresh":
            raise ValueError
        user = db.get(User, int(payload["sub"]))
    except (JWTError, ValueError, KeyError):
        raise HTTPException(401, "Refresh token invalide")
    if not user or not user.is_active:
        raise HTTPException(401, "Utilisateur introuvable")
    return {"access_token": create_access_token(user.id, user.role), "token_type": "bearer"}


@router.get("/me", response_model=UserRead)
def me(user: User = Depends(get_current_user)):
    return user


@router.post("/change-password", response_model=UserRead)
def change_password(
    body: ChangePasswordRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not verify_password(body.current_password, user.hashed_pwd):
        raise HTTPException(400, "Mot de passe actuel incorrect")
    if verify_password(body.new_password, user.hashed_pwd):
        raise HTTPException(400, "Le nouveau mot de passe doit être différent de l'ancien")
    user.hashed_pwd = hash_password(body.new_password)
    user.must_change_password = False
    log_action(db, user, "CHANGE_PASSWORD", user.email)
    db.commit()
    db.refresh(user)
    return user


@router.post("/forgot-password")
def forgot_password(body: ForgotPasswordRequest, db: Session = Depends(get_db)):
    if not settings.SMTP_HOST.strip():
        raise HTTPException(
            503,
            "Service SMTP non configuré. Renseignez SMTP_HOST, SMTP_USER et SMTP_PASSWORD dans backend/.env.",
        )

    user = db.query(User).filter(func.lower(User.email) == body.email.strip().lower()).first()
    if user and user.is_active:
        db.query(PasswordResetToken).filter(
            PasswordResetToken.user_id == user.id,
            PasswordResetToken.used_at.is_(None),
        ).delete()

        raw_token = secrets.token_urlsafe(32)
        code = f"{secrets.randbelow(1000000):06d}"
        expires_at = datetime.now(timezone.utc) + timedelta(
            minutes=settings.RESET_TOKEN_EXPIRE_MINUTES
        )
        reset_entry = PasswordResetToken(
            user_id=user.id,
            token_hash=_hash_secret(raw_token),
            code_hash=_hash_secret(code),
            expires_at=expires_at,
        )
        db.add(reset_entry)
        db.flush()

        reset_link = f"{settings.FRONTEND_URL.rstrip('/')}/reset-password?token={raw_token}"
        try:
            send_password_reset_email(
                to_email=user.email,
                full_name=user.full_name,
                reset_link=reset_link,
                code=code,
                expires_minutes=settings.RESET_TOKEN_EXPIRE_MINUTES,
            )
        except SMTPNotConfiguredError as exc:
            db.rollback()
            raise HTTPException(503, str(exc))
        except Exception as exc:
            db.rollback()
            raise HTTPException(502, f"Échec de l'envoi de l'email SMTP : {exc}")

        log_action(db, user, "FORGOT_PASSWORD_REQUEST", user.email)
        db.commit()

    return {
        "message": "Si un compte actif correspond à cet email, un code et un lien de réinitialisation ont été envoyés."
    }


@router.post("/reset-password")
def reset_password(body: ResetPasswordRequest, db: Session = Depends(get_db)):
    now = datetime.now(timezone.utc)
    reset_entry = None

    if body.token and body.token.strip():
        reset_entry = (
            db.query(PasswordResetToken)
            .filter(
                PasswordResetToken.token_hash == _hash_secret(body.token.strip()),
                PasswordResetToken.used_at.is_(None),
            )
            .first()
        )
    elif body.email and body.code and body.code.strip():
        user_by_email = (
            db.query(User)
            .filter(func.lower(User.email) == body.email.strip().lower())
            .first()
        )
        if user_by_email:
            reset_entry = (
                db.query(PasswordResetToken)
                .filter(
                    PasswordResetToken.user_id == user_by_email.id,
                    PasswordResetToken.code_hash == _hash_secret(body.code.strip()),
                    PasswordResetToken.used_at.is_(None),
                )
                .order_by(PasswordResetToken.id.desc())
                .first()
            )
    else:
        raise HTTPException(400, "Token ou email + code requis")

    if not reset_entry:
        raise HTTPException(400, "Lien ou code de réinitialisation invalide ou déjà utilisé")

    expires_at = reset_entry.expires_at
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if expires_at < now:
        raise HTTPException(400, "Lien ou code de réinitialisation expiré")

    user = db.get(User, reset_entry.user_id)
    if not user or not user.is_active:
        raise HTTPException(403, "Compte introuvable ou désactivé")

    user.hashed_pwd = hash_password(body.new_password)
    user.must_change_password = False
    reset_entry.used_at = now
    log_action(db, user, "RESET_PASSWORD", user.email)
    db.commit()
    return {"message": "Mot de passe réinitialisé avec succès."}
