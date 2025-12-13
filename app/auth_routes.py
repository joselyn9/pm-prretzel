# app/auth_routes.py

import os
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from google.oauth2 import id_token
from google.auth.transport import requests as google_requests

from app.deps import get_db, get_current_user
from app import models, schemas
from app.auth_utils import create_access_token, hash_password, verify_password
from app.config import settings

router = APIRouter(prefix="/auth", tags=["auth"])

# Single source of truth for Google Client ID:
GOOGLE_CLIENT_ID = settings.google_client_id or os.getenv("NEXT_PUBLIC_GOOGLE_CLIENT_ID")


class GoogleAuthRequest(BaseModel):
    id_token: str


# ---------------------------------------------------------------------------
# GOOGLE LOGIN
# ---------------------------------------------------------------------------

@router.post("/google", response_model=schemas.TokenResponse)
def google_login(payload: GoogleAuthRequest, db: Session = Depends(get_db)):
    """
    Accepts a Google ID token from the frontend, verifies it with Google,
    finds or creates a User, and returns a normal JWT access token.
    """
    if not GOOGLE_CLIENT_ID:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Google auth not configured on server (missing GOOGLE_CLIENT_ID).",
        )

    # ---- Verify Google ID token ----
    try:
        idinfo = id_token.verify_oauth2_token(
            payload.id_token,
            google_requests.Request(),
            GOOGLE_CLIENT_ID,
        )
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid Google ID token.",
        )


    email = idinfo.get("email")
    email_verified = idinfo.get("email_verified", True)
    full_name = idinfo.get("name") or ""

    if not email:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Google account did not provide an email address.",
        )

    if not email_verified:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Google account email is not verified.",
        )

    # ---- Find or create user ----
    user = db.query(models.User).filter(models.User.email == email).first()

    if not user:
        user = models.User(
            email=email,
            # For Google users we don't need a real password
            password_hash="",
            is_active=True,
            preferred_language="en",
        )

        # Only set these if the model actually has these attributes
        if hasattr(user, "full_name"):
            user.full_name = full_name
        if hasattr(user, "auth_provider"):
            user.auth_provider = "google"
        if hasattr(user, "created_at"):
            user.created_at = datetime.now(timezone.utc)

        db.add(user)
        db.commit()
        db.refresh(user)

    if getattr(user, "is_active", True) is False:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="User account is inactive.",
        )

    # ---- Issue Pretzel JWT ----
    access_token = create_access_token({"sub": str(user.id)})

    # ✅ Include `user` to satisfy TokenResponse schema
    user_payload = {
        "id": str(user.id),
        "email": user.email,
        "phone_number": getattr(user, "phone_number", None),
        "full_name": getattr(user, "full_name", None),
        "company_name": getattr(user, "company_name", None),
        "preferred_language": getattr(user, "preferred_language", "en"),
        "is_active": getattr(user, "is_active", True),
        "created_at": getattr(user, "created_at", None),
    }

    return schemas.TokenResponse(
        access_token=access_token,
        token_type="bearer",
        user=user_payload,
    )


# ---------------------------------------------------------------------------
# REGISTRATION + INVITES
# ---------------------------------------------------------------------------


def attach_user_to_project_if_needed(
    db: Session, user: models.User, payload: schemas.UserRegisterRequest
) -> None:
    """
    Handles auto-membership for invited users:
    - member: add to project
    - contractor: add to project (+ future activity assignment table)
    """
    if not payload.join_mode or not payload.project_id:
        return  # normal creator signup

    project = (
        db.query(models.Project)
        .filter(models.Project.id == payload.project_id)
        .first()
    )
    if not project:
        return

    # Basic project-level membership
    member = models.ProjectMember(
        project_id=payload.project_id,
        user_id=user.id,
    )

    # If your ProjectMember model has a role_name column, set a friendly label.
    if hasattr(member, "role_name"):
        member.role_name = (
            "contractor" if payload.join_mode == "contractor" else "member"
        )

    db.add(member)

    # If contractor invited to a specific activity, optionally tie that here.
    # In the next iteration we'll add a dedicated ActivityAssignment table.
    if payload.join_mode == "contractor" and payload.activity_id:
        if hasattr(member, "activity_id"):
            member.activity_id = payload.activity_id

    db.commit()


