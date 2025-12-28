# app/services/audit_service.py
from typing import Any, Dict, Optional
from uuid import UUID

from sqlalchemy.orm import Session
from app import models


def log_action(
    db: Session,
    user_id: UUID,
    action: str,
    entity_type: str,
    entity_id: UUID | str,
    project_id: UUID | None = None,
    metadata: Optional[Dict[str, Any]] = None,
) -> None:
    """
    Write a generic audit log entry.
    Commit is handled by the caller.
    """
    log = models.AuditLog(
        user_id=user_id,
        project_id=project_id,
        action=action,
        entity_type=entity_type,
        entity_id=str(entity_id),
        metadata_json=metadata or {},
    )
    db.add(log)
