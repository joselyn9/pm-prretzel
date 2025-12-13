# app/dashboard_routes.py

from datetime import date
import uuid

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.models import (
    ActivitySchedule,
    Activity,
    Project,
    ProjectMember,
    User,
)
from app.deps import get_db, get_current_user


router = APIRouter(tags=["dashboard"])


class TodayActivityOut(BaseModel):
    id: uuid.UUID
    project_id: uuid.UUID
    project_name: str
    activity_id: uuid.UUID
    activity_name: str
    scheduled_date: date
    start_time: str | None
    end_time: str | None
    status: str

    class Config:
        orm_mode = True


@router.get("/activities/today", response_model=list[TodayActivityOut])
def get_todays_activities(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    today = date.today()

    q = (
        db.query(ActivitySchedule, Activity, Project)
        .join(Activity, Activity.id == ActivitySchedule.activity_id)
        .join(Project, Project.id == ActivitySchedule.project_id)
        .join(
            ProjectMember,
            ProjectMember.project_id == Project.id,
        )
        .filter(
            ProjectMember.user_id == current_user.id,
            ActivitySchedule.scheduled_date == today,
        )
        .order_by(Project.name, ActivitySchedule.start_time, Activity.name)
    )

    rows = q.all()

    out: list[TodayActivityOut] = []
    for sched, act, proj in rows:
        out.append(
            TodayActivityOut(
                id=sched.id,
                project_id=proj.id,
                project_name=proj.name,
                activity_id=act.id,
                activity_name=act.name,
                scheduled_date=sched.scheduled_date,
                start_time=sched.start_time,
                end_time=sched.end_time,
                status=sched.status,
            )
        )
    return out
