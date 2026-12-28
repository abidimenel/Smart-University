import asyncio
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text
from sqlalchemy.orm import Session

from auth import hash_password
from config import settings
from database import Base, engine
from models import User
from routes_auth import router as auth_router
from routes_users import router as users_router
from routes_academic import router as academic_router
from routes_resources import router as resources_router
from routes_planning import router as planning_router
from routes_ops import router as ops_router, ws_manager
from routes_supports import router as supports_router
from routes_messages import router as messages_router


@asynccontextmanager
async def lifespan(app: FastAPI):
    ws_manager.set_loop(asyncio.get_running_loop())
    # Create tables + ensure new columns/indexes on existing DB + seed admin on startup
    Base.metadata.create_all(bind=engine)
    with Session(engine) as db:
        db.execute(text("ALTER TABLE users ADD COLUMN IF NOT EXISTS groupe_id INTEGER REFERENCES groupes(id) ON DELETE SET NULL"))
        db.execute(text("ALTER TABLE users ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN NOT NULL DEFAULT FALSE"))
        db.execute(text("ALTER TABLE messages ADD COLUMN IF NOT EXISTS is_read BOOLEAN NOT NULL DEFAULT FALSE"))
        db.execute(text("ALTER TABLE messages ADD COLUMN IF NOT EXISTS space_id INTEGER REFERENCES support_spaces(id) ON DELETE CASCADE"))
        db.execute(text("ALTER TABLE support_spaces ADD COLUMN IF NOT EXISTS enseignant_id INTEGER REFERENCES enseignants(id) ON DELETE SET NULL"))
        db.execute(text("ALTER TABLE support_spaces ADD COLUMN IF NOT EXISTS active_call_room VARCHAR(120)"))
        db.execute(text("ALTER TABLE supports_cours ADD COLUMN IF NOT EXISTS folder_id INTEGER REFERENCES support_folders(id) ON DELETE CASCADE"))
        db.execute(text("CREATE INDEX IF NOT EXISTS ix_seances_jour_debut ON seances (jour, heure_debut)"))
        db.execute(text("CREATE INDEX IF NOT EXISTS ix_seances_statut ON seances (statut)"))
        db.commit()
        if not db.query(User).filter(User.email == "admin@iteam.tn").first():
            db.add(
                User(
                    email="admin@iteam.tn",
                    hashed_pwd=hash_password(settings.ADMIN_PASSWORD),
                    full_name="Admin iTeam",
                    role="admin",
                )
            )
            db.commit()
    yield


app = FastAPI(title="Smart University Timetable", version="1.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in settings.CORS_ORIGINS.split(",") if o.strip()],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router)
app.include_router(users_router)
app.include_router(academic_router)
app.include_router(resources_router)
app.include_router(planning_router)
app.include_router(ops_router)
app.include_router(supports_router)
app.include_router(messages_router)
