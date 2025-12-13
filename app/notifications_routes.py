# app/notifications_routes.py

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.deps import get_db, get_current_user
from app import models

router = APIRouter(prefix="/notifications", tags=["notifications"])


@router.get("/unread-count")
def get_unread_count(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    # TODO: once you have a notifications table, compute real count.
    # For now, return zero so the UI stops 404-ing.
    return {"count": 0}
