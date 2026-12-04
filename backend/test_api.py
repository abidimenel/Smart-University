"""Minimal end-to-end check for Sprint 1 auth & RBAC using FastAPI TestClient."""

from fastapi.testclient import TestClient
from main import app

with TestClient(app) as client:
    # 1. Login with seeded admin
    r = client.post("/api/auth/login", json={"email": "admin@iteam.tn", "password": "admin123"})
    assert r.status_code == 200, r.text
    tokens = r.json()
    admin_hdr = {"Authorization": f"Bearer {tokens['access_token']}"}

    # 2. Wrong password -> 401
    r = client.post("/api/auth/login", json={"email": "admin@iteam.tn", "password": "wrongpwd"})
    assert r.status_code == 401

    # 3. /me returns current admin
    r = client.get("/api/auth/me", headers=admin_hdr)
    assert r.status_code == 200 and r.json()["role"] == "admin"

    # 4. Refresh token returns new access token
    r = client.post("/api/auth/refresh", json={"refresh_token": tokens["refresh_token"]})
    assert r.status_code == 200 and "access_token" in r.json()

    # 5. Admin creates a student user (clean up if already exists)
    existing = [u for u in client.get("/api/users", headers=admin_hdr).json() if u["email"] == "test.etu@iteam.tn"]
    for u in existing:
        client.delete(f"/api/users/{u['id']}", headers=admin_hdr)

    r = client.post(
        "/api/users",
        headers=admin_hdr,
        json={"email": "test.etu@iteam.tn", "password": "secret123", "full_name": "Test Etudiant", "role": "etudiant"},
    )
    assert r.status_code == 201, r.text
    stu_id = r.json()["id"]

    # 6. Student logs in and is blocked from /api/users & /api/academic POST (403 RBAC)
    r = client.post("/api/auth/login", json={"email": "test.etu@iteam.tn", "password": "secret123"})
    assert r.status_code == 200
    stu_hdr = {"Authorization": f"Bearer {r.json()['access_token']}"}
    assert client.get("/api/users", headers=stu_hdr).status_code == 403
    assert client.post("/api/academic/departements", headers=stu_hdr, json={"nom": "Info", "code": "INFO"}).status_code == 403

    # 7. Admin deactivates student -> login rejected (403)
    assert client.patch(f"/api/users/{stu_id}/deactivate", headers=admin_hdr).status_code == 200
    assert client.post("/api/auth/login", json={"email": "test.etu@iteam.tn", "password": "secret123"}).status_code == 403

    # 8. Sprint 2: Academic structure CRUD
    d = client.post("/api/academic/departements", headers=admin_hdr, json={"nom": "Informatique", "code": "TEST_INFO"}).json()
    f = client.post("/api/academic/filieres", headers=admin_hdr, json={"nom": "GL", "code": "TEST_GL", "departement_id": d["id"]}).json()
    n = client.post("/api/academic/niveaux", headers=admin_hdr, json={"nom": "L1", "filiere_id": f["id"]}).json()
    g = client.post("/api/academic/groupes", headers=admin_hdr, json={"nom": "L1-A", "effectif": 30, "niveau_id": n["id"]}).json()
    m = client.post("/api/academic/matieres", headers=admin_hdr, json={"nom": "Python", "code": "TEST_PY", "volume_horaire": 21, "niveau_id": n["id"], "groupe_ids": [g["id"]]}).json()
    assert m["groupe_ids"] == [g["id"]]
    p = client.post("/api/academic/periodes", headers=admin_hdr, json={"nom": "2026-2027", "date_debut": "2026-09-01", "date_fin": "2027-06-30"}).json()
    c = client.post("/api/academic/creneaux", headers=admin_hdr, json={"libelle": "S1", "heure_debut": "08:00", "heure_fin": "09:30", "periode_id": p["id"]}).json()
    assert c["heure_debut"] == "08:00"

    # 9. Sprint 3: Resources (Teacher, Building, Room, Maintenance, Availability)
    ens = client.post("/api/resources/enseignants", headers=admin_hdr, json={"nom": "Gharbi", "prenom": "Afef", "grade": "Professeur", "matiere_ids": [m["id"]]}).json()
    assert ens["matiere_ids"] == [m["id"]]
    bat = client.post("/api/resources/batiments", headers=admin_hdr, json={"code": "TEST_B1", "nom": "Bloc A"}).json()
    sal = client.post("/api/resources/salles", headers=admin_hdr, json={"nom": "Labo 1", "capacite": 25, "type": "TP", "etage": "1", "batiment_id": bat["id"]}).json()
    ind = client.post("/api/resources/indisponibilites", headers=admin_hdr, json={"salle_id": sal["id"], "date_debut": "2026-10-01", "date_fin": "2026-10-03", "motif": "Travaux"}).json()
    dis = client.post("/api/resources/disponibilites", headers=admin_hdr, json={"enseignant_id": ens["id"], "jour": "Lundi", "heure_debut": "08:00", "heure_fin": "12:00", "type": "preference"}).json()
    assert ind["motif"] == "Travaux" and dis["type"] == "preference"

    # 10. Sprint 4: Needs, Constraints & Calendar
    bes = client.post("/api/planning/besoins", headers=admin_hdr, json={
        "matiere_id": m["id"], "enseignant_id": ens["id"], "groupe_id": g["id"], "periode_id": p["id"],
        "type_seance": "TP", "duree_minutes": 90, "seances_par_semaine": 2, "type_salle_requis": "TP",
    }).json()
    con = client.post("/api/planning/contraintes", headers=admin_hdr, json={
        "nom": "Pas de cours samedi après-midi", "type": "dure", "categorie": "horaire", "periode_id": p["id"],
    }).json()
    assert bes["seances_par_semaine"] == 2 and con["type"] == "dure"
    assert client.get("/api/planning/calendar", headers=admin_hdr).status_code == 200

    # 11. Sprint 5: Manual scheduling + overlap (409) + room capacity/type (400)
    assert client.post("/api/planning/seances", headers=admin_hdr, json={
        "matiere_id": m["id"], "enseignant_id": ens["id"], "groupe_id": g["id"], "salle_id": sal["id"],
        "jour": "Lundi", "heure_debut": "08:00", "heure_fin": "09:30",
    }).status_code == 400  # group effectif 30 > salle capacite 25

    sal_big = client.post("/api/resources/salles", headers=admin_hdr, json={
        "nom": "Amphi A", "capacite": 100, "type": "cours", "etage": "RDC", "batiment_id": bat["id"],
    }).json()
    assert client.post("/api/planning/seances", headers=admin_hdr, json={
        "matiere_id": m["id"], "enseignant_id": ens["id"], "groupe_id": g["id"], "salle_id": sal_big["id"],
        "jour": "Lundi", "heure_debut": "08:00", "heure_fin": "09:30", "type_seance": "TP",
    }).status_code == 400  # type mismatch: salle is 'cours', requested 'TP'

    sc = client.post("/api/planning/seances", headers=admin_hdr, json={
        "matiere_id": m["id"], "enseignant_id": ens["id"], "groupe_id": g["id"], "salle_id": sal_big["id"],
        "jour": "Lundi", "heure_debut": "08:00", "heure_fin": "09:30", "type_seance": "cours",
    }).json()
    conflict_r = client.post("/api/planning/seances", headers=admin_hdr, json={
        "matiere_id": m["id"], "enseignant_id": ens["id"], "groupe_id": g["id"], "salle_id": sal_big["id"],
        "jour": "Lundi", "heure_debut": "08:30", "heure_fin": "10:00",
    })
    assert conflict_r.status_code == 409 and len(conflict_r.json()["detail"]["suggestions"]) > 0  # US-18

    moved = client.put(f"/api/planning/seances/{sc['id']}", headers=admin_hdr, json={
        "matiere_id": m["id"], "enseignant_id": ens["id"], "groupe_id": g["id"], "salle_id": sal_big["id"],
        "jour": "Mardi", "heure_debut": "10:00", "heure_fin": "11:30",
    })
    assert moved.status_code == 200 and moved.json()["jour"] == "Mardi"
    assert client.delete(f"/api/planning/seances/{sc['id']}", headers=admin_hdr).status_code == 204

    # 12. Sprint 6: Drafts (US-19) & Solver preview (US-20)
    dr = client.post("/api/planning/seances", headers=admin_hdr, json={
        "matiere_id": m["id"], "enseignant_id": ens["id"], "groupe_id": g["id"], "salle_id": sal_big["id"],
        "jour": "Mercredi", "heure_debut": "08:00", "heure_fin": "09:30", "statut": "brouillon",
    }).json()
    assert dr["statut"] == "brouillon"
    assert client.delete("/api/planning/seances/drafts", headers=admin_hdr).json()["cancelled"] >= 1
    preview = client.get("/api/planning/solver-preview", headers=admin_hdr, params={"periode_id": p["id"]})
    assert preview.status_code == 200 and len(preview.json()["needs"]) >= 1

    # Cleanup
    client.delete(f"/api/planning/contraintes/{con['id']}", headers=admin_hdr)
    client.delete(f"/api/planning/besoins/{bes['id']}", headers=admin_hdr)
    client.delete(f"/api/resources/batiments/{bat['id']}", headers=admin_hdr)
    client.delete(f"/api/resources/enseignants/{ens['id']}", headers=admin_hdr)
    client.delete(f"/api/academic/periodes/{p['id']}", headers=admin_hdr)
    client.delete(f"/api/academic/matieres/{m['id']}", headers=admin_hdr)
    client.delete(f"/api/academic/departements/{d['id']}", headers=admin_hdr)
    assert client.delete(f"/api/users/{stu_id}", headers=admin_hdr).status_code == 204

print("All Sprint 1-6 backend checks passed!")
