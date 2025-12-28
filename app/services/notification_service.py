# app/services/notification_service.py
"""
✅ ITEM #3: Notification service for:
- Chat messages
- Approvals (activity completion)
- Member joining
- Activity started (actual_start_date set)
"""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Optional, List
from uuid import UUID

from sqlalchemy.orm import Session
from sqlalchemy import and_

from app import models


class NotificationType:
    """Notification type constants"""
    MESSAGE = "message"
    APPROVAL_PENDING = "approval_pending"
    APPROVAL_APPROVED = "approval_approved"
    APPROVAL_DECLINED = "approval_declined"
    MEMBER_JOINED = "member_joined"
    ACTIVITY_STARTED = "activity_started"


def create_notification(
    db: Session,
    user_id: UUID,
    project_id: Optional[UUID],
    notification_type: str,
    message: str,
) -> models.Notification:
    """
    Create a new notification for a user.
    
    Args:
        db: Database session
        user_id: User to notify
        project_id: Related project (optional)
        notification_type: Type of notification (see NotificationType constants)
        message: Notification message body
    
    Returns:
        Created Notification object
    """
    notification = models.Notification(
        user_id=user_id,
        project_id=project_id,
        type=notification_type,
        message=message,
        is_read=False,
    )
    
    db.add(notification)
    # Note: Caller should handle commit
    
    return notification


def notify_new_message(
    db: Session,
    message: models.Message,
    sender: models.User,
    project: models.Project,
) -> List[models.Notification]:
    """
    ✅ ITEM #3.1: Notify all project members (except sender) about new chat message.
    
    Creates notifications for all active project members when a new message is posted.
    """
    notifications = []
    
    # Get all project members except the sender
    members = (
        db.query(models.ProjectMember)
        .filter(
            models.ProjectMember.project_id == project.id,
            models.ProjectMember.user_id != sender.id,
        )
        .all()
    )
    
    sender_name = sender.full_name or sender.email or "Someone"
    preview = message.content[:50] + "..." if len(message.content) > 50 else message.content
    
    for member in members:
        notification = create_notification(
            db=db,
            user_id=member.user_id,
            project_id=project.id,
            notification_type=NotificationType.MESSAGE,
            message=f"{sender_name}: {preview}",
        )
        notifications.append(notification)
    
    return notifications


def notify_completion_submitted(
    db: Session,
    completion: models.ActivityCompletion,
    submitter: models.User,
    activity_schedule: models.ActivitySchedule,
    activity: models.Activity,
    project: models.Project,
) -> List[models.Notification]:
    """
    ✅ ITEM #3.2: Notify project managers/owners when completion is submitted for approval.
    """
    notifications = []
    
    # Get project managers and owners (those who can approve)
    managers = (
        db.query(models.ProjectMember)
        .join(models.ProjectRole)
        .filter(
            models.ProjectMember.project_id == project.id,
            models.ProjectRole.key.in_(["PROJECT_OWNER", "PROJECT_MANAGER"]),
            models.ProjectMember.user_id != submitter.id,  # Don't notify submitter
        )
        .all()
    )
    
    submitter_name = submitter.full_name or submitter.email or "A team member"
    
    for member in managers:
        notification = create_notification(
            db=db,
            user_id=member.user_id,
            project_id=project.id,
            notification_type=NotificationType.APPROVAL_PENDING,
            message=f"{submitter_name} has submitted {activity.name} for approval",
        )
        notifications.append(notification)
    
    return notifications


def notify_completion_reviewed(
    db: Session,
    completion: models.ActivityCompletion,
    reviewer: models.User,
    submitter: models.User,
    activity_schedule: models.ActivitySchedule,
    activity: models.Activity,
    project: models.Project,
    approved: bool,
) -> models.Notification:
    """
    ✅ ITEM #3.3: Notify submitter when their completion is approved/declined.
    """
    reviewer_name = reviewer.full_name or reviewer.email or "A manager"
    
    if approved:
        notification_type = NotificationType.APPROVAL_APPROVED
        message = f"{reviewer_name} approved your completion of {activity.name}"
    else:
        notification_type = NotificationType.APPROVAL_DECLINED
        message = f"{reviewer_name} declined your completion of {activity.name}"
        if completion.decline_reason:
            message += f": {completion.decline_reason}"
    
    notification = create_notification(
        db=db,
        user_id=submitter.id,
        project_id=project.id,
        notification_type=notification_type,
        message=message,
    )
    
    return notification


