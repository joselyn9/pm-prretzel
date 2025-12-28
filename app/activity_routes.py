# app/activity_routes.py
from __future__ import annotations

from datetime import datetime
from typing import Any, Dict, List, Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.deps import get_db, get_current_user
from app import models, schemas

router = APIRouter(tags=["activities"])


# -----------------------------
# Shared helpers
# -----------------------------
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


# -----------------------------
# Pydantic models
# -----------------------------
class RecentActivityItem(BaseModel):
    id: UUID
    member_initials: Optional[str] = None
    member_name: Optional[str] = None
    message: str
    project_name: str
    status: str
    minutes_ago: int
    accent_color: str  # hex string like "#177E89"

    class Config:
        orm_mode = True



# -----------------------------
# Activity Catalog (left side of dialog)
# Final: GET /api/activities/catalog
# -----------------------------
@router.get("/activities/catalog", response_model=List[schemas.ActivityCatalogItem])
def get_activity_catalog(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    rows = (
        db.query(models.Activity)
        .order_by(models.Activity.is_custom.asc(), models.Activity.name.asc())
        .all()
    )

    return [
        schemas.ActivityCatalogItem(
            id=row.id,
            name=row.name,
            description=row.description,
            is_custom=row.is_custom,
        )
        for row in rows
    ]


# -----------------------------
# Recent activity feed (dashboard widget)
# Final: GET /api/activity/recent
#
# IMPORTANT: your current query filters by actor_user_id = current_user.id,
# which would only show things the user personally did.
# Most "Recent activity" feeds mean: projects I belong to.
# This query does that by joining project_members for the current_user.
# -----------------------------
@router.get("/activity/recent", response_model=List[RecentActivityItem])
def get_recent_activity(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
    limit: int = Query(20, ge=1, le=100),
):
    rows = db.execute(
        text(
            """
            SELECT
                rai.id,
                rai.member_initials,
                rai.member_name,
                rai.message,
                rai.project_name,
                rai.status,
                rai.minutes_ago,
                rai.accent_color
            FROM recent_activity_items rai
            JOIN project_members pm_me
              ON pm_me.project_id = rai.project_id
             AND pm_me.user_id = :me
            ORDER BY rai.minutes_ago ASC
            LIMIT :limit
            """
        ),
        {"me": str(current_user.id), "limit": limit},
    ).mappings().all()

    return [RecentActivityItem(**dict(r)) for r in rows]



# -----------------------------
# Activity definitions (global + custom)
# Final: GET /api/activities
# Final: POST /api/activities
# -----------------------------
@router.get("/activities", response_model=List[schemas.ActivityDefinitionRead])
def list_activities(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    return db.query(models.Activity).order_by(models.Activity.name.asc()).all()


@router.post("/activities", response_model=schemas.ActivityDefinitionRead)
def create_activity_definition(
    payload: schemas.ActivityDefinitionCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    activity = models.Activity(
        name=payload.name,
        description=payload.description,
        is_custom=True,
        created_by_id=current_user.id,
    )
    db.add(activity)
    db.flush()

    log_action(
        db=db,
        user_id=current_user.id,
        action="ACTIVITY_DEFINITION_CREATED",
        entity_type="Activity",
        entity_id=activity.id,
        metadata={"name": activity.name},
    )

    db.commit()
    db.refresh(activity)
    return activity

