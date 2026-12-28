"""SMTP email delivery helpers for password reset notifications."""

from email.message import EmailMessage
from email.utils import formataddr
import html
import smtplib

from config import settings


class SMTPNotConfiguredError(RuntimeError):
    """Raised when SMTP_HOST is not configured."""


def send_password_reset_email(
    to_email: str,
    full_name: str,
    reset_link: str,
    code: str,
    expires_minutes: int,
) -> None:
    """Send a password reset email containing both a clickable link and a 6-digit code."""
    if not settings.SMTP_HOST.strip():
        raise SMTPNotConfiguredError(
            "Service SMTP non configuré (renseignez SMTP_HOST, SMTP_USER et SMTP_PASSWORD dans backend/.env)"
        )

    from_email = settings.SMTP_FROM_EMAIL.strip() or settings.SMTP_USER.strip() or "noreply@iteam.tn"
    msg = EmailMessage()
    msg["Subject"] = "Réinitialisation de votre mot de passe — iTeam University"
    msg["From"] = formataddr((settings.SMTP_FROM_NAME, from_email))
    msg["To"] = to_email

    text_body = (
        f"Bonjour {full_name},\n\n"
        "Vous avez demandé la réinitialisation de votre mot de passe sur iTeam University.\n\n"
        f"Code de vérification : {code}\n"
        f"Ou cliquez sur ce lien : {reset_link}\n\n"
        f"Ce code et ce lien expirent dans {expires_minutes} minutes.\n"
        "Si vous n'êtes pas à l'origine de cette demande, ignorez cet email.\n"
    )
    safe_name = html.escape(full_name)
    safe_link = html.escape(reset_link, quote=True)
    html_body = f"""
    <html>
      <body style="font-family: Arial, sans-serif; color: #1f2937; line-height: 1.5;">
        <div style="max-width: 520px; margin: 0 auto; border: 1px solid #e5e7eb; border-radius: 10px; padding: 24px;">
          <h2 style="color: #1a237e; margin-top: 0;">iTeam University — Réinitialisation du mot de passe</h2>
          <p>Bonjour <strong>{safe_name}</strong>,</p>
          <p>Vous avez demandé la réinitialisation de votre mot de passe.</p>
          <p style="margin: 20px 0;">
            <span style="display: inline-block; font-size: 24px; letter-spacing: 6px; font-weight: bold; color: #1a237e; background: #eef2ff; padding: 10px 18px; border-radius: 8px;">
              {code}
            </span>
          </p>
          <p>Vous pouvez également cliquer directement sur le bouton ci-dessous :</p>
          <p style="margin: 20px 0;">
            <a href="{safe_link}" style="background: #1a237e; color: #ffffff; text-decoration: none; padding: 10px 18px; border-radius: 6px; display: inline-block; font-weight: bold;">
              Réinitialiser mon mot de passe
            </a>
          </p>
          <p style="font-size: 12px; color: #6b7280;">
            Ce code et ce lien expirent dans {expires_minutes} minutes. Si vous n'avez pas demandé cette réinitialisation, ignorez cet email.
          </p>
        </div>
      </body>
    </html>
    """
    msg.set_content(text_body)
    msg.add_alternative(html_body, subtype="html")

    if settings.SMTP_USE_SSL:
        with smtplib.SMTP_SSL(settings.SMTP_HOST, settings.SMTP_PORT, timeout=15) as server:
            if settings.SMTP_USER and settings.SMTP_PASSWORD:
                server.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
            server.send_message(msg)
    else:
        with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=15) as server:
            server.ehlo()
            if settings.SMTP_USE_TLS:
                server.starttls()
                server.ehlo()
            if settings.SMTP_USER and settings.SMTP_PASSWORD:
                server.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
            server.send_message(msg)
