# app/services/project_service.py
from __future__ import annotations

from datetime import date, datetime, timezone
from typing import Any, Dict, Optional
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import func as sa_func
from sqlalchemy.orm import Session

from app import models, schemas
from app.services.audit_service import log_action
from app.models import ActivitySchedule, ProjectAttendance, ProjectMember


def _utcnow():
    return datetime.now(timezone.utc)


def _to_date(value: Any) -> date:
    if isinstance(value, date) and not isinstance(value, datetime):
        return value
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, str):
        return date.fromisoformat(value)
    raise ValueError(f"Cannot interpret value as date: {value!r}")


def get_project_role_by_key(db: Session, key: str) -> models.ProjectRole:
    role = db.query(models.ProjectRole).filter(models.ProjectRole.key == key).first()
    if not role:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Project role '{key}' is not configured.",
        )
    return role


def get_project_member(db: Session, project_id: UUID, user_id: UUID) -> models.ProjectMember:
    member = (
        db.query(models.ProjectMember)
        .filter(
            models.ProjectMember.project_id == project_id,
            models.ProjectMember.user_id == user_id,
        )
        .first()
    )
    if not member:
        raise HTTPException(status_code=403, detail="You are not a member of this project.")
    return member

def get_member_and_role(
    db: Session,
    project_id: UUID,
    user_id: UUID,
) -> tuple[models.ProjectMember, Optional[models.ProjectRole]]:
    row = (
        db.query(models.ProjectMember, models.ProjectRole)
        .outerjoin(models.ProjectRole, models.ProjectMember.project_role_id == models.ProjectRole.id)
        .filter(
            models.ProjectMember.project_id == project_id,
            models.ProjectMember.user_id == user_id,
        )
        .first()
    )
    if not row:
        raise HTTPException(status_code=403, detail="You are not a member of this project.")
    return row[0], row[1]

def update_project_progress_fields(db: Session, project_id: str, progress: dict):
    """
    Recalculates project progress based on ActivitySchedules and persists it on Project
    if the Project model has a progress field.

    Returns the progress percent (0-100).
    """
    project = db.query(models.Project).filter(models.Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")

    # Weighted schedule progress
    rows = (
        db.query(models.ActivitySchedule.status)
        .filter(models.ActivitySchedule.project_id == project_id)
        .all()
    )
    total = len(rows)
    if total == 0:
        progress = 0.0
    else:
        weight_map = {
            models.ActivityStatus.COMPLETED: 1.0,
            models.ActivityStatus.IN_PROGRESS: 0.5,
            models.ActivityStatus.BLOCKED: 0.5,
            models.ActivityStatus.SCHEDULED: 0.0,
            models.ActivityStatus.PLANNED: 0.0,
            models.ActivityStatus.CANCELLED: 0.0,
        }
        earned = sum(weight_map.get(r.status, 0.0) for r in rows)
        progress = round((earned / total) * 100.0, 2)

    # Persist only if you actually have a column for it
    if hasattr(project, "progress_percent"):
        project.progress_percent = progress
        db.add(project)

    return progress

def compute_project_progress_percent(db: Session,project_id: UUID) -> float:
    """
    Weighted schedule progress:
      COMPLETED = 1.0
      IN_PROGRESS/BLOCKED = 0.5
      PLANNED/SCHEDULED/CANCELLED = 0.0
    """
    rows = (
        db.query(models.ActivitySchedule.status)
        .filter(models.ActivitySchedule.project_id == project_id)
        .all()
    )
    total = len(rows)
    if total == 0:
        return 0.0

    weight_map = {
        models.ActivityStatus.COMPLETED: 1.0,
        models.ActivityStatus.IN_PROGRESS: 0.5,
        models.ActivityStatus.BLOCKED: 0.5,
        models.ActivityStatus.SCHEDULED: 0.0,
        models.ActivityStatus.PLANNED: 0.0,
        models.ActivityStatus.CANCELLED: 0.0,
    }

    earned = sum(weight_map.get(r.status, 0.0) for r in rows)
    return round((earned / total) * 100.0, 2)



def build_project_summary(
    db: Session,
    project: models.Project,
    key: str | None,
    name: str | None,
    current_user: models.User,
    membership_id: int | None = None,
) -> schemas.ProjectWithRoleSummary:
    today = date.today()

    total_schedules = (
        db.query(models.ActivitySchedule)
        .filter(models.ActivitySchedule.project_id == project.id)
        .count()
    )

    completed_schedules = (
        db.query(models.ActivitySchedule)
        .filter(
            models.ActivitySchedule.project_id == project.id,
            models.ActivitySchedule.status == models.ActivityStatus.COMPLETED,
        )
        .count()
    )

    completion_percentage = (float(completed_schedules) / float(total_schedules) * 100.0) if total_schedules > 0 else 0.0

    todays_rows = (
        db.query(models.ActivitySchedule, models.Activity, models.ProjectMember, models.User)
        .join(models.Activity, models.ActivitySchedule.activity_id == models.Activity.id)
        .outerjoin(models.ProjectMember, models.ActivitySchedule.project_member_id == models.ProjectMember.id)
        .outerjoin(models.User, models.ProjectMember.user_id == models.User.id)
        .filter(
            models.ActivitySchedule.project_id == project.id,
            models.ActivitySchedule.scheduled_start_date == today,
        )
        .order_by(models.ActivitySchedule.scheduled_start_date)
        .all()
    )

    todays_summaries: list[schemas.ProjectActivityTodaySummary] = []
    for sched, activity, pm, user in todays_rows:
        member_name: str | None = None
        member_on_site = False

        if pm is not None and user is not None:
            member_name = user.full_name or user.email or None
            open_checkin_exists = (
                db.query(models.MemberCheckIn)
                .filter(
                    models.MemberCheckIn.project_id == project.id,
                    models.MemberCheckIn.project_member_id == pm.id,
                    models.MemberCheckIn.check_out_time.is_(None),
                    sa_func.date(models.MemberCheckIn.check_in_time) == today,
                )
                .count()
                > 0
            )
            member_on_site = open_checkin_exists

        todays_summaries.append(
            schemas.ProjectActivityTodaySummary(
                id=sched.id,
                title=activity.name,
                member_name=member_name,
                member_on_site=member_on_site,
            )
        )

    # unread messages
    sub_read = (
        db.query(models.MessageRead.message_id)
        .filter(models.MessageRead.user_id == current_user.id)
        .subquery()
    )

    unread_exists = (
        db.query(models.Message)
        .filter(
            models.Message.project_id == project.id,
            models.Message.sender_id != current_user.id,
            ~models.Message.id.in_(sub_read),
        )
        .count()
        > 0
    )

    status_key: str | None = None
    if getattr(project, "status_ref", None) is not None and getattr(project.status_ref, "key", None):
        status_key = project.status_ref.key
    elif project.status:
        status_key = project.status

    address_line1 = getattr(project, "address_line1", None) or getattr(project, "address1", None)
    address_line2 = getattr(project, "address_line2", None) or getattr(project, "address2", None)

    return schemas.ProjectWithRoleSummary(
        membership_id=membership_id,
        project_id=project.id,
        project_name=project.name,
        description=project.description,
        status=status_key,
        key=key,
        name=name,
        address_line1=address_line1,
        address_line2=address_line2,
        city=project.city,
        state=project.state,
        postal_code=project.postal_code,
        latitude=project.latitude,
        longitude=project.longitude,
        completion_percentage=completion_percentage,
        has_unread_messages=unread_exists,
        todays_activities=todays_summaries,
        project_type=getattr(project, "project_type", None),
        start_date=getattr(project, "start_date", None),
        end_date=getattr(project, "end_date", None),
        actual_start_date=getattr(project, "actual_start_date", None),
        actual_end_date=getattr(project, "actual_end_date", None),
        is_owner=(project.created_by_id == current_user.id),
    )

def check_in_activity(db: Session, project_id: str, activity_schedule_id: str, user_id: str) -> ProjectAttendance:
    # 1) Confirm schedule exists and belongs to project
    schedule = db.query(ActivitySchedule).filter(
        ActivitySchedule.id == activity_schedule_id,
        ActivitySchedule.project_id == project_id
    ).first()
    if not schedule:
        raise HTTPException(status_code=404, detail="Scheduled activity not found.")
    
    # ✅ BLOCK IF PENDING COMPLETION
    if schedule.status == models.ActivityStatus.PENDING_COMPLETION:
        raise HTTPException(
            status_code=400,
            detail="Cannot check in - completion submitted and awaiting review"
        )

    # 2) Find member_id for this user in this project
    member = db.query(ProjectMember).filter(
        ProjectMember.project_id == project_id,
        ProjectMember.user_id == user_id
    ).first()
    if not member:
        raise HTTPException(status_code=403, detail="You are not a member of this project.")

    # 3) Prevent double check-in (open attendance already exists)
    open_row = db.query(ProjectAttendance).filter(
        ProjectAttendance.project_id == project_id,
        ProjectAttendance.activity_schedule_id == activity_schedule_id,
        ProjectAttendance.member_id == member.id,
        ProjectAttendance.checked_out_at.is_(None),
    ).first()
    if open_row:
        return open_row  # idempotent check-in (nice UX)

    # 4) Create attendance row
    row = ProjectAttendance(
        project_id=project_id,
        activity_schedule_id=activity_schedule_id,
        member_id=member.id,
        checked_in_at=_utcnow(),
        checked_out_at=None,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return row

def check_out_activity(db: Session, project_id: str, activity_schedule_id: str, user_id: str) -> ProjectAttendance:
    # Find member
    member = db.query(ProjectMember).filter(
        ProjectMember.project_id == project_id,
        ProjectMember.user_id == user_id
    ).first()
    if not member:
        raise HTTPException(status_code=403, detail="You are not a member of this project.")

    # ✅ CHECK SCHEDULE STATUS
    schedule = db.query(ActivitySchedule).filter(
        ActivitySchedule.id == activity_schedule_id,
        ActivitySchedule.project_id == project_id
    ).first()
    
    if schedule and schedule.status == models.ActivityStatus.PENDING_COMPLETION:
        raise HTTPException(
            status_code=400,
            detail="Cannot check out - completion submitted and awaiting review"
        )

    # Find open attendance row
    row = db.query(ProjectAttendance).filter(
        ProjectAttendance.project_id == project_id,
        ProjectAttendance.activity_schedule_id == activity_schedule_id,
        ProjectAttendance.member_id == member.id,
        ProjectAttendance.checked_out_at.is_(None),
    ).order_by(ProjectAttendance.checked_in_at.desc()).first()

    if not row:
        raise HTTPException(status_code=400, detail="No active check-in found for this activity.")

    row.checked_out_at = _utcnow()
    db.commit()
    db.refresh(row)
    return row

def delete_project(
    db: Session, 
    project_id: UUID, 
    user_id: UUID
) -> None:
    """
    Delete a project. Only the project owner can delete.
    
    Args:
        db: Database session
        project_id: UUID of the project to delete
        user_id: UUID of the user attempting deletion
        
    Raises:
        HTTPException: If project not found, user not authorized, or user not owner
    """
    # Get the project
    project = db.query(models.Project).filter(models.Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    
    # Verify the user is a member and get their role
    member, role = get_member_and_role(db, project_id, user_id)
    
    # Only PROJECT_OWNER can delete
    if not role or role.key != "PROJECT_OWNER":
        raise HTTPException(
            status_code=403, 
            detail="Only the project owner can delete this project"
        )
    
    # Log the deletion
    log_action(
        db=db,
        user_id=user_id,
        action="delete",
        entity_type="project",
        entity_id=project_id,
        project_id=project_id,
        metadata={"project_name": project.name},
    )
    
    # Delete the project
    db.delete(project)
    db.commit()