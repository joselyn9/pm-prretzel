# app/routers/activity_schedules.py
from datetime import date, datetime, timezone
from uuid import UUID
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.models import ProjectMember, ActivitySchedule 
from app import models, schemas
from app.deps import get_db, get_current_user
from app.services.activity_schedule_service import set_actual_start_date, assign_member

router = APIRouter(tags=["activity-schedules"])


def log_action(
    db: Session,
    user_id: UUID,
    action: str,
    entity_type: str,
    entity_id: UUID | str,
    project_id: UUID | None = None,
    metadata: Dict[str, Any] | None = None,
) -> None:
    db.add(
        models.AuditLog(
            user_id=user_id,
            project_id=project_id,
            action=action,
            entity_type=entity_type,
            entity_id=str(entity_id),
            metadata_json=metadata or {},
        )
    )


def _require_project_membership(db: Session, project_id: UUID, user_id: UUID) -> None:
    exists = (
        db.query(models.ProjectMember.id)
        .filter(
            models.ProjectMember.project_id == project_id,
            models.ProjectMember.user_id == user_id,
        )
        .first()
    )
    if not exists:
        raise HTTPException(status_code=404, detail="Project not found or not accessible")



class ActualStartUpdate(schemas.BaseModel):
    actual_start_date: date


@router.get(
    "/projects/{project_id}/activity-schedules",
    response_model=List[schemas.ActivityScheduleRead],
)
def list_activity_schedules_for_project(
    project_id: UUID,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    membership = (
        db.query(models.ProjectMember)
        .filter(
            models.ProjectMember.project_id == project_id,
            models.ProjectMember.user_id == current_user.id,
        )
        .first()
    )
    if not membership:
        raise HTTPException(status_code=404, detail="Project not found or not accessible")

    rows = (
        db.query(models.ActivitySchedule, models.Activity)
        .join(models.Activity, models.ActivitySchedule.activity_id == models.Activity.id)
        .filter(models.ActivitySchedule.project_id == project_id)
        .order_by(models.ActivitySchedule.scheduled_start_date.asc(), models.Activity.name.asc())
        .all()
    )

    out: List[schemas.ActivityScheduleRead] = []
    for sched, activity in rows:
        out.append(
            schemas.ActivityScheduleRead(
                id=sched.id,
                project_id=sched.project_id,
                activity_id=sched.activity_id,
                activity_name=activity.name,
                description=activity.description,
                project_member_id=sched.project_member_id,
                scheduled_start_date=sched.scheduled_start_date,
                scheduled_end_date=sched.scheduled_end_date,
                actual_start_date=sched.actual_start_date,
                actual_end_date=sched.actual_end_date,
                status=sched.status.value if sched.status else None,
            )
        )
    return out

@router.post(
    "/projects/{project_id}/activity-schedules",
    response_model=schemas.ActivityScheduleRead,
    status_code=status.HTTP_201_CREATED,
)
def create_activity_schedule(
    project_id: UUID,
    payload: schemas.ActivityScheduleItemCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    _require_project_membership(db, project_id, current_user.id)

    project = db.query(models.Project).filter(models.Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")

    activity = db.query(models.Activity).filter(models.Activity.id == payload.activity_id).first()
    if not activity:
        raise HTTPException(status_code=400, detail="Invalid activity_id")

    assigned_pm_id = None
    if payload.project_member_id is not None:
        pm = (
            db.query(models.ProjectMember)
            .filter(
                models.ProjectMember.id == payload.project_member_id,
                models.ProjectMember.project_id == project_id,
            )
            .first()
        )
        if not pm:
            raise HTTPException(status_code=400, detail="Invalid project_member_id for this project")
        assigned_pm_id = pm.id

    sched = models.ActivitySchedule(
        project_id=project_id,
        activity_id=activity.id,
        project_member_id=assigned_pm_id,
        scheduled_start_date=payload.scheduled_start_date,
        scheduled_end_date=payload.scheduled_end_date,
        status=models.ActivityStatus.SCHEDULED,
    )

    db.add(sched)
    db.flush()

    log_action(
        db=db,
        user_id=current_user.id,
        action="ACTIVITY_SCHEDULE_CREATED",
        entity_type="ActivitySchedule",
        entity_id=sched.id,
        project_id=project_id,
        metadata={
            "activity_name": activity.name,
            "scheduled_start_date": str(sched.scheduled_start_date),
            "scheduled_end_date": str(sched.scheduled_end_date) if sched.scheduled_end_date else None,
        },
    )

    db.commit()
    db.refresh(sched)

    return schemas.ActivityScheduleRead(
        id=sched.id,
        project_id=sched.project_id,
        activity_id=sched.activity_id,
        activity_name=activity.name,
        description=activity.description,
        project_member_id=sched.project_member_id,
        scheduled_start_date=sched.scheduled_start_date,
        scheduled_end_date=sched.scheduled_end_date,
        actual_start_date=sched.actual_start_date,
        actual_end_date=sched.actual_end_date,
        status=sched.status.value if sched.status else None,
    )


@router.patch(
    "/projects/{project_id}/activity-schedules/{schedule_id}/actual-start",
    response_model=dict,
)
def api_set_actual_start_date(
    project_id: UUID,
    schedule_id: UUID,
    payload: ActualStartUpdate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    return set_actual_start_date(
        db,
        project_id=project_id,
        schedule_id=schedule_id,
        actor_user=current_user,
        actual_start_date=payload.actual_start_date,
    )


@router.post(
    "/projects/{project_id}/activity-schedules/{activity_schedule_id}/assignments",
    response_model=schemas.ActivityScheduleRead,
)
def api_assign_activity(
    project_id: UUID,
    activity_schedule_id: UUID,
    payload: schemas.ActivityAssignmentCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    sched = assign_member(
        db,
        project_id=project_id,
        schedule_id=activity_schedule_id,
        target_membership_id=payload.membership_id,
        actor_user=current_user,
    )

    # hydrate activity name/desc for response consistency
    activity = db.query(models.Activity).filter(models.Activity.id == sched.activity_id).first()
    return schemas.ActivityScheduleRead(
        id=sched.id,
        project_id=sched.project_id,
        activity_id=sched.activity_id,
        activity_name=activity.name if activity else None,
        description=activity.description if activity else None,
        project_member_id=sched.project_member_id,
        scheduled_start_date=sched.scheduled_start_date,
        scheduled_end_date=sched.scheduled_end_date,
        actual_start_date=sched.actual_start_date,
        actual_end_date=sched.actual_end_date,
        status=sched.status.value if sched.status else None,
    )

@router.post("/projects/{project_id}/activities/{schedule_id}/start")
def start_activity(
    project_id: str,
    schedule_id: str,
    db: Session = Depends(get_db),
    user=Depends(get_current_user),
):
    # 1) find membership for this user in this project
    membership = (
        db.query(ProjectMember)
        .filter(
            ProjectMember.project_id == project_id,
            ProjectMember.user_id == user.id,
        )
        .first()
    )
    if not membership:
        raise HTTPException(status_code=403, detail="Not a member of this project.")

    # 2) find schedule row
    sched = (
        db.query(ActivitySchedule)
        .filter(
            ActivitySchedule.id == schedule_id,
            ActivitySchedule.project_id == project_id,
        )
        .first()
    )
    if not sched:
        raise HTTPException(status_code=404, detail="Scheduled activity not found.")

    # 3) permissions: allow owners/co-owners OR the assigned member
    key = getattr(membership, "key", None)
    is_manager = key in ("PROJECT_OWNER", "PROJECT_CO_OWNER")
    is_assigned = getattr(sched, "project_member_id", None) == membership.id or getattr(sched, "project_member_id", None) == getattr(membership, "membership_id", None)

    if not (is_manager or is_assigned):
        raise HTTPException(status_code=403, detail="You are not allowed to start this activity.")

    # 4) already started?
    if getattr(sched, "actual_start_date", None):
        return sched  # idempotent

    # 5) start it
    sched.actual_start_date = datetime.now(timezone.utc)

    if hasattr(sched, "status"):
        sched.status = "IN_PROGRESS"

    db.add(sched)
    db.commit()
    db.refresh(sched)

    return sched

