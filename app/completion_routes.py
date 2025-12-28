# app/routes/completion_routes.py
"""
API routes for activity completion, daily progress, and member ratings.

Add these routes to your main router in projects_routes.py or create a separate router.
"""
from __future__ import annotations

from datetime import date
from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.deps import get_db, get_current_user
from app import models, schemas
from app.services.completion_service import (
    update_daily_progress,
    get_todays_progress,
    submit_completion,
    review_completion,
    create_member_rating,
    get_member_rating,
)
from app.services.project_service import get_member_and_role


router = APIRouter()


# ============================================================================
# DAILY PROGRESS ENDPOINTS
# ============================================================================

@router.post(
    "/projects/{project_id}/activity-schedules/{schedule_id}/daily-progress",
    response_model=schemas.DailyProgressRead,
    tags=["activities"]
)
def update_activity_daily_progress(
    project_id: UUID,
    schedule_id: UUID,
    payload: schemas.DailyProgressUpdate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    """
    Team member updates their daily progress for today.
    Stages must be completed in order: on_site → post_progress → done
    """
    # Verify membership
    member, role = get_member_and_role(db, project_id, current_user.id)
    
    # Get the schedule and verify assignment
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
    
    if schedule.project_member_id != member.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not assigned to this activity"
        )
    
    # Verify activity has started
    if schedule.actual_start_date is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot update progress before activity has started"
        )
    
    # Update progress
    progress = update_daily_progress(
        db=db,
        project_id=project_id,
        schedule_id=schedule_id,
        member_id=member.id,
        stage=payload.stage.value,
        notes=payload.notes,
    )
    
    db.commit()
    db.refresh(progress)
    
    return progress


