# app/services/activity_schedule_service.py
from __future__ import annotations

from datetime import date
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app import models
from app.services.audit_service import log_action
from app.services.project_service import compute_project_progress_percent


def _normalize_status(schedule: models.ActivitySchedule) -> models.ActivityStatus:
    """
    Enforces your UI label rules:
      - SCHEDULED: schedule exists, no assigned member
      - PLANNED: assigned member, not started
      - IN_PROGRESS: actual_start_date set
      - COMPLETED: actual_end_date set (optional)
    """
    if schedule.actual_end_date is not None:
        return models.ActivityStatus.COMPLETED
    if schedule.actual_start_date is not None:
        return models.ActivityStatus.IN_PROGRESS
    if schedule.project_member_id is None:
        return models.ActivityStatus.SCHEDULED
    return models.ActivityStatus.PLANNED


def set_actual_start_date(
    db: Session,
    *,
    project_id: UUID,
    schedule_id: UUID,
    actor_user: models.User,
    actual_start_date: date,
) -> dict:
    schedule = (
        db.query(models.ActivitySchedule)
        .filter(
            models.ActivitySchedule.id == schedule_id,
            models.ActivitySchedule.project_id == project_id,
        )
        .first()
    )
    if not schedule:
        raise HTTPException(status_code=404, detail="Activity schedule not found.")

    # Permission: assigned member OR owner/co-owner
    actor_membership = (
        db.query(models.ProjectMember)
        .join(models.ProjectRole, models.ProjectMember.project_role_id == models.ProjectRole.id, isouter=True)
        .filter(
            models.ProjectMember.project_id == project_id,
            models.ProjectMember.user_id == actor_user.id,
        )
        .first()
    )
    if not actor_membership:
        raise HTTPException(status_code=403, detail="You are not a member of this project.")

    is_assigned_member = (schedule.project_member_id is not None and schedule.project_member_id == actor_membership.id)

    key = actor_membership.project_role.key if getattr(actor_membership, "project_role", None) else None
    is_manager = key in ("PROJECT_OWNER", "PROJECT_CO_OWNER")

    if not (is_assigned_member or is_manager):
        raise HTTPException(status_code=403, detail="Not allowed to start this activity.")

    schedule.actual_start_date = actual_start_date
    schedule.status = _normalize_status(schedule)

    # Persist progress to Project if that column exists (safe)
    project = db.query(models.Project).filter(models.Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found.")

    progress = compute_project_progress_percent(db, project_id)
    if hasattr(project, "progress_percent"):
        project.progress_percent = progress

    log_action(
        db=db,
        user_id=actor_user.id,
        action="ACTIVITY_ACTUAL_START_SET",
        entity_type="ActivitySchedule",
        entity_id=schedule.id,
        project_id=project_id,
        metadata={
            "actual_start_date": actual_start_date.isoformat(),
            "new_status": schedule.status.value,
            "progress_percent": progress,
        },
    )

    db.commit()
    db.refresh(schedule)
    if hasattr(project, "progress_percent"):
        db.refresh(project)

    return {
        "schedule_id": str(schedule.id),
        "schedule_status": schedule.status.value,
        "project_progress_percent": float(progress),
    }


def assign_member(
    db: Session,
    *,
    project_id: UUID,
    schedule_id: UUID,
    target_membership_id: int | None,
    actor_user: models.User,
) -> models.ActivitySchedule:
    schedule = (
        db.query(models.ActivitySchedule)
        .filter(
            models.ActivitySchedule.id == schedule_id,
            models.ActivitySchedule.project_id == project_id,
        )
        .first()
    )
    if not schedule:
        raise HTTPException(status_code=404, detail="Activity schedule not found.")

    # manager-only (owner/co-owner)
    actor_membership = (
        db.query(models.ProjectMember)
        .join(models.ProjectRole, models.ProjectMember.project_role_id == models.ProjectRole.id, isouter=True)
        .filter(
            models.ProjectMember.project_id == project_id,
            models.ProjectMember.user_id == actor_user.id,
        )
        .first()
    )
    key = actor_membership.project_role.key if getattr(actor_membership, "project_role", None) else None
    if key not in ("PROJECT_OWNER", "PROJECT_CO_OWNER"):
        raise HTTPException(status_code=403, detail="Not authorized.")

    if target_membership_id is not None:
        target = (
            db.query(models.ProjectMember)
            .filter(
                models.ProjectMember.id == target_membership_id,
                models.ProjectMember.project_id == project_id,
            )
            .first()
        )
        if not target:
            raise HTTPException(status_code=404, detail="Member not found.")

    schedule.project_member_id = target_membership_id
    schedule.status = _normalize_status(schedule)

    log_action(
        db=db,
        user_id=actor_user.id,
        action="ACTIVITY_SCHEDULE_ASSIGNED" if target_membership_id else "ACTIVITY_SCHEDULE_UNASSIGNED",
        entity_type="ActivitySchedule",
        entity_id=schedule.id,
        project_id=project_id,
        metadata={
            "project_member_id": target_membership_id,
            "new_status": schedule.status.value,
        },
    )

    db.commit()
    db.refresh(schedule)
    return schedule