@router.post("/register", response_model=schemas.TokenResponse)
def register_user(
    payload: schemas.UserRegisterRequest,
    db: Session = Depends(get_db),
):
    """
    Full self-service signup endpoint.

    Supports:
    - creator signup (no join_mode/project_id)
    - member invite signup (join_mode=member, project_id)
    - contractor invite signup (join_mode=contractor, project_id, activity_id)
    """

    # Require email or phone
    if not payload.email and not payload.phone_number:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Email or mobile phone is required.",
        )

    # Check if user already exists by email or phone
    existing = None
    if payload.email:
        existing = (
            db.query(models.User)
            .filter(models.User.email == payload.email)
            .first()
        )

    if not existing and payload.phone_number:
        existing = (
            db.query(models.User)
            .filter(models.User.phone_number == payload.phone_number)
            .first()
        )

    if existing:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="A user with this email or phone already exists.",
        )

    # Create user
    user = models.User(
        email=payload.email,
        phone_number=payload.phone_number,
        full_name=payload.full_name,
        company_name=payload.company_name,
        preferred_language=getattr(payload, "preferred_language", None) or "en",
        password_hash=hash_password(payload.password),
        is_active=True,
    )

    if hasattr(user, "created_at"):
        user.created_at = datetime.now(timezone.utc)

    # NOTE: We accept avatar_url via schema, but we haven't added the column
    # on the User model yet. Once you add it, you can uncomment this:
    # if hasattr(user, "avatar_url") and payload.avatar_url:
    #     user.avatar_url = payload.avatar_url

    db.add(user)
    db.commit()
    db.refresh(user)

    # Attach invited users to the project/activity
    attach_user_to_project_if_needed(db, user, payload)

    # Issue a Pretzel access token
    access_token = create_access_token({"sub": str(user.id)})

    user_payload = {
        "id": str(user.id),
        "email": user.email,
        "phone_number": user.phone_number,
        "full_name": getattr(user, "full_name", None),
        "company_name": getattr(user, "company_name", None),
        "preferred_language": getattr(user, "preferred_language", "en"),
        "is_active": getattr(user, "is_active", True),
        "created_at": getattr(user, "created_at", None),
    }

    return schemas.TokenResponse(
        access_token=access_token,
        token_type="bearer",
        user=user_payload,
    )


# ---------------------------------------------------------------------------
# LOGIN (EMAIL OR PHONE + PASSWORD)
# ---------------------------------------------------------------------------

@router.post("/login", response_model=schemas.TokenResponse)
def login_user(
    payload: schemas.UserLoginRequest,
    db: Session = Depends(get_db),
):
    """
    Login with either email or phone (identifier) + password.
    """

    identifier = payload.identifier.strip()
    if not identifier or not payload.password:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Missing credentials.",
        )

    # Try email first, then phone
    user = (
        db.query(models.User)
        .filter(models.User.email == identifier)
        .first()
    )
    if not user:
        user = (
            db.query(models.User)
            .filter(models.User.phone_number == identifier)
            .first()
        )

    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid credentials.",
        )

    # Verify password
    if not user.password_hash or not verify_password(
        payload.password, user.password_hash
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid credentials.",
        )

    if getattr(user, "is_active", True) is False:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="User account is inactive.",
        )

    # Issue Pretzel JWT
    access_token = create_access_token({"sub": str(user.id)})

    user_payload = {
        "id": str(user.id),
        "email": user.email,
        "phone_number": getattr(user, "phone_number", None),
        "full_name": getattr(user, "full_name", None),
        "company_name": getattr(user, "company_name", None),
        "preferred_language": getattr(user, "preferred_language", "en"),
        "is_active": getattr(user, "is_active", True),
        "created_at": getattr(user, "created_at", None),
    }

    return schemas.TokenResponse(
        access_token=access_token,
        token_type="bearer",
        user=user_payload,
    )


# ---------------------------------------------------------------------------
# CURRENT USER
# ---------------------------------------------------------------------------

@router.get("/me")
def read_me(
    current_user: models.User = Depends(get_current_user),
):
    """
    Return the current authenticated user.
    Used by the dashboard greeting.
    """
    return {
        "id": str(current_user.id),
        "full_name": current_user.full_name,
        "email": current_user.email,
        "preferred_language": getattr(current_user, "preferred_language", None),
    }
