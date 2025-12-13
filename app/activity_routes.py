# app/activity_routes.py

from datetime import datetime
from typing import List
import uuid

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.deps import get_db, get_current_user
from app import models, schemas

router = APIRouter()


# ---------- Pydantic models ----------

class RecentActivityItem(BaseModel):
    id: uuid.UUID
    actor_initials: str
    actor_name: str
    message: str
    project_name: str
    minutes_ago: int
    accent: str  # "teal" | "coral"

    class Config:
        orm_mode = True


# ---------- Activity catalog (left side of dialog) ----------

@router.get(
    "/activities/catalog",
    response_model=List[schemas.ActivityCatalogItem],
)
def get_activity_catalog(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    """
    Return the global catalog of Activities (for the left-hand list
    in the 'Add Activities' dialog).

    Final path (via api.py include_router(prefix="/api")):
        /api/activities/catalog
    """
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


# ---------- Recent activity feed (Team activity on dashboard) ----------

@router.get("/activity/recent", response_model=List[RecentActivityItem])
def get_recent_activity(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    """
    Recent schedule / activity updates on projects this user belongs to.

    This uses the DB view `recent_activity_items`, which should be defined as:

        CREATE OR REPLACE VIEW recent_activity_items AS
        SELECT
            s.id,
            pm.user_id AS actor_user_id,
            ... (actor_initials, actor_name, message, project_name,
                 minutes_ago, accent)
        FROM activity_schedules s
        JOIN project_members pm ON pm.id = s.project_member_id
        JOIN users u           ON u.id = pm.user_id
        LEFT JOIN activities a ON a.id = s.activity_id
        LEFT JOIN projects p   ON p.id = s.project_id;

    Final API path (via api.py include_router(prefix="/api")):
        GET /api/activity/recent
    """

    # Call the view and filter by current user
    rows = db.execute(
        text(
            """
            SELECT
                id,
                actor_initials,
                actor_name,
                message,
                project_name,
                minutes_ago,
                accent
            FROM recent_activity_items
            WHERE actor_user_id = :user_id
            ORDER BY minutes_ago ASC
            LIMIT :limit
            """
        ),
        {
            "user_id": str(current_user.id),
            "limit": 20,
        },
    ).mappings().all()

    # rows is a list of RowMapping objects; coerce to RecentActivityItem
    return [RecentActivityItem(**dict(row)) for row in rows]
