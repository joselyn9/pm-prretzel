# app/auth_routes.py

import os
import re
import traceback

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from passlib.context import CryptContext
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


def _safe_get_avatar_url(idinfo: dict) -> str | None:
    """
    Google ID token payload may include:
      - picture
      - given_name / family_name
    We return the profile image URL if present.
    """
    pic = idinfo.get("picture")
    if isinstance(pic, str) and pic.strip():
        return pic.strip()
    return None


def _build_user_payload(user: models.User) -> dict:
    """
    Keep a single, consistent user payload shape for TokenResponse.
    Includes avatar_url if present on the model.
    """
    return {
        "id": str(user.id),
        "email": getattr(user, "email", None),
        "phone_number": getattr(user, "phone_number", None),
        "full_name": getattr(user, "full_name", None),
        "company_name": getattr(user, "company_name", None),
        "preferred_language": getattr(user, "preferred_language", "en"),
        "is_active": getattr(user, "is_active", True),
        "created_at": getattr(user, "created_at", None),
        "avatar_url": getattr(user, "avatar_url", None),
        "auth_provider": getattr(user, "auth_provider", None),
    }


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

    full_name = (idinfo.get("name") or "").strip()
    avatar_url = _safe_get_avatar_url(idinfo)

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

        if hasattr(user, "full_name"):
            user.full_name = full_name
        if hasattr(user, "auth_provider"):
            user.auth_provider = "google"
        if hasattr(user, "created_at"):
            user.created_at = datetime.now(timezone.utc)

        # ✅ Store avatar URL if your User model has the column
        if hasattr(user, "avatar_url"):
            user.avatar_url = avatar_url

        db.add(user)
        db.commit()
        db.refresh(user)

    # Existing user: update avatar/name if missing or changed (non-destructive)
    # This keeps profile pictures fresh if user updates Google photo.
    updated = False
    if hasattr(user, "avatar_url") and avatar_url and getattr(user, "avatar_url", None) != avatar_url:
        user.avatar_url = avatar_url
        updated = True

    if hasattr(user, "full_name") and full_name and (getattr(user, "full_name", None) or "") != full_name:
        # Only update if we got a valid name from Google
        user.full_name = full_name
        updated = True

    if hasattr(user, "auth_provider") and not getattr(user, "auth_provider", None):
        user.auth_provider = "google"
        updated = True

    if updated:
        db.commit()
        db.refresh(user)

    if getattr(user, "is_active", True) is False:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="User account is inactive.",
        )

    # ---- Issue Pretzel JWT ----
    access_token = create_access_token({"sub": str(user.id)})

    return schemas.TokenResponse(
        access_token=access_token,
        token_type="bearer",
        user=_build_user_payload(user),
    )


# ---------------------------------------------------------------------------
# REGISTRATION + INVITES
# ---------------------------------------------------------------------------

def attach_user_to_project_if_needed(
    db: Session, user: models.User, payload: schemas.UserRegisterRequest
) -> None:
    """
    Handles auto-membership for invited users:
    - member / contractor: add to project as Team Member (no admin rights).
    """
    if not payload.join_mode or not payload.project_id:
        # normal creator signup
        return

    project = (
        db.query(models.Project)
        .filter(models.Project.id == payload.project_id)
        .first()
    )
    if not project:
        return

    # Look up Team Member project role
    project_role = (
        db.query(models.ProjectRole)
        .filter(models.ProjectRole.key == "PROJECT_TEAM_MEMBER")
        .first()
    )
    if not project_role:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="PROJECT_TEAM_MEMBER role is not configured.",
        )

    member = models.ProjectMember(
        project_id=payload.project_id,
        user_id=user.id,
        project_role_id=project_role.id,
    )

    if hasattr(member, "role_name"):
        member.role_name = "Team Member"

    # If contractor invited to a specific activity, link it if column exists
    if payload.join_mode == "contractor" and payload.activity_id:
        if hasattr(member, "activity_id"):
            member.activity_id = payload.activity_id

    db.add(member)
    db.commit()



@router.post("/register", response_model=schemas.TokenResponse)
def register_user(
    payload: schemas.UserRegisterRequest,
    db: Session = Depends(get_db),
):
    try:
        # --- BASIC CONTACT VALIDATION ---
        if not payload.email and not payload.phone_number:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Email or mobile phone is required.",
            )

        password = payload.password or ""

        # 🔍 DEBUG: log what the backend actually sees
        pw_bytes = password.encode("utf-8")
        print(
            f"[register_user] password={repr(password)}, "
            f"chars={len(password)}, bytes={len(pw_bytes)}"
        )

        # --- PASSWORD RULES (still enforced) ---
        if len(pw_bytes) > 72:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Password is too long. Please use 8–12 characters.",
            )

        if len(password) < 8 or len(password) > 12:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Password must be 8–12 characters long.",
            )
        if not re.search(r"[A-Z]", password):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Password must contain at least one uppercase letter.",
            )
        if not re.search(r"[a-z]", password):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Password must contain at least one lowercase letter.",
            )
        if not re.search(r"\d", password):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Password must contain at least one number.",
            )
        if not re.search(r"[^A-Za-z0-9]", password):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Password must contain at least one special character.",
            )

        # --- UNIQUENESS CHECKS ---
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

        # 🚧 TEMP: DO NOT CALL hash_password HERE
        # Just store a placeholder so we can prove bcrypt isn't involved.
        user = models.User(
            email=payload.email,
            phone_number=payload.phone_number,
            full_name=payload.full_name,
            company_name=payload.company_name,
            preferred_language=payload.preferred_language or "en",
            password_hash="TEMP_NO_HASH",
            is_active=True,
        )

        if hasattr(user, "created_at"):
            user.created_at = datetime.now(timezone.utc)

        if hasattr(user, "avatar_url") and payload.avatar_url:
            user.avatar_url = payload.avatar_url

        if hasattr(user, "auth_provider"):
            user.auth_provider = "local"

        db.add(user)
        db.commit()
        db.refresh(user)

        attach_user_to_project_if_needed(db, user, payload)

        access_token = create_access_token({"sub": str(user.id)})

        return schemas.TokenResponse(
            access_token=access_token,
            token_type="bearer",
            user=_build_user_payload(user),
        )

    except HTTPException:
        raise
    except Exception as e:
        print("REGISTER_USER ERROR:", e)
        traceback.print_exc()
        raise HTTPException(
            status_code=500,
            detail=f"Register failed: {e!s}",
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

    return schemas.TokenResponse(
        access_token=access_token,
        token_type="bearer",
        user=_build_user_payload(user),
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
        "full_name": getattr(current_user, "full_name", None),
        "email": getattr(current_user, "email", None),
        "preferred_language": getattr(current_user, "preferred_language", None),
        "avatar_url": getattr(current_user, "avatar_url", None),
        "auth_provider": getattr(current_user, "auth_provider", None),
    }