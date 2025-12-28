# app/project_messaging_routes.py
"""

Includes:
- Real message persistence
- Notification system integration
- AI Shadow bot integration
- Read receipts
- Pagination
"""
from __future__ import annotations

from datetime import datetime, timezone
from typing import List, Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, BackgroundTasks, UploadFile, File
from sqlalchemy.orm import Session, selectinload

from app.deps import get_db, get_current_user
from app import models, schemas
from app.services.notification_service import notify_new_message
from app.dependencies.storage import get_storage_service
from app.services.storage.base import StorageService
from app.services.ai_shadow_service import (
    should_ai_respond_to_message,
    generate_ai_response,
    format_shadow_bot_message,
)

router = APIRouter(tags=["project-messages"])


# -----------------------------
# Helper
# -----------------------------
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


# -----------------------------
# Routes
# -----------------------------
@router.get(
    "/projects/{project_id}/messages",
    response_model=List[schemas.ProjectMessageRead],
)
def get_project_messages(
    project_id: UUID,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
    limit: int = Query(50, ge=1, le=200),
    before: Optional[datetime] = Query(None),
):
    """
    ✅ ITEM #4: Paginated list of messages for a project.
    Returns newest messages first (Teams/Slack style).
    """
    _require_project_membership(db, project_id, current_user.id)

    q = (
        db.query(models.Message)
        .options(selectinload(models.Message.attachments))
        .filter(models.Message.project_id == project_id)
        .order_by(models.Message.created_at.desc())
    )

    if before is not None:
        q = q.filter(models.Message.created_at < before)

    rows = q.limit(limit).all()

    # Pull sender names in one go for efficiency
    sender_ids = {m.sender_id for m in rows if m.sender_id}
    users_by_id = {}
    if sender_ids:
        users = (
            db.query(models.User)
            .filter(models.User.id.in_(sender_ids))
            .all()
        )
        users_by_id = {u.id: u for u in users}

    results: List[schemas.ProjectMessageRead] = []
    for message in rows:
        user = users_by_id.get(message.sender_id)
        
        # Handle AI messages (no sender)
        if message.message_type == "assistant" or message.sender_id is None:
            sender_name = "AI Shadow"
        else:
            sender_name = (user.full_name or user.email) if user else "Unknown"

        attachments = [
            schemas.MessageAttachmentRead.from_orm(att)
            for att in (message.attachments or [])
        ]

        results.append(
            schemas.ProjectMessageRead(
                id=message.id,
                project_id=message.project_id,
                sender_id=message.sender_id,
                sender_name=sender_name,
                content=message.content,
                message_type=message.message_type,
                created_at=message.created_at,
                attachments=attachments,
            )
        )

    return results


