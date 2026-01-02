from sqlalchemy.orm import Session
from fastapi import HTTPException
from app.models import MyEvent, Project, User

def list_my_events(db: Session, user: User):
    return (
        db.query(MyEvent)
        .filter(MyEvent.user_id == user.id)
        .order_by(MyEvent.start_time.asc())
        .all()
    )

def create_my_event(db: Session, user: User, payload):
    if getattr(payload, "project_id", None):
        exists = db.query(Project.id).filter(Project.id == payload.project_id).first()
        if not exists:
            raise HTTPException(status_code=404, detail="Project not found")

    ev = MyEvent(
        user_id=user.id,
        project_id=getattr(payload, "project_id", None),
        title=payload.title,
        description=getattr(payload, "description", None),
        location=getattr(payload, "location", None),
        start_time=payload.start,
        end_time=getattr(payload, "end", None),
        event_type=getattr(payload, "event_type", "GENERAL"),
        is_all_day=getattr(payload, "is_all_day", False),
        color=getattr(payload, "color", None),
    )

    db.add(ev)
    db.commit()
    db.refresh(ev)
    return ev

def get_my_event_or_404(db: Session, user: User, event_id):
    ev = (
        db.query(MyEvent)
        .filter(MyEvent.id == event_id, MyEvent.user_id == user.id)
        .first()
    )
    if not ev:
        raise HTTPException(status_code=404, detail="Event not found")
    return ev

def update_my_event(db: Session, user: User, event_id, payload):
    ev = get_my_event_or_404(db, user, event_id)

    # Only update provided fields (PATCH behavior)
    data = payload.model_dump(exclude_unset=True)

    # Your schema uses start_time/end_time with aliases "start"/"end"
    # model_dump will output field names by default: start_time/end_time
    for k, v in data.items():
        setattr(ev, k, v)

    db.commit()
    db.refresh(ev)
    return ev

def delete_my_event(db: Session, user: User, event_id):
    ev = get_my_event_or_404(db, user, event_id)
    db.delete(ev)
    db.commit()