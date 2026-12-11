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

    # 4. Refresh token returns new access token; refresh token rejected as Bearer (#1)
    r = client.post("/api/auth/refresh", json={"refresh_token": tokens["refresh_token"]})
    assert r.status_code == 200 and "access_token" in r.json()
    assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {tokens['refresh_token']}"}).status_code == 401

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

    # 13. Sprint 7: OR-Tools automatic generation (background job + hard constraints + scoped draft cleanup)
    client.delete(f"/api/planning/besoins/{bes['id']}", headers=admin_hdr)  # had TP with cap 25 < 30
    g_other = client.post("/api/academic/groupes", headers=admin_hdr, json={"nom": "L1-OTHER", "effectif": 20, "niveau_id": n["id"]}).json()
    other_draft = client.post("/api/planning/seances", headers=admin_hdr, json={
        "matiere_id": m["id"], "enseignant_id": ens["id"], "groupe_id": g_other["id"], "salle_id": sal_big["id"],
        "periode_id": p["id"], "jour": "Vendredi", "heure_debut": "14:00", "heure_fin": "15:30", "statut": "brouillon",
    }).json()
    bes_cours = client.post("/api/planning/besoins", headers=admin_hdr, json={
        "matiere_id": m["id"], "enseignant_id": ens["id"], "groupe_id": g["id"], "periode_id": p["id"],
        "type_seance": "cours", "duree_minutes": 90, "seances_par_semaine": 2, "type_salle_requis": "cours",
    }).json()
    gen = client.post("/api/planning/generate", headers=admin_hdr, json={
        "periode_id": p["id"], "scope": "groupe", "target_id": g["id"], "clear_drafts": True,
    })
    assert gen.status_code == 202
    job = client.get(f"/api/planning/generate/{gen.json()['job_id']}", headers=admin_hdr).json()
    assert job["status"] == "done" and job["created"] == 2, job
    # Other group's draft must still exist!
    assert len(client.get("/api/planning/calendar", headers=admin_hdr, params={"groupe_id": g_other["id"]}).json()) == 1
    client.delete(f"/api/planning/seances/{other_draft['id']}", headers=admin_hdr)
    client.delete(f"/api/academic/groupes/{g_other['id']}", headers=admin_hdr)
    cal = client.get("/api/planning/calendar", headers=admin_hdr, params={"periode_id": p["id"], "groupe_id": g["id"]}).json()
    assert len(cal) == 2 and all(s["statut"] == "brouillon" for s in cal)

    # 14. Sprint 8: Consultation filters (US-25), Publish (US-26), Student portal (US-27)
    assert client.post("/api/planning/seances/validate-drafts", headers=admin_hdr, params={"periode_id": p["id"]}).json()["validated"] == 2
    # Before publish: student sees 0 sessions
    client.patch(f"/api/users/{stu_id}/activate", headers=admin_hdr)
    client.put(f"/api/users/{stu_id}", headers=admin_hdr, json={"groupe_id": g["id"]})
    stu_hdr2 = {"Authorization": f"Bearer {client.post('/api/auth/login', json={'email': 'test.etu@iteam.tn', 'password': 'secret123'}).json()['access_token']}"}
    assert len(client.get("/api/planning/my-timetable", headers=stu_hdr2).json()["sessions"]) == 0
    # After publish: student sees 2 sessions + 3.0 hours, and dept/matiere filters work
    assert client.post("/api/planning/seances/publish", headers=admin_hdr, params={"periode_id": p["id"]}).json()["published"] == 2
    my_tt = client.get("/api/planning/my-timetable", headers=stu_hdr2).json()
    assert len(my_tt["sessions"]) == 2 and my_tt["total_hours"] == 3.0
    assert len(client.get("/api/planning/calendar", headers=admin_hdr, params={"departement_id": d["id"], "matiere_id": m["id"]}).json()) == 2
    dash = client.get("/api/planning/dashboard", headers=admin_hdr)
    assert dash.status_code == 200 and dash.json()["counts"]["publies"] >= 2
    assert client.get("/api/planning/dashboard", headers=stu_hdr2).status_code == 403

    # 15. Sprint 9: Notifications (REST + WebSocket), Exports (Excel + PDF), Audit Log
    notifs = client.get("/api/notifications", headers=stu_hdr2).json()
    assert len(notifs) >= 1 and notifs[0]["titre"] == "Emploi du temps publié"
    assert client.patch("/api/notifications/read-all", headers=stu_hdr2).status_code == 200
    stu_tok = client.post("/api/auth/login", json={"email": "test.etu@iteam.tn", "password": "secret123"}).json()["access_token"]
    with client.websocket_connect(f"/api/ws/notifications?token={stu_tok}") as ws:
        assert ws is not None

    xlsx = client.get("/api/planning/export/excel", headers=admin_hdr)
    pdf = client.get("/api/planning/export/pdf", headers=admin_hdr)
    assert xlsx.status_code == 200 and xlsx.content[:2] == b"PK"
    assert pdf.status_code == 200 and pdf.content[:4] == b"%PDF"

    audit_actions = {a["action"] for a in client.get("/api/audit", headers=admin_hdr).json()}
    assert {"PUBLISH_TIMETABLE", "GENERATE_TIMETABLE", "ACTIVATE_USER", "DEACTIVATE_USER"}.issubset(audit_actions)

    # 16. Batch 2 (#2 IDOR, #3/#4 multi-period, US-28 teacher portal, US-29 edit/delete notifs)
    # Two different periods can use same room/teacher/group at same slot
    p2 = client.post("/api/academic/periodes", headers=admin_hdr, json={"nom": "2027-2028", "date_debut": "2027-09-01", "date_fin": "2028-06-30"}).json()
    s_p2 = client.post("/api/planning/seances", headers=admin_hdr, json={
        "matiere_id": m["id"], "enseignant_id": ens["id"], "groupe_id": g["id"], "salle_id": sal_big["id"],
        "periode_id": p2["id"], "jour": my_tt["sessions"][0]["jour"],
        "heure_debut": my_tt["sessions"][0]["heure_debut"], "heure_fin": my_tt["sessions"][0]["heure_fin"],
    })
    assert s_p2.status_code == 201
    client.delete(f"/api/planning/seances/{s_p2.json()['id']}", headers=admin_hdr)
    client.delete(f"/api/academic/periodes/{p2['id']}", headers=admin_hdr)

    # Teacher account: IDOR check on /disponibilites + US-28 /my-timetable
    t_user = client.post("/api/users", headers=admin_hdr, json={
        "email": "test.prof@iteam.tn", "password": "secret123", "full_name": "Afef Gharbi", "role": "enseignant",
    }).json()
    ens_other = client.post("/api/resources/enseignants", headers=admin_hdr, json={"nom": "Other", "prenom": "Prof"}).json()
    client.put(f"/api/resources/enseignants/{ens['id']}", headers=admin_hdr, json={
        "nom": "Gharbi", "prenom": "Afef", "grade": "Professeur", "user_id": t_user["id"], "matiere_ids": [m["id"]],
    })
    t_hdr = {"Authorization": f"Bearer {client.post('/api/auth/login', json={'email': 'test.prof@iteam.tn', 'password': 'secret123'}).json()['access_token']}"}
    assert client.post("/api/resources/disponibilites", headers=t_hdr, json={
        "enseignant_id": ens_other["id"], "jour": "Mardi", "heure_debut": "08:00", "heure_fin": "10:00",
    }).status_code == 403
    own_dis = client.post("/api/resources/disponibilites", headers=t_hdr, json={
        "enseignant_id": ens["id"], "jour": "Mardi", "heure_debut": "08:00", "heure_fin": "10:00",
    })
    assert own_dis.status_code == 201
    client.delete(f"/api/resources/disponibilites/{own_dis.json()['id']}", headers=t_hdr)
    assert len(client.get("/api/planning/my-timetable", headers=t_hdr).json()["sessions"]) == 2

    # Course Supports: upload PDF for g, reject .exe, student in g downloads, other group gets 403
    assert client.post(
        "/api/supports", headers=t_hdr,
        data={"titre": "Bad", "groupe_ids": str(g["id"])},
        files={"file": ("virus.exe", b"MZ", "application/octet-stream")},
    ).status_code == 400
    sup = client.post(
        "/api/supports", headers=t_hdr,
        data={"titre": "Chapitre 1", "groupe_ids": str(g["id"]), "matiere_id": str(m["id"])},
        files={"file": ("cours.pdf", b"%PDF-1.4 demo", "application/pdf")},
    )
    assert sup.status_code == 201
    sup_id = sup.json()["id"]
    assert len(client.get("/api/supports", headers=stu_hdr2).json()) >= 1
    dl = client.get(f"/api/supports/{sup_id}/download", headers=stu_hdr2)
    assert dl.status_code == 200 and dl.content == b"%PDF-1.4 demo"
    # Student moved to another group -> 403
    g_other2 = client.post("/api/academic/groupes", headers=admin_hdr, json={"nom": "L1-NOACCESS", "effectif": 20, "niveau_id": n["id"]}).json()
    client.put(f"/api/users/{stu_id}", headers=admin_hdr, json={"groupe_id": g_other2["id"]})
    assert client.get(f"/api/supports/{sup_id}/download", headers=stu_hdr2).status_code == 403
    assert client.delete(f"/api/supports/{sup_id}", headers=t_hdr).status_code == 204
    client.delete(f"/api/academic/groupes/{g_other2['id']}", headers=admin_hdr)

    client.delete(f"/api/resources/enseignants/{ens_other['id']}", headers=admin_hdr)
    client.delete(f"/api/users/{t_user['id']}", headers=admin_hdr)

    # Update & delete published session -> student receives notifications
    s0 = my_tt["sessions"][0]
    used = {(s["jour"], s["heure_debut"]) for s in my_tt["sessions"]}
    free_jour, free_hd, free_hf = next(
        (j, hd, hf)
        for j in ["Samedi", "Vendredi", "Jeudi"]
        for hd, hf in [("15:45", "17:15"), ("14:00", "15:30")]
        if (j, hd) not in used
    )
    assert client.put(f"/api/planning/seances/{s0['id']}", headers=admin_hdr, json={
        "matiere_id": m["id"], "enseignant_id": ens["id"], "groupe_id": g["id"], "salle_id": sal_big["id"],
        "periode_id": p["id"], "jour": free_jour, "heure_debut": free_hd, "heure_fin": free_hf, "statut": "publie",
    }).status_code == 200
    for s in my_tt["sessions"]:
        client.delete(f"/api/planning/seances/{s['id']}", headers=admin_hdr)
    titles = [n["titre"] for n in client.get("/api/notifications", headers=stu_hdr2).json()]
    assert "Modification d'une séance" in titles and "Séance annulée" in titles

    client.delete(f"/api/planning/besoins/{bes_cours['id']}", headers=admin_hdr)

    # Cleanup
    client.delete(f"/api/planning/contraintes/{con['id']}", headers=admin_hdr)
    client.delete(f"/api/resources/batiments/{bat['id']}", headers=admin_hdr)
    client.delete(f"/api/resources/enseignants/{ens['id']}", headers=admin_hdr)
    client.delete(f"/api/academic/periodes/{p['id']}", headers=admin_hdr)
    client.delete(f"/api/academic/matieres/{m['id']}", headers=admin_hdr)
    client.delete(f"/api/academic/departements/{d['id']}", headers=admin_hdr)
    assert client.delete(f"/api/users/{stu_id}", headers=admin_hdr).status_code == 204

print("All Sprint 1-10 + Batch 1-2 backend checks passed!")