async def _process_ai_shadow_response(
    db: Session,
    message: models.Message,
    project: models.Project,
    sender: models.User,
):
    """
    Background task to check if AI should respond and generate response.
    Runs asynchronously to not block the API response.
    """
    try:
        # Get recent messages for context
        recent_messages = (
            db.query(models.Message)
            .filter(models.Message.project_id == project.id)
            .order_by(models.Message.created_at.desc())
            .limit(20)
            .all()
        )
        recent_messages.reverse()  # Oldest to newest
        
        # Get sender's role for context
        membership = (
            db.query(models.ProjectMember)
            .filter(
                models.ProjectMember.project_id == project.id,
                models.ProjectMember.user_id == sender.id,
            )
            .first()
        )
        
        role_key = None
        if membership and membership.role:
            role_key = membership.role.key
        
        # Decide if AI should respond
        decision = should_ai_respond_to_message(
            db=db,
            message=message,
            project=project,
            sender=sender,
            recent_messages=recent_messages,
        )
        
        if not decision.should_respond:
            print(f"AI Shadow: Not responding. Reason: {decision.reason}")
            return
        
        print(f"AI Shadow: Responding. Reason: {decision.reason} (confidence: {decision.confidence})")
        
        # Generate AI response
        ai_response = await generate_ai_response(
            db=db,
            message=message,
            project=project,
            recent_messages=recent_messages,
            user_role_key=role_key,
        )
        
        if not ai_response:
            print("AI Shadow: Failed to generate response")
            return
        
        # Format with signature
        formatted_response = format_shadow_bot_message(ai_response)
        
        # Create AI message
        ai_message = models.Message(
            project_id=project.id,
            sender_id=None,  # AI has no sender
            content=formatted_response,
            message_type="assistant",
            created_at=datetime.now(timezone.utc),
        )
        db.add(ai_message)
        
        # Create notifications for AI response
        # (Users should be notified when AI responds too)
        notifications = notify_new_message(
            db=db,
            message=ai_message,
            sender=models.User(
                id=UUID('00000000-0000-0000-0000-000000000000'),
                full_name="AI Shadow",
                email="ai@system",
            ),  # Fake user for AI
            project=project,
        )
        
        db.commit()
        
        print(f"AI Shadow: Posted response ({len(formatted_response)} chars)")
    
    except Exception as e:
        print(f"AI Shadow error: {e}")
        db.rollback()


