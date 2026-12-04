from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session

from auth import hash_password
from database import Base, engine
from models import User
from routes_auth import router as auth_router
from routes_users import router as users_router
from routes_academic import router as academic_router
from routes_resources import router as resources_router
from routes_planning import router as planning_router


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Create tables + seed admin on startup
    Base.metadata.create_all(bind=engine)
    with Session(engine) as db:
        if not db.query(User).filter(User.email == "admin@iteam.tn").first():
            db.add(
                User(
                    email="admin@iteam.tn",
                    hashed_pwd=hash_password("admin123"),
                    full_name="Admin iTeam",
                    role="admin",
                )
            )
            db.commit()
    yield


app = FastAPI(title="Smart University Timetable", version="1.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router)
app.include_router(users_router)
app.include_router(academic_router)
app.include_router(resources_router)
app.include_router(planning_router)
