from datetime import datetime
from typing import List

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.deps import get_db, get_current_user
from app.models import MyEvent, Project, User
from app.schemas import MyEventCreate, MyEventRead, CalendarEventRead

router = APIRouter(tags=["calendar"],)


@router.get("/events", response_model=List[CalendarEventRead])
def list_events(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Return all calendar events for the current user,
    joined to the project for the project_name.
    """
    q = (
        db.query(MyEvent)
        .join(Project, MyEvent.project_id == Project.id)
        .filter(MyEvent.user_id == current_user.id)
        .order_by(MyEvent.start_time.asc())
    )

    events = q.all()

    # If your Pydantic models are configured with orm_mode=True,
    # you can just `return events`. This manual mapping is safe either way.
    result: List[CalendarEventRead] = []
    for e in events:
        result.append(
            CalendarEventRead(
                id=e.id,
                title=e.title,
                project_id=e.project_id,
                project_name=e.project.name if getattr(e, "project", None) else None,
                start=e.start_time,          # datetime
                end=e.end_time,
                end_date=e.end_date,
                is_all_day=e.is_all_day,
            )
        )
    return result


@router.post("/events", response_model=MyEventRead, status_code=status.HTTP_201_CREATED)
def create_event(
    payload: MyEventCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Create a new calendar event for the current user.
    """

    if payload.project_id:
        project = (
            db.query(Project)
            .filter(Project.id == payload.project_id)
            .first()
        )
        if not project:
            raise HTTPException(status_code=404, detail="Project not found")

    event = MyEvent(
        title=payload.title,
        description=payload.description,
        event_type=payload.event_type,
        start_time=payload.start,   # 🔑 map start → start_time
        end_time=payload.end,       # 🔑 map end → end_time
        is_all_day=payload.is_all_day,
        project_id=payload.project_id,
        user_id=current_user.id,
        created_at=datetime.utcnow(),
    )

    db.add(event)
    db.commit()
    db.refresh(event)
    return event
