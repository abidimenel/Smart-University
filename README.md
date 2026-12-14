# Smart University Timetable — Cloud-Native Platform

Plateforme web de gestion et d'optimisation d'emplois du temps universitaires (Google OR-Tools), avec espaces de cours, messagerie temps réel (WebSockets), visioconférence + tableau blanc collaboratif et stockage objet S3.

---

## Architecture Cloud (DigitalOcean + GitHub Student Pack)

```mermaid
flowchart LR
    User["Navigateur (HTTPS / WSS)"] -->|DNS .me| Caddy["Caddy Reverse Proxy (Let's Encrypt TLS)"]
    Caddy -->|/| FE["Frontend React + Nginx (ghcr.io)"]
    Caddy -->|/api/* & /api/ws| BE["Backend FastAPI + OR-Tools (ghcr.io)"]
    BE -->|SQLAlchemy| PG[("Managed PostgreSQL")]
    BE -->|boto3| S3[("DigitalOcean Spaces (S3)")]
    GH["GitHub Actions CI/CD"] -->|Build & Push| GHCR["ghcr.io"]
    GH -->|SSH Deploy| Caddy
```

## Stack technique

- **Backend :** Python 3.13, FastAPI, SQLAlchemy 2, PostgreSQL, Google OR-Tools (CP-SAT), `openpyxl`, `fpdf2`, `boto3` (S3), WebSockets natifs, JWT (`bcrypt`).
- **Frontend :** React 18, TypeScript, Vite, Tailwind CSS v4, Lucide Icons, Jitsi Meet iframe + Canvas Whiteboard.
- **Cloud & DevOps :** Docker, Docker Compose, Caddy (Auto-HTTPS), GitHub Actions + GHCR, Terraform (DigitalOcean).

---

## Lancement local (Développement)

```powershell
# Backend
cd backend
copy .env.example .env
pip install -r requirements.txt
C:\Python313\python.exe -m uvicorn main:app --reload

# Frontend (2e terminal)
cd frontend
npm install
npm run dev
```
*(Sans variables `S3_*`, les supports de cours sont stockés localement dans `backend/uploads/`.)*

---

## Déploiement Cloud (Terraform + GitHub Actions)

1. **Provisionner l'infra DigitalOcean (`terraform/`) :**
   ```bash
   cd terraform
   terraform init
   terraform apply -var="do_token=..." -var="ssh_key_fingerprint=..."
   ```
2. **Configurer le serveur (`/opt/smart-timetable`) :**
   - Copier `docker-compose.prod.yml`, `Caddyfile` et créer `.env.prod` (`DATABASE_URL`, `SECRET_KEY`, `CORS_ORIGINS`, `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`).
   - Pointer ton domaine `.me` (Namecheap) vers `droplet_ip`.
3. **Secrets GitHub Actions (`Settings → Secrets`) :**
   - `DEPLOY_HOST` = IP du Droplet
   - `DEPLOY_SSH_KEY` = clé privée SSH
   - Chaque `git push` sur `main` teste, build, pousse sur `ghcr.io` et redéploie automatiquement.
