from fastapi import Depends, HTTPException
from sqlalchemy import create_engine
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker
from config import settings

engine = create_engine(settings.DATABASE_URL)
SessionLocal = sessionmaker(bind=engine)


class Base(DeclarativeBase):
    pass


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def commit_or_409(db: Session, obj=None):
    try:
        db.commit()
        if obj is not None:
            db.refresh(obj)
        return obj
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Conflit d'intégrité (code/email déjà existant ou référence invalide)")


def get_or_404(db: Session, model, item_id: int):
    obj = db.get(model, item_id)
    if not obj:
        raise HTTPException(404, "Élément introuvable")
    return obj


def register_crud(
    router,
    prefix_name: str,
    path: str,
    model,
    in_schema,
    out_schema,
    read_dep,
    write_dep,
    filter_field: str | None = None,
):
    """Register standard GET/POST/PUT/DELETE endpoints on a FastAPI router."""

    @router.get(path, response_model=list[out_schema], name=f"{prefix_name}_list_{path}")
    def list_items(
        parent_id: int | None = None,
        db: Session = Depends(get_db),
        _=Depends(read_dep),
    ):
        q = db.query(model)
        if filter_field and parent_id is not None:
            q = q.filter(getattr(model, filter_field) == parent_id)
        return q.order_by(model.id).all()

    @router.post(path, response_model=out_schema, status_code=201, name=f"{prefix_name}_create_{path}")
    def create_item(body: in_schema, db: Session = Depends(get_db), _=Depends(write_dep)):
        obj = model(**body.model_dump())
        db.add(obj)
        return commit_or_409(db, obj)

    @router.put(f"{path}/{{item_id}}", response_model=out_schema, name=f"{prefix_name}_update_{path}")
    def update_item(
        item_id: int, body: in_schema, db: Session = Depends(get_db), _=Depends(write_dep)
    ):
        obj = get_or_404(db, model, item_id)
        for k, v in body.model_dump().items():
            setattr(obj, k, v)
        return commit_or_409(db, obj)

    @router.delete(f"{path}/{{item_id}}", status_code=204, name=f"{prefix_name}_delete_{path}")
    def delete_item(item_id: int, db: Session = Depends(get_db), _=Depends(write_dep)):
        obj = get_or_404(db, model, item_id)
        db.delete(obj)
        db.commit()
