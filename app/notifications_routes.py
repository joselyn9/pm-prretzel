# app/notification_routes.py
"""
API routes for notification system.
✅ ITEM #3: Notifications for messages, approvals, member joining, activity started
"""
from typing import List, Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.deps import get_db, get_current_user
from app import models
from app.services import notification_service


router = APIRouter(tags=["notifications"])


class NotificationOut(BaseModel):
    id: str
    user_id: str
    project_id: str
    type: str
    title: str
    message: str
    link: Optional[str]
    metadata_json: dict
    is_read: bool
    read_at: Optional[str]
    created_at: str
    
    class Config:
        orm_mode = True


class UnreadCountOut(BaseModel):
    unread_count: int
    project_id: Optional[str] = None


@router.get("/notifications", response_model=List[NotificationOut])
def get_notifications(
    project_id: Optional[UUID] = None,
    limit: int = 50,
    offset: int = 0,
    unread_only: bool = False,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    """
    Get notifications for the current user.
    
    Query params:
    - project_id: Filter by project (optional)
    - limit: Max results (default 50)
    - offset: Pagination offset (default 0)
    - unread_only: Only return unread notifications (default false)
    """
    notifications = notification_service.get_user_notifications(
        db=db,
        user_id=current_user.id,
        project_id=project_id,
        limit=limit,
        offset=offset,
        unread_only=unread_only,
    )
    
    return notifications


@router.get("/notifications/unread-count", response_model=UnreadCountOut)
def get_unread_count(
    project_id: Optional[UUID] = None,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    """
    Get count of unread notifications.
    
    Query params:
    - project_id: Filter by project (optional)
    """
    count = notification_service.get_unread_count(
        db=db,
        user_id=current_user.id,
        project_id=project_id,
    )
    
    return UnreadCountOut(
        unread_count=count,
        project_id=str(project_id) if project_id else None,
    )


@router.post("/notifications/{notification_id}/mark-read")
def mark_notification_read(
    notification_id: UUID,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    """
    Mark a specific notification as read.
    """
    try:
        notification = notification_service.mark_notification_read(
            db=db,
            notification_id=notification_id,
            user_id=current_user.id,
        )
        db.commit()
        
        return {"message": "Notification marked as read"}
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))


@router.post("/notifications/mark-all-read")
def mark_all_notifications_read(
    project_id: Optional[UUID] = None,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    """
    Mark all notifications as read for the current user.
    
    Query params:
    - project_id: Only mark notifications for specific project (optional)
    """
    count = notification_service.mark_all_read(
        db=db,
        user_id=current_user.id,
        project_id=project_id,
    )
    db.commit()
    
    return {
        "message": f"Marked {count} notifications as read",
        "count": count,
    }