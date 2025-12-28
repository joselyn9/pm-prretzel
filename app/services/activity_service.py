# app/services/activity_service.py
from __future__ import annotations

from datetime import date, datetime, timezone
import sched
from typing import Optional
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy.orm import Session
from app.models import ActivitySchedule, ProjectAttendance, ProjectMember

from app import models


# ---------------------------------------------------------
# Schedule Status Rules (Your Labels)
# ---------------------------------------------------------
# Scheduled: schedule exists but no member assigned
# Planned: schedule exists AND member assigned AND not started yet
# In progress: actual_start_date is set
#
# Note: We store this in ActivitySchedule.status so frontend can display directly.
# ---------------------------------------------------------

def apply_schedule_status_rules(schedule: models.ActivitySchedule) -> None:
    """
    Enforce canonical status rules for an ActivitySchedule.
    This is the single source of truth for your labels.
    """

    # If no one is assigned yet -> SCHEDULED
    if schedule.project_member_id is None:
        schedule.status = models.ActivityStatus.SCHEDULED
        return

    # Assigned but hasn't started -> PLANNED
    if schedule.actual_start_date is None:
        schedule.status = models.ActivityStatus.PLANNED
        return

    # Started -> IN_PROGRESS
    schedule.status = models.ActivityStatus.IN_PROGRESS


def set_schedule_actual_start_date(
    *,
    db: Session,
    project_id: UUID,
    schedule_id: UUID,
    member_user_id: UUID,
    actual_start_date: date,
) -> tuple[models.ActivitySchedule, bool]:
    """
    Sets actual_start_date on a schedule and updates status via rules.
    Returns: (schedule, status_changed)
    """

    schedule = (
        db.query(models.ActivitySchedule)
        .filter(
            models.ActivitySchedule.id == schedule_id,
            models.ActivitySchedule.project_id == project_id,
        )
        .first()
    )
    if not schedule:
        raise HTTPException(status_code=404, detail="Activity schedule not found")

    # Basic validation
    if schedule.actual_end_date is not None and actual_start_date > schedule.actual_end_date:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="actual_start_date cannot be after actual_end_date",
        )

    schedule.actual_start_date = actual_start_date

    before = schedule.status
    apply_schedule_status_rules(schedule)
    after = schedule.status

    return schedule, (before != after)


def _utc_now():
    return datetime.now(timezone.utc)


def check_in_activity(
    db: Session,
    project_id: str,
    activity_schedule_id: str,
    member_id: int,
    notes: Optional[str] = None,
) -> ProjectAttendance:
    # ... existing member verification ...
    
    # validate schedule belongs to project
    sched = (
        db.query(ActivitySchedule)
        .filter(ActivitySchedule.id == activity_schedule_id, ActivitySchedule.project_id == project_id)
        .first()
    )
    if not sched:
        raise HTTPException(status_code=404, detail="Activity schedule not found for this project.")

    # ✅ CHECK 1: Block if status is PENDING_COMPLETION
    if sched.status == models.ActivityStatus.PENDING_COMPLETION:
        raise HTTPException(
            status_code=400,
            detail="Cannot check in - completion submitted and awaiting review"
        )
    
    # ✅ CHECK 2: Block if there's a pending completion (belt & suspenders)
    pending_completion = (
        db.query(models.ActivityCompletion)
        .filter(
            models.ActivityCompletion.activity_schedule_id == activity_schedule_id,
            models.ActivityCompletion.status == "pending"
        )
        .first()
    )
    if pending_completion:
        raise HTTPException(
            status_code=400,
            detail="Cannot check in - completion submitted and awaiting review"
        )
        
    # already checked in (open session)?
    open_row = (
        db.query(ProjectAttendance)
        .filter(
            ProjectAttendance.project_id == project_id,
            ProjectAttendance.activity_schedule_id == activity_schedule_id,
            ProjectAttendance.member_id == member_id,
            ProjectAttendance.checked_out_at.is_(None),
        )
        .order_by(ProjectAttendance.checked_in_at.desc())
        .first()
    )
    if open_row:
        return open_row

    row = ProjectAttendance(
        project_id=project_id,
        activity_schedule_id=activity_schedule_id,
        member_id=member_id,
        checked_in_at=_utc_now(),
        notes=notes,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return row


def check_out_activity(
    db: Session,
    project_id: str,
    activity_schedule_id: str,
    member_id: int,
    notes: Optional[str] = None,
) -> ProjectAttendance:
    # find open check-in
    open_row = (
        db.query(ProjectAttendance)
        .filter(
            ProjectAttendance.project_id == project_id,
            ProjectAttendance.activity_schedule_id == activity_schedule_id,
            ProjectAttendance.member_id == member_id,
            ProjectAttendance.checked_out_at.is_(None),
        )
        .order_by(ProjectAttendance.checked_in_at.desc())
        .first()
    )
    sched = (
        db.query(ActivitySchedule)
        .filter(ActivitySchedule.id == activity_schedule_id, ActivitySchedule.project_id == project_id)
        .first()
    )

    if not open_row:
        raise HTTPException(status_code=400, detail="No active check-in found to check out.")
    if sched.status == models.ActivityStatus.PENDING_COMPLETION:
        raise HTTPException(
            status_code=400,
            detail="Cannot check in - completion submitted and awaiting review"
        )
    
    # ✅ CHECK 2: Block if there's a pending completion (belt & suspenders)
    pending_completion = (
        db.query(models.ActivityCompletion)
        .filter(
            models.ActivityCompletion.activity_schedule_id == activity_schedule_id,
            models.ActivityCompletion.status == "pending"
        )
        .first()
    )
    if pending_completion:
        raise HTTPException(
            status_code=400,
            detail="Cannot check in - completion submitted and awaiting review"
        )

    open_row.checked_out_at = _utc_now()

    # only overwrite note if provided
    if notes:
        open_row.notes = notes

    db.commit()
    db.refresh(open_row)
    return open_row


def is_member_checked_in(
    db: Session,
    project_id: str,
    activity_schedule_id: str,
    member_id: int,
) -> bool:
    open_row = (
        db.query(ProjectAttendance)
        .filter(
            ProjectAttendance.project_id == project_id,
            ProjectAttendance.activity_schedule_id == activity_schedule_id,
            ProjectAttendance.member_id == member_id,
            ProjectAttendance.checked_out_at.is_(None),
        )
        .first()
    )
    return open_row is not None