@router.get(
    "/projects/{project_id}/activity-schedules/{schedule_id}/daily-progress",
    response_model=Optional[schemas.DailyProgressRead],
    tags=["activities"]
)
def get_activity_daily_progress(
    project_id: UUID,
    schedule_id: UUID,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    """
    Get today's progress for an activity schedule.
    Returns null if no progress recorded today.
    """
    # Verify membership
    get_member_and_role(db, project_id, current_user.id)
    
    progress = get_todays_progress(db, schedule_id)
    return progress


# ============================================================================
# COMPLETION SUBMISSION ENDPOINTS
# ============================================================================

@router.post(
    "/projects/{project_id}/activity-schedules/{schedule_id}/completion/submit",
    response_model=schemas.ActivityCompletionRead,
    tags=["activities"]
)
def submit_activity_completion(
    project_id: UUID,
    schedule_id: UUID,
    payload: schemas.CompletionSubmit,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    """
    Team member submits their actual end date for owner approval.
    This changes the activity status to PENDING_COMPLETION.
    """
    # Verify membership
    member, role = get_member_and_role(db, project_id, current_user.id)
    
    # Submit completion
    completion = submit_completion(
        db=db,
        project_id=project_id,
        schedule_id=schedule_id,
        member_id=member.id,
        actual_end_date=payload.actual_end_date,
    )
    
    db.commit()
    db.refresh(completion)
    
    return completion


@router.get(
    "/projects/{project_id}/activity-schedules/{schedule_id}/completion",
    response_model=Optional[schemas.ActivityCompletionRead],
    tags=["activities"]
)
def get_activity_completion(
    project_id: UUID,
    schedule_id: UUID,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    """
    Get the completion submission for an activity schedule.
    Returns null if no completion submitted.
    """
    # Verify membership
    get_member_and_role(db, project_id, current_user.id)
    
    completion = (
        db.query(models.ActivityCompletion)
        .filter(models.ActivityCompletion.activity_schedule_id == schedule_id)
        .first()
    )
    
    return completion


@router.post(
    "/projects/{project_id}/activity-schedules/{schedule_id}/completion/review",
    response_model=schemas.ActivityCompletionRead,
    tags=["activities"]
)
def review_activity_completion(
    project_id: UUID,
    schedule_id: UUID,
    payload: schemas.CompletionApprovalAction,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    """
    Owner approves or declines a completion submission.
    
    - approve: Sets actual_end_date, changes status to COMPLETED
    - decline: Reverts to IN_PROGRESS, optionally with a reason
    """
    # Verify membership and ownership
    member, role = get_member_and_role(db, project_id, current_user.id)
    
    # Check if user is owner
    project = db.query(models.Project).filter(models.Project.id == project_id).first()
    if not project or project.created_by_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the project owner can review completions"
        )
    
    # Review completion
    completion, schedule = review_completion(
        db=db,
        project_id=project_id,
        schedule_id=schedule_id,
        reviewer_user_id=current_user.id,
        action=payload.action,
        decline_reason=payload.decline_reason,
    )
    
    db.commit()
    db.refresh(completion)
    
    return completion


# ============================================================================
# RATING ENDPOINTS
# ============================================================================

@router.post(
    "/projects/{project_id}/activity-schedules/{schedule_id}/rating",
    response_model=schemas.MemberRatingRead,
    tags=["activities"]
)
def rate_team_member(
    project_id: UUID,
    schedule_id: UUID,
    payload: schemas.MemberRatingCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    """
    Owner rates a team member after approving their completion.
    Can only rate after completion is approved.
    """
    # Verify ownership
    project = db.query(models.Project).filter(models.Project.id == project_id).first()
    if not project or project.created_by_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the project owner can rate team members"
        )
    
    # Get schedule and verify completion is approved
    schedule = (
        db.query(models.ActivitySchedule)
        .filter(models.ActivitySchedule.id == schedule_id)
        .first()
    )
    
    if not schedule:
        raise HTTPException(status_code=404, detail="Activity schedule not found")
    
    if schedule.status != models.ActivityStatus.COMPLETED:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Can only rate after completion is approved"
        )
    
    if schedule.project_member_id is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No team member assigned to this activity"
        )
    
    # Create rating
    rating = create_member_rating(
        db=db,
        project_id=project_id,
        schedule_id=schedule_id,
        member_id=schedule.project_member_id,
        rated_by_user_id=current_user.id,
        ontime_rating=payload.ontime_rating,
        respectful_rating=payload.respectful_rating,
        easy_to_work_with_rating=payload.easy_to_work_with_rating,
        work_quality_rating=payload.work_quality_rating,
        review_text=payload.review_text,
    )
    
    db.commit()
    db.refresh(rating)
    
    return rating


@router.get(
    "/projects/{project_id}/activity-schedules/{schedule_id}/rating",
    response_model=Optional[schemas.MemberRatingRead],
    tags=["activities"]
)
def get_team_member_rating(
    project_id: UUID,
    schedule_id: UUID,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    """
    Get the rating for an activity schedule.
    Team members can see their own rating, owners can see any rating.
    """
    # Verify membership
    member, role = get_member_and_role(db, project_id, current_user.id)
    
    # Get schedule
    schedule = (
        db.query(models.ActivitySchedule)
        .filter(models.ActivitySchedule.id == schedule_id)
        .first()
    )
    
    if not schedule:
        raise HTTPException(status_code=404, detail="Activity schedule not found")
    
    # Verify access: must be assigned member or project owner
    project = db.query(models.Project).filter(models.Project.id == project_id).first()
    is_owner = project and project.created_by_id == current_user.id
    is_assigned = schedule.project_member_id == member.id
    
    if not (is_owner or is_assigned):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You don't have access to this rating"
        )
    
    rating = get_member_rating(db, schedule_id)
    return rating


# ============================================================================
# PENDING COMPLETIONS (for owner dashboard)
# ============================================================================

@router.get(
    "/projects/{project_id}/completions/pending",
    response_model=list[schemas.ActivityCompletionRead],
    tags=["activities"]
)
def get_pending_completions(
    project_id: UUID,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    """
    Get all pending completion submissions for a project.
    Only accessible by project owner.
    """
    # Verify ownership
    project = db.query(models.Project).filter(models.Project.id == project_id).first()
    if not project or project.created_by_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the project owner can view pending completions"
        )
    
    completions = (
        db.query(models.ActivityCompletion)
        .filter(
            models.ActivityCompletion.project_id == project_id,
            models.ActivityCompletion.status == "pending",
        )
        .order_by(models.ActivityCompletion.submitted_at.desc())
        .all()
    )
    
    return completions