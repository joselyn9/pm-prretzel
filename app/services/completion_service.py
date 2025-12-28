# app/services/completion_service.py
"""
Service layer for handling activity completion submissions, approvals, and ratings.
"""
from __future__ import annotations

from datetime import date, datetime
import datetime as dt
from typing import Optional, Tuple
from uuid import UUID
from decimal import Decimal

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app import models


# ============================================================================
# DAILY PROGRESS
# ============================================================================

def update_daily_progress(
    *,
    db: Session,
    project_id: UUID,
    schedule_id: UUID,
    member_id: int,
    stage: str,  # 'on_site', 'post_progress', 'done'
    notes: Optional[str] = None,
) -> models.DailyProgress:
    """
    Update the team member's daily progress for today.
    Creates a new record if one doesn't exist for today.
    """
    today = date.today()
    
    # Get or create today's progress record
    progress = (
        db.query(models.DailyProgress)
        .filter(
            models.DailyProgress.activity_schedule_id == schedule_id,
            models.DailyProgress.progress_date == today,
        )
        .first()
    )
    
    if not progress:
        progress = models.DailyProgress(
            project_id=project_id,
            activity_schedule_id=schedule_id,
            project_member_id=member_id,
            progress_date=today,
        )
        db.add(progress)
        db.flush()
    
    # Update the appropriate stage timestamp
    now = datetime.now(dt.timezone.utc)
    
    if stage == "on_site" and progress.on_site_at is None:
        progress.on_site_at = now
    elif stage == "post_progress" and progress.posted_progress_at is None:
        # Verify they're on site first
        if progress.on_site_at is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Must mark 'On site' before posting progress"
            )
        progress.posted_progress_at = now
    elif stage == "done" and progress.done_at is None:
        # Verify they've completed previous stages
        if progress.on_site_at is None or progress.posted_progress_at is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Must complete 'On site' and 'Post progress' before marking done"
            )
        progress.done_at = now
    
    if notes:
        progress.notes = notes
    
    progress.updated_at = now
    
    return progress


def get_todays_progress(
    db: Session,
    schedule_id: UUID,
) -> Optional[models.DailyProgress]:
    """Get today's progress for an activity schedule"""
    today = date.today()
    return (
        db.query(models.DailyProgress)
        .filter(
            models.DailyProgress.activity_schedule_id == schedule_id,
            models.DailyProgress.progress_date == today,
        )
        .first()
    )


# ============================================================================
# COMPLETION SUBMISSION
# ============================================================================

def submit_completion(
    *,
    db: Session,
    project_id: UUID,
    schedule_id: UUID,
    member_id: int,
    actual_end_date: date,
) -> models.ActivityCompletion:
    """
    Team member submits their actual end date for owner approval.
    Changes activity status to PENDING_COMPLETION.
    """
    # Get the schedule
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
    
    # Verify they have permission (must be assigned to this activity)
    if schedule.project_member_id != member_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not assigned to this activity"
        )
    
    # Verify they have started
    if schedule.actual_start_date is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot submit completion before starting the activity"
        )
    
    # Verify end date is after start date
    if actual_end_date < schedule.actual_start_date:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="End date cannot be before start date"
        )
    
    # Check if already submitted
    existing = (
        db.query(models.ActivityCompletion)
        .filter(models.ActivityCompletion.activity_schedule_id == schedule_id)
        .first()
    )
    
    if existing and existing.status == "pending":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Completion already submitted and pending review"
        )
    
    # Create or update completion record
    if existing:
        existing.submitted_actual_end_date = actual_end_date
        existing.submitted_at = datetime.now(dt.timezone.utc)
        existing.status = "pending"
        existing.reviewed_by_user_id = None
        existing.reviewed_at = None
        existing.decline_reason = None
        completion = existing
    else:
        completion = models.ActivityCompletion(
            project_id=project_id,
            activity_schedule_id=schedule_id,
            project_member_id=member_id,
            submitted_actual_end_date=actual_end_date,
            status="pending",
        )
        db.add(completion)
    
    # Update schedule status to PENDING_COMPLETION
    schedule.status = models.ActivityStatus.PENDING_COMPLETION
    
    db.flush()
    
    # Create notification for project owner
    project = db.query(models.Project).filter(models.Project.id == project_id).first()
    if project and project.created_by_id:
        # Get member info for notification
        member = db.query(models.ProjectMember).filter(models.ProjectMember.id == member_id).first()
        user = db.query(models.User).filter(models.User.id == member.user_id).first() if member else None
        activity = db.query(models.Activity).filter(models.Activity.id == schedule.activity_id).first()
        
        member_name = user.full_name if user and user.full_name else "A team member"
        activity_name = activity.name if activity else "an activity"
        
        notification = models.Notification(
            user_id=project.created_by_id,
            project_id=project_id,
            type="completion_submitted",
            message=f"{member_name} has completed work on {activity_name} and is requesting approval.",
        )
        db.add(notification)
    
    return completion


# ============================================================================
# COMPLETION APPROVAL/DECLINE
# ============================================================================

