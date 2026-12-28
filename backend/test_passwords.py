"""Tests for forced first-login password change and SMTP forgot/reset password flow."""

import re
import smtplib
from fastapi.testclient import TestClient

from config import settings
from main import app


class FakeSMTP:
    sent_messages = []

    def __init__(self, host, port, timeout=15):
        self.host = host
        self.port = port

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False

    def ehlo(self):
        pass

    def starttls(self):
        pass

    def login(self, user, password):
        pass

    def send_message(self, msg):
        FakeSMTP.sent_messages.append(msg)


with TestClient(app) as client:
    # 1. Admin login
    r = client.post("/api/auth/login", json={"email": "admin@iteam.tn", "password": settings.ADMIN_PASSWORD})
    assert r.status_code == 200, r.text
    admin_hdr = {"Authorization": f"Bearer {r.json()['access_token']}"}
    assert r.json()["user"]["must_change_password"] is False

    # Clean up if leftover
    for u in client.get("/api/users", headers=admin_hdr).json():
        if u["email"] == "pwd.test.etu@iteam.tn":
            client.delete(f"/api/users/{u['id']}", headers=admin_hdr)

    # 2. Admin creates student -> must_change_password defaults to True
    r = client.post(
        "/api/users",
        headers=admin_hdr,
        json={
            "email": "pwd.test.etu@iteam.tn",
            "password": "TempPass123",
            "full_name": "Test Student PWD",
            "role": "etudiant",
        },
    )
    assert r.status_code == 201, r.text
    stu_id = r.json()["id"]
    assert r.json()["must_change_password"] is True

    # 3. Student logs in -> receives must_change_password=True
    r = client.post("/api/auth/login", json={"email": "pwd.test.etu@iteam.tn", "password": "TempPass123"})
    assert r.status_code == 200
    assert r.json()["user"]["must_change_password"] is True
    stu_hdr = {"Authorization": f"Bearer {r.json()['access_token']}"}

    # 4. Change password validation & success
    assert (
        client.post(
            "/api/auth/change-password",
            headers=stu_hdr,
            json={"current_password": "WrongPass123", "new_password": "NewPass456"},
        ).status_code
        == 400
    )
    assert (
        client.post(
            "/api/auth/change-password",
            headers=stu_hdr,
            json={"current_password": "TempPass123", "new_password": "TempPass123"},
        ).status_code
        == 400
    )
    r = client.post(
        "/api/auth/change-password",
        headers=stu_hdr,
        json={"current_password": "TempPass123", "new_password": "NewPass456"},
    )
    assert r.status_code == 200, r.text
    assert r.json()["must_change_password"] is False

    # 5. Forgot password without SMTP_HOST -> 503
    orig_host = settings.SMTP_HOST
    orig_smtp = smtplib.SMTP
    try:
        settings.SMTP_HOST = ""
        assert (
            client.post("/api/auth/forgot-password", json={"email": "pwd.test.etu@iteam.tn"}).status_code
            == 503
        )

        # 6. Forgot password with SMTP configured (mocked transport) -> sends code + link
        settings.SMTP_HOST = "smtp.example.com"
        settings.SMTP_USER = "noreply@iteam.tn"
        settings.SMTP_PASSWORD = "app-password"
        settings.SMTP_USE_SSL = False
        smtplib.SMTP = FakeSMTP
        FakeSMTP.sent_messages.clear()

        r = client.post("/api/auth/forgot-password", json={"email": "pwd.test.etu@iteam.tn"})
        assert r.status_code == 200, r.text
        assert len(FakeSMTP.sent_messages) == 1
        body_text = FakeSMTP.sent_messages[0].get_body(preferencelist=("plain",)).get_content()

        code_match = re.search(r"Code de vérification\s*:\s*(\d{6})", body_text)
        token_match = re.search(r"reset-password\?token=([A-Za-z0-9_-]+)", body_text)
        assert code_match and token_match, body_text
        code = code_match.group(1)
        token = token_match.group(1)

        # 7. Reset password via code
        r = client.post(
            "/api/auth/reset-password",
            json={"email": "pwd.test.etu@iteam.tn", "code": code, "new_password": "ResetPass789"},
        )
        assert r.status_code == 200, r.text

        # Token/code cannot be reused
        assert (
            client.post(
                "/api/auth/reset-password",
                json={"token": token, "new_password": "AnotherPass000"},
            ).status_code
            == 400
        )

        # Login with new reset password succeeds
        assert (
            client.post(
                "/api/auth/login",
                json={"email": "pwd.test.etu@iteam.tn", "password": "ResetPass789"},
            ).status_code
            == 200
        )
    finally:
        settings.SMTP_HOST = orig_host
        smtplib.SMTP = orig_smtp
        client.delete(f"/api/users/{stu_id}", headers=admin_hdr)

print("All password reset & forced password change checks passed!")