def notify_member_joined(
    db: Session,
    new_member: models.ProjectMember,
    new_user: models.User,
    project: models.Project,
    inviter: Optional[models.User] = None,
) -> List[models.Notification]:
    """
    ✅ ITEM #3.4: Notify existing project members when someone joins.
    """
    notifications = []
    
    # Get all existing project members except the new member
    existing_members = (
        db.query(models.ProjectMember)
        .filter(
            models.ProjectMember.project_id == project.id,
            models.ProjectMember.user_id != new_user.id,
        )
        .all()
    )
    
    new_member_name = new_user.full_name or new_user.email or "A new member"
    
    for member in existing_members:
        notification = create_notification(
            db=db,
            user_id=member.user_id,
            project_id=project.id,
            notification_type=NotificationType.MEMBER_JOINED,
            message=f"{new_member_name} has joined {project.name}",
        )
        notifications.append(notification)
    
    return notifications


def notify_activity_started(
    db: Session,
    activity_schedule: models.ActivitySchedule,
    activity: models.Activity,
    project: models.Project,
    assigned_member: Optional[models.ProjectMember] = None,
    assigned_user: Optional[models.User] = None,
) -> List[models.Notification]:
    """
    ✅ ITEM #3.5: Notify relevant users when an activity's actual start date is set.
    
    Notifies:
    - Project managers/owners
    - The assigned member (if different from who set the date)
    """
    notifications = []
    
    # Get project managers and owners
    managers = (
        db.query(models.ProjectMember)
        .join(models.ProjectRole)
        .filter(
            models.ProjectMember.project_id == project.id,
            models.ProjectRole.key.in_(["PROJECT_OWNER", "PROJECT_MANAGER"]),
        )
        .all()
    )
    
    assigned_name = assigned_user.full_name if assigned_user else "the team"
    start_date_str = activity_schedule.actual_start_date.strftime("%b %d, %Y")
    
    # Notify managers
    for member in managers:
        # Don't notify if they're the assigned person (they'll get their own notification)
        if assigned_user and member.user_id == assigned_user.id:
            continue
            
        notification = create_notification(
            db=db,
            user_id=member.user_id,
            project_id=project.id,
            notification_type=NotificationType.ACTIVITY_STARTED,
            message=f"{activity.name} started on {start_date_str}",
        )
        notifications.append(notification)
    
    # Notify assigned member if they exist and aren't a manager
    if assigned_user:
        is_manager = any(m.user_id == assigned_user.id for m in managers)
        if not is_manager:
            notification = create_notification(
                db=db,
                user_id=assigned_user.id,
                project_id=project.id,
                notification_type=NotificationType.ACTIVITY_STARTED,
                message=f"Your assigned activity {activity.name} has started as of {start_date_str}",
            )
            notifications.append(notification)
    
    return notifications


def mark_notification_read(
    db: Session,
    notification_id: UUID,
    user_id: UUID,
) -> models.Notification:
    """
    Mark a notification as read.
    Ensures the notification belongs to the user.
    """
    notification = (
        db.query(models.Notification)
        .filter(
            models.Notification.id == notification_id,
            models.Notification.user_id == user_id,
        )
        .first()
    )
    
    if not notification:
        raise ValueError("Notification not found")
    
    notification.is_read = True
    # Note: If you want to track when it was read, add a read_at column to the model
    
    return notification


def mark_all_read(
    db: Session,
    user_id: UUID,
    project_id: Optional[UUID] = None,
) -> int:
    """
    Mark all notifications as read for a user.
    Optionally filter by project.
    
    Returns:
        Number of notifications marked as read
    """
    query = db.query(models.Notification).filter(
        models.Notification.user_id == user_id,
        models.Notification.is_read == False,
    )
    
    if project_id:
        query = query.filter(models.Notification.project_id == project_id)
    
    count = query.update(
        {"is_read": True},
        synchronize_session=False
    )
    
    return count


def get_unread_count(
    db: Session,
    user_id: UUID,
    project_id: Optional[UUID] = None,
) -> int:
    """
    Get count of unread notifications for a user.
    Optionally filter by project.
    """
    query = db.query(models.Notification).filter(
        models.Notification.user_id == user_id,
        models.Notification.is_read == False,
    )
    
    if project_id:
        query = query.filter(models.Notification.project_id == project_id)
    
    return query.count()


def get_user_notifications(
    db: Session,
    user_id: UUID,
    project_id: Optional[UUID] = None,
    limit: int = 50,
    offset: int = 0,
    unread_only: bool = False,
) -> List[models.Notification]:
    """
    Get notifications for a user.
    
    Args:
        db: Database session
        user_id: User ID
        project_id: Optional project filter
        limit: Max notifications to return
        offset: Pagination offset
        unread_only: If True, only return unread notifications
    """
    query = db.query(models.Notification).filter(
        models.Notification.user_id == user_id
    )
    
    if project_id:
        query = query.filter(models.Notification.project_id == project_id)
    
    if unread_only:
        query = query.filter(models.Notification.is_read == False)
    
    query = query.order_by(models.Notification.created_at.desc())
    query = query.limit(limit).offset(offset)
    
    return query.all()