def review_completion(
    *,
    db: Session,
    project_id: UUID,
    schedule_id: UUID,
    reviewer_user_id: UUID,
    action: str,  # 'approve' or 'decline'
    decline_reason: Optional[str] = None,
) -> Tuple[models.ActivityCompletion, models.ActivitySchedule]:
    """
    Owner approves or declines a completion submission.
    
    If approved:
      - Sets actual_end_date on schedule
      - Changes status to COMPLETED
      - Creates notification for team member
      - Returns completion for rating flow
      
    If declined:
      - Changes completion status to 'declined'
      - Reverts schedule status to IN_PROGRESS
      - Creates notification for team member with reason
    """
    # Get completion
    completion = (
        db.query(models.ActivityCompletion)
        .filter(
            models.ActivityCompletion.activity_schedule_id == schedule_id,
            models.ActivityCompletion.project_id == project_id,
        )
        .first()
    )
    
    if not completion:
        raise HTTPException(status_code=404, detail="Completion submission not found")
    
    if completion.status != "pending":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Completion already {completion.status}"
        )
    
    # Get schedule
    schedule = (
        db.query(models.ActivitySchedule)
        .filter(models.ActivitySchedule.id == schedule_id)
        .first()
    )
    
    if not schedule:
        raise HTTPException(status_code=404, detail="Activity schedule not found")
    
    # Update completion record
    now = datetime.now(dt.timezone.utc)
    completion.status = "approved" if action == "approve" else "declined"
    completion.reviewed_by_user_id = reviewer_user_id
    completion.reviewed_at = now
    
    if action == "decline" and decline_reason:
        completion.decline_reason = decline_reason
    
    # Get member info for notification
    member = db.query(models.ProjectMember).filter(
        models.ProjectMember.id == completion.project_member_id
    ).first()
    
    if action == "approve":
        # Apply the submitted end date
        schedule.actual_end_date = completion.submitted_actual_end_date
        schedule.status = models.ActivityStatus.COMPLETED
        
        # Notify team member of approval
        if member:
            activity = db.query(models.Activity).filter(models.Activity.id == schedule.activity_id).first()
            activity_name = activity.name if activity else "the activity"
            
            notification = models.Notification(
                user_id=member.user_id,
                project_id=project_id,
                type="completion_approved",
                message=f"Your completion of {activity_name} has been approved!",
            )
            db.add(notification)
    
    else:  # decline
        # Revert to IN_PROGRESS
        schedule.status = models.ActivityStatus.IN_PROGRESS
        
        # Notify team member of decline
        if member:
            activity = db.query(models.Activity).filter(models.Activity.id == schedule.activity_id).first()
            activity_name = activity.name if activity else "the activity"
            
            reason_text = f": {decline_reason}" if decline_reason else ""
            notification = models.Notification(
                user_id=member.user_id,
                project_id=project_id,
                type="completion_declined",
                message=f"Your completion of {activity_name} was declined{reason_text}. Please continue working.",
            )
            db.add(notification)
    
    db.flush()
    return completion, schedule


# ============================================================================
# MEMBER RATING
# ============================================================================

def create_member_rating(
    *,
    db: Session,
    project_id: UUID,
    schedule_id: UUID,
    member_id: int,
    rated_by_user_id: UUID,
    ontime_rating: int,
    respectful_rating: int,
    easy_to_work_with_rating: int,
    work_quality_rating: int,
    review_text: Optional[str] = None,
) -> models.MemberRating:
    """
    Owner rates a team member after approving their completion.
    """
    # Validate ratings are 1-5
    for rating_val in [ontime_rating, respectful_rating, easy_to_work_with_rating, work_quality_rating]:
        if rating_val < 1 or rating_val > 5:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="All ratings must be between 1 and 5"
            )
    
    # Calculate overall score (average of 4 categories)
    overall = Decimal(
        (ontime_rating + respectful_rating + easy_to_work_with_rating + work_quality_rating) / 4.0
    ).quantize(Decimal("0.01"))
    
    # Check if rating already exists
    existing = (
        db.query(models.MemberRating)
        .filter(models.MemberRating.activity_schedule_id == schedule_id)
        .first()
    )
    
    if existing:
        # Update existing rating
        existing.ontime_rating = ontime_rating
        existing.respectful_rating = respectful_rating
        existing.easy_to_work_with_rating = easy_to_work_with_rating
        existing.work_quality_rating = work_quality_rating
        existing.overall_score = overall
        existing.review_text = review_text
        existing.updated_at = datetime.now(dt.timezone.utc)
        rating = existing
    else:
        # Create new rating
        rating = models.MemberRating(
            project_id=project_id,
            activity_schedule_id=schedule_id,
            project_member_id=member_id,
            rated_by_user_id=rated_by_user_id,
            ontime_rating=ontime_rating,
            respectful_rating=respectful_rating,
            easy_to_work_with_rating=easy_to_work_with_rating,
            work_quality_rating=work_quality_rating,
            overall_score=overall,
            review_text=review_text,
        )
        db.add(rating)
    
    db.flush()
    
    # Create notification for team member
    member = db.query(models.ProjectMember).filter(models.ProjectMember.id == member_id).first()
    if member:
        notification = models.Notification(
            user_id=member.user_id,
            project_id=project_id,
            type="rating_received",
            message=f"You received a {overall} rating for your work! Check your profile to see the details.",
        )
        db.add(notification)
    
    return rating


def get_member_rating(
    db: Session,
    schedule_id: UUID,
) -> Optional[models.MemberRating]:
    """Get rating for an activity schedule"""
    return (
        db.query(models.MemberRating)
        .filter(models.MemberRating.activity_schedule_id == schedule_id)
        .first()
    )