# Smart University Timetable — iTeam University (PFE 2026–2027)

Plateforme web de gestion, génération automatique (Google OR-Tools) et consultation d'emplois du temps universitaires.

**Réalisé par :** Abdrahmen Bouzaine & Menel Abidi

---

## Stack technique

- **Backend :** Python 3.13, FastAPI, SQLAlchemy 2, PostgreSQL 18, Google OR-Tools, `openpyxl`, `fpdf2`, WebSockets natifs, JWT (`python-jose` + `bcrypt`).
- **Frontend :** React 18, TypeScript, Vite, Tailwind CSS v4, React Router v6, Axios.

---

## Lancement rapide (Développement local)

1. **Configurer l'environnement backend :**
   ```powershell
   cd backend
   copy .env.example .env
   # Adapter DATABASE_URL (port, mot de passe) et SECRET_KEY dans .env
   pip install -r requirements.txt
   C:\Python313\python.exe -m uvicorn main:app --reload
   ```
   API & Swagger : `http://127.0.0.1:8000/docs`

2. **Lancer le frontend :**
   ```powershell
   cd frontend
   npm install
   npm run dev
   ```
   Application : `http://localhost:5173`

3. **Compte administrateur par défaut :**
   - Email : `admin@iteam.tn`
   - Mot de passe : valeur de `ADMIN_PASSWORD` (`admin123` par défaut — à changer en production).

---

## Déploiement Docker (Production)

```powershell
# Définir SECRET_KEY et POSTGRES_PASSWORD dans votre environnement ou un .env racine
docker compose up -d --build
```
- Frontend Nginx : `http://localhost` (proxy `/api` et `/api/ws` vers le backend)
- Backend FastAPI : `http://localhost:8000`

---

## Sauvegarde PostgreSQL

```powershell
.\backup_db.ps1
```
Génère un dump SQL horodaté dans `.\backups\timetable_YYYYMMDD_HHmmss.sql`.

---

## Tests automatisés

```powershell
cd backend
C:\Python313\python.exe test_api.py
```
Couvre de bout en bout les Sprints 1 à 9 (Auth/RBAC, Structure académique, Ressources, Besoins, Planification manuelle & conflits, Brouillons, OR-Tools, Publication, Portail Étudiant, Notifications REST + WebSocket, Exports Excel/PDF, Audit).