@router.post(
    "/projects/{project_id}/messages",
    response_model=schemas.ProjectMessageRead,
)
async def create_project_message(
    project_id: UUID,
    payload: schemas.ProjectMessageCreate,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    """
    ✅ ITEM #4: Create a new user message in a project (Teams/Slack style).
    
    Features:
    - Persists message to database
    - Sends notifications to all project members
    - Triggers AI Shadow bot to decide if it should respond
    """
    _require_project_membership(db, project_id, current_user.id)
    
    # Get project for notifications and AI context
    project = db.query(models.Project).filter(
        models.Project.id == project_id
    ).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")

    # Create message
    message = models.Message(
        project_id=project_id,
        sender_id=current_user.id,
        content=payload.content,
        message_type="user",
        created_at=datetime.now(timezone.utc),
    )
    db.add(message)
    db.flush()  # Get message ID before commit
    
    # ✅ ITEM #3.1: Create notifications for all project members
    notifications = notify_new_message(
        db=db,
        message=message,
        sender=current_user,
        project=project,
    )
    
    db.commit()
    db.refresh(message)
    
    # ✅ AI SHADOW BOT: Check if AI should respond (runs in background)
    background_tasks.add_task(
        _process_ai_shadow_response,
        db=db,
        message=message,
        project=project,
        sender=current_user,
    )
    
    sender_name = current_user.full_name or current_user.email
    return schemas.ProjectMessageRead(
        id=message.id,
        project_id=message.project_id,
        sender_id=message.sender_id,
        sender_name=sender_name,
        content=message.content,
        message_type=message.message_type,
        created_at=message.created_at,
        attachments=[],
    )


@router.post("/projects/{project_id}/messages/read")
def mark_project_messages_read(
    project_id: UUID,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    """
    ✅ ITEM #4: Mark all messages in a project as read for the current user.
    Teams/Slack-like read receipts.
    """
    _require_project_membership(db, project_id, current_user.id)

    # Find all messages the user hasn't read yet
    existing_reads_subq = (
        db.query(models.MessageRead.message_id)
        .filter(models.MessageRead.user_id == current_user.id)
        .subquery()
    )

    unread_ids = (
        db.query(models.Message.id)
        .filter(
            models.Message.project_id == project_id,
            models.Message.sender_id != current_user.id,  # Don't mark own messages
            ~models.Message.id.in_(existing_reads_subq),
        )
        .all()
    )

    now = datetime.now(timezone.utc)
    created_count = 0

    for (message_id,) in unread_ids:
        db.add(
            models.MessageRead(
                message_id=message_id,
                user_id=current_user.id,
                read_at=now,
            )
        )
        created_count += 1

    db.commit()

    return {"project_id": str(project_id), "messages_marked": created_count}


@router.get("/projects/{project_id}/messages/unread-count")
def get_unread_message_count(
    project_id: UUID,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    """
    ✅ ITEM #4: Get count of unread messages for current user.
    Used for badge display (like Teams/Slack).
    """
    _require_project_membership(db, project_id, current_user.id)
    
    existing_reads_subq = (
        db.query(models.MessageRead.message_id)
        .filter(models.MessageRead.user_id == current_user.id)
        .subquery()
    )
    
    unread_count = (
        db.query(models.Message.id)
        .filter(
            models.Message.project_id == project_id,
            models.Message.sender_id != current_user.id,
            ~models.Message.id.in_(existing_reads_subq),
        )
        .count()
    )
    
    return {
        "project_id": str(project_id),
        "unread_count": unread_count,
    }


@router.post("/projects/{project_id}/messages/{message_id}/ai-force-respond")
async def force_ai_response(
    project_id: UUID,
    message_id: UUID,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    """
    Force AI Shadow to respond to a specific message.
    Useful for testing or when you really want AI input.
    
    Example: User can click "Ask AI" button on a message.
    """
    _require_project_membership(db, project_id, current_user.id)
    
    message = db.query(models.Message).filter(
        models.Message.id == message_id,
        models.Message.project_id == project_id,
    ).first()
    
    if not message:
        raise HTTPException(status_code=404, detail="Message not found")
    
    project = db.query(models.Project).filter(
        models.Project.id == project_id
    ).first()
    
    sender = db.query(models.User).filter(
        models.User.id == message.sender_id
    ).first() if message.sender_id else current_user
    
    # Get recent messages
    recent_messages = (
        db.query(models.Message)
        .filter(models.Message.project_id == project.id)
        .order_by(models.Message.created_at.desc())
        .limit(20)
        .all()
    )
    recent_messages.reverse()
    
    # Get role
    membership = (
        db.query(models.ProjectMember)
        .filter(
            models.ProjectMember.project_id == project_id,
            models.ProjectMember.user_id == current_user.id,
        )
        .first()
    )
    role_key = membership.role.key if membership and membership.role else None
    
    # Generate response
    ai_response = await generate_ai_response(
        db=db,
        message=message,
        project=project,
        recent_messages=recent_messages,
        user_role_key=role_key,
    )
    
    if not ai_response:
        raise HTTPException(
            status_code=500,
            detail="AI failed to generate response"
        )
    
    formatted_response = format_shadow_bot_message(ai_response)
    
    # Create AI message
    ai_message = models.Message(
        project_id=project.id,
        sender_id=None,
        content=formatted_response,
        message_type="assistant",
        created_at=datetime.now(timezone.utc),
    )
    db.add(ai_message)
    
    # Notify users
    notifications = notify_new_message(
        db=db,
        message=ai_message,
        sender=models.User(
            id=UUID('00000000-0000-0000-0000-000000000000'),
            full_name="AI Shadow",
            email="ai@system",
        ),
        project=project,
    )
    
    db.commit()
    db.refresh(ai_message)
    
    return schemas.ProjectMessageRead(
        id=ai_message.id,
        project_id=ai_message.project_id,
        sender_id=None,
        sender_name="AI Shadow",
        content=ai_message.content,
        message_type="assistant",
        created_at=ai_message.created_at,
        attachments=[],
    )
    
@router.post("/projects/{project_id}/messages/upload")
async def upload_message_attachment(
    project_id: UUID,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
    storage: StorageService = Depends(get_storage_service),
):
    """
    Upload a single file for a chat message.
    Returns file metadata that frontend can use when sending message.
    
    Flow:
    1. User selects file in chat
    2. Frontend uploads file here first
    3. Gets back file_id and URL
    4. Frontend includes file_id when sending message
    """
    # Check project membership
    _require_project_membership(db, project_id, current_user.id)
    
    # Validate file size (10MB max)
    MAX_FILE_SIZE = 10 * 1024 * 1024  # 10MB
    file.file.seek(0, 2)  # Seek to end
    file_size = file.file.tell()
    file.file.seek(0)  # Reset
    
    if file_size > MAX_FILE_SIZE:
        raise HTTPException(
            status_code=413,
            detail=f"File too large. Maximum size is 10MB."
        )
    
    # Validate file type
    ALLOWED_TYPES = [
        'image/jpeg', 'image/png', 'image/gif', 'image/webp',
        'video/mp4', 'video/quicktime',
        'application/pdf',
        'application/msword',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'application/vnd.ms-excel',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    ]
    
    if file.content_type not in ALLOWED_TYPES:
        raise HTTPException(
            status_code=415,
            detail=f"File type not allowed: {file.content_type}"
        )
    
    try:
        # Upload to storage (GCS or Local)
        destination = f"projects/{project_id}/messages/{file.filename}"
        storage_key = storage.upload_file(
            fileobj=file.file,
            content_type=file.content_type,
            destination=destination,
        )
        
        # Generate URL for download
        file_url = storage.generate_file_url(storage_key, expires_in_seconds=86400)  # 24 hours
        
        # Create attachment record (not yet linked to message)
        attachment = models.MessageAttachment(
            file_name=file.filename,
            file_type=file.content_type,
            file_size=file_size,
            storage_url=file_url,
            s3_key=storage_key,  # Store the key for later operations
        )
        db.add(attachment)
        db.commit()
        db.refresh(attachment)
        
        return {
            "id": str(attachment.id),
            "file_name": attachment.file_name,
            "file_type": attachment.file_type,
            "file_size": attachment.file_size,
            "storage_url": attachment.storage_url,
        }
    
    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=f"Upload failed: {str(e)}"
        )


@router.post("/projects/{project_id}/messages/with-attachments")
async def create_message_with_attachments(
    project_id: UUID,
    payload: schemas.ProjectMessageCreateWithAttachments,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    """
    Create a message with pre-uploaded attachments.
    
    Flow:
    1. User uploads files via /upload endpoint
    2. Gets back attachment IDs
    3. Calls this endpoint with message content + attachment IDs
    4. Message is created with attachments linked
    """
    _require_project_membership(db, project_id, current_user.id)
    
    project = db.query(models.Project).filter(
        models.Project.id == project_id
    ).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    
    # Create message
    message = models.Message(
        project_id=project_id,
        sender_id=current_user.id,
        content=payload.content or "(Attachment)",
        message_type="user",
        created_at=datetime.now(timezone.utc),
    )
    db.add(message)
    db.flush()
    
    # Link attachments to message
    if payload.attachment_ids:
        attachments = db.query(models.MessageAttachment).filter(
            models.MessageAttachment.id.in_(payload.attachment_ids)
        ).all()
        
        for att in attachments:
            att.message_id = message.id
    
    # Send notifications
    notifications = notify_new_message(
        db=db,
        message=message,
        sender=current_user,
        project=project,
    )
    
    db.commit()
    db.refresh(message)
    
    # AI Shadow bot (background)
    background_tasks.add_task(
        _process_ai_shadow_response,
        db=db,
        message=message,
        project=project,
        sender=current_user,
    )
    
    # Load attachments for response
    message_attachments = db.query(models.MessageAttachment).filter(
        models.MessageAttachment.message_id == message.id
    ).all()
    
    return schemas.ProjectMessageRead(
        id=message.id,
        project_id=message.project_id,
        sender_id=message.sender_id,
        sender_name=current_user.full_name or current_user.email,
        content=message.content,
        message_type=message.message_type,
        created_at=message.created_at,
        attachments=[
            schemas.MessageAttachmentRead.from_orm(att)
            for att in message_attachments
        ],
    )


