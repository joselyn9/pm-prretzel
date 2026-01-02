from typing import List
from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session
from uuid import UUID

from app.deps import get_db, get_current_user
from app.models import User, Project, MyEvent
from app.schemas import (
    MyEventCreate,
    MyEventRead,
    CalendarEventRead,
    MyEventUpdate,   # <- add this schema
)
from app.services.calendar_service import (
    list_my_events,
    create_my_event,
    update_my_event,
    delete_my_event,
)

router = APIRouter(tags=["calendar"])

@router.get("/events", response_model=List[CalendarEventRead])
def list_events(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    events = list_my_events(db, current_user)

    result: List[CalendarEventRead] = []
    for e in events:
        project_color = None  # TODO: replace with e.project.<your_color_field> if you have one

        result.append(
            CalendarEventRead(
                id=e.id,
                title=e.title,
                project_id=e.project_id,
                project_name=e.project.name if e.project else None,
                start=e.start_time,
                end=e.end_time,
                location=e.location,
                description=e.description,
                source="my",
                event_type=e.event_type,
                is_all_day=e.is_all_day,
                color=project_color or e.color,
            )
        )
    return result

@router.post("/events", response_model=MyEventRead, status_code=status.HTTP_201_CREATED)
def create_event(
    payload: MyEventCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    e = create_my_event(db, current_user, payload)

    return MyEventRead(
        id=e.id,
        title=e.title,
        start=e.start_time,
        end=e.end_time,
        project_id=e.project_id,
        project_name=e.project.name if e.project else None,
        location=e.location,
        description=e.description,
        event_type=e.event_type,      
        is_all_day=e.is_all_day,      
        color=e.color,              
    )

@router.patch("/events/{event_id}", response_model=MyEventRead)
def patch_event(
    event_id: UUID,
    payload: MyEventUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return update_my_event(db, current_user, event_id, payload)

@router.delete("/events/{event_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_event(
    event_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    delete_my_event(db, current_user, event_id)
    return None
