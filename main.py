# app/main.py
import os
import asyncio
from datetime import datetime, timezone
from uuid import UUID
from typing import List, Optional, Any

from fastapi import FastAPI, Depends, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from sqlalchemy.orm import Session
from dotenv import load_dotenv

# ---- Routers (existing) ----
from app.auth_routes import router as auth_router
from app.assistant_routes import router as assistant_router
from app.global_assistant_routes import router as global_assistant_router
from app.budgeting_routes import router as budgeting_router
from app.calendar_routes import router as calendar_router
from app.activity_routes import router as activity_router
from app.projects_routes import router as projects_router
from app.project_documents_routes import router as project_documents_router
from app.project_files_routes import router as project_files_router

# ---- Routers (missing in main, present in api.py) ----
from app.weather_routes import router as weather_router
from app.zoning_routes import router as zoning_router
from app.project_intake_routes import router as project_intake_router
from app.dashboard_routes import router as dashboard_router
from app.notifications_routes import router as notifications_router

from app.database import Base, engine
from app.deps import get_db
from app import models, schemas
from app.auth_utils import (
    hash_password,
    decode_access_token,
)

from app.graph import app_graph

load_dotenv()

app = FastAPI(title="Project Pretzel API")

GOOGLE_CLIENT_ID = os.getenv("GOOGLE_CLIENT_ID")
print("Pretzel GOOGLE_CLIENT_ID:", GOOGLE_CLIENT_ID)

# -------------------------------------------------------------------
# CORS (frontend -> backend in dev)
# -------------------------------------------------------------------
# NOTE: CORS must be on the ONE app you run with uvicorn.
# If you run app.api:app but only main has CORS, you'll still get blocked.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://127.0.0.1:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# -------------------------------------------------------------------
# ROUTER WIRING (match api.py behavior)
# -------------------------------------------------------------------

# Auth router (/api/auth/...)
app.include_router(auth_router, prefix="/api", tags=["auth"])

# Project Intake API
app.include_router(project_intake_router, prefix="/api", tags=["project-intake"])

# Weather + Zoning
app.include_router(weather_router, prefix="/api", tags=["weather"])
app.include_router(zoning_router, prefix="/api", tags=["zoning"])

# Projects + project docs/files
app.include_router(projects_router, prefix="/api", tags=["projects"])
app.include_router(project_documents_router, prefix="/api", tags=["project-documents"])
app.include_router(project_files_router, prefix="/api", tags=["project-files"])

# Activities
app.include_router(activity_router, prefix="/api", tags=["activities"])

# Dashboard
app.include_router(dashboard_router, prefix="/api/dashboard", tags=["dashboard"])

# Budgeting
app.include_router(budgeting_router, prefix="/api/budgeting", tags=["budgeting"])

# Calendar
app.include_router(calendar_router, prefix="/api/calendar", tags=["calendar"])

# Notifications
app.include_router(notifications_router, prefix="/api", tags=["notifications"])

# Agent / assistant routers
app.include_router(assistant_router)  # leave as-is if it defines its own prefix
app.include_router(global_assistant_router, prefix="/assistant")



# -------------------------------------------------------------------
# BASIC HEALTHCHECK
# -------------------------------------------------------------------
@app.get("/")
def root():
    return {"status": "ok", "message": "Project Pretzel API running"}

# -------------------------------------------------------------------
# Pydantic models for chat
# -------------------------------------------------------------------

class ChatRequest(BaseModel):
    message: str
    history: List[str] = []
    projectId: Optional[str] = None


# -------------------------------------------------------------------
# AUTH HELPERS (token -> current user)
# -------------------------------------------------------------------

def get_current_user(
    db: Session = Depends(get_db),
    authorization: Optional[str] = Header(default=None),
) -> models.User:
    """
    Extracts the Bearer token from the Authorization header,
    decodes it, and returns the current User from the DB.
    """
    if not authorization:
        raise HTTPException(status_code=401, detail="Missing Authorization header.")

    parts = authorization.split()
    if len(parts) != 2 or parts[0].lower() != "bearer":
        raise HTTPException(status_code=401, detail="Invalid Authorization header format.")

    token = parts[1]
    payload = decode_access_token(token)
    if not payload or "sub" not in payload:
        raise HTTPException(status_code=401, detail="Invalid or expired token.")

    try:
        user_id = UUID(payload["sub"])
    except ValueError:
        raise HTTPException(status_code=401, detail="Invalid token subject.")

    user = db.query(models.User).filter(models.User.id == user_id).first()

    if not user:
        raise HTTPException(status_code=401, detail="User not found.")
    if not user.is_active:
        raise HTTPException(status_code=403, detail="User is inactive.")

    return user


def get_current_user_optional(
    db: Session = Depends(get_db),
    authorization: Optional[str] = Header(default=None),
) -> Optional[models.User]:
    """
    Like get_current_user, but returns None if there's no valid Bearer token
    instead of raising 401/403. Useful for endpoints that can be public.
    """
    if not authorization:
        return None

    parts = authorization.split()
    if len(parts) != 2 or parts[0].lower() != "bearer":
        return None

    token = parts[1]
    payload = decode_access_token(token)
    if not payload or "sub" not in payload:
        return None

    try:
        user_id = UUID(payload["sub"])
    except ValueError:
        return None

    user = db.query(models.User).filter(models.User.id == user_id).first()

    if not user or not user.is_active:
        return None

    return user

# -------------------------------------------------------------------
# USER PROFILE + ROLES / PERMISSIONS
# (These are still defined here since they don't have their own router yet)
# -------------------------------------------------------------------

@app.get("/users/me", response_model=schemas.UserRead)
def get_current_user_profile(
    current_user: models.User = Depends(get_current_user),
):
    return current_user


@app.patch("/users/me", response_model=schemas.UserRead)
def update_current_user_profile(
    payload: schemas.UserUpdate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    """
    Update the current user's profile (email, phone, name, password, status).
    """
    if payload.email is not None:
        current_user.email = payload.email
    if payload.phone_number is not None:
        current_user.phone_number = payload.phone_number
    if payload.full_name is not None:
        current_user.full_name = payload.full_name
    if payload.company_name is not None:
        current_user.company_name = payload.company_name
    if payload.is_active is not None:
        current_user.is_active = payload.is_active
    if payload.password is not None:
        current_user.password_hash = hash_password(payload.password)

    db.add(current_user)
    db.commit()
    db.refresh(current_user)

    return current_user


@app.get("/permissions", response_model=List[schemas.PermissionRead])
def list_permissions(db: Session = Depends(get_db)):
    perms = (
        db.query(models.Permission)
        .order_by(models.Permission.category, models.Permission.key)
        .all()
    )
    return perms


@app.post("/permissions", response_model=schemas.PermissionRead)
def create_permission(
    payload: schemas.PermissionCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    existing = (
        db.query(models.Permission)
        .filter(models.Permission.key == payload.key)
        .first()
    )
    if existing:
        raise HTTPException(status_code=400, detail="Permission key already exists.")

    perm = models.Permission(
        key=payload.key,
        label=payload.label,
        category=payload.category,
        description=payload.description,
    )
    db.add(perm)
    db.commit()
    db.refresh(perm)
    return perm


@app.get("/permissions/{permission_id}", response_model=schemas.PermissionRead)
def get_permission(
    permission_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    perm = db.query(models.Permission).filter(models.Permission.id == permission_id).first()
    if not perm:
        raise HTTPException(status_code=404, detail="Permission not found.")
    return perm


@app.patch("/permissions/{permission_id}", response_model=schemas.PermissionRead)
def update_permission(
    permission_id: int,
    payload: schemas.PermissionUpdate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    perm = db.query(models.Permission).filter(models.Permission.id == permission_id).first()
    if not perm:
        raise HTTPException(status_code=404, detail="Permission not found.")

    if payload.key is not None:
        existing = (
            db.query(models.Permission)
            .filter(models.Permission.key == payload.key, models.Permission.id != permission_id)
            .first()
        )
        if existing:
            raise HTTPException(status_code=400, detail="Another permission with that key already exists.")
        perm.key = payload.key
    if payload.label is not None:
        perm.label = payload.label
    if payload.category is not None:
        perm.category = payload.category
    if payload.description is not None:
        perm.description = payload.description

    db.add(perm)
    db.commit()
    db.refresh(perm)
    return perm


@app.delete("/permissions/{permission_id}", status_code=204)
def delete_permission(
    permission_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    perm = db.query(models.Permission).filter(models.Permission.id == permission_id).first()
    if not perm:
        raise HTTPException(status_code=404, detail="Permission not found.")

    db.delete(perm)
    db.commit()
    return None


@app.get("/roles", response_model=List[schemas.RoleWithPermissionsRead])
def list_roles(db: Session = Depends(get_db)):
    project_roles = (
        db.query(models.ProjectRole)
        .order_by(models.ProjectRole.sort_order, models.ProjectRole.name)
        .all()
    )

    results: List[schemas.RoleWithPermissionsRead] = []

    for project_role in project_roles:
        perm_objs = [rp.permission for rp in project_role.permissions if rp.allowed]

        results.append(
            schemas.RoleWithPermissionsRead(
                id=project_role.id,
                key=project_role.key,
                name=project_role.name,
                description=project_role.description,
                sort_order=project_role.sort_order,
                permissions=[
                    schemas.PermissionRead.model_validate(p)
                    for p in perm_objs
                ],
            )
        )

    return results


@app.post("/roles", response_model=schemas.RoleRead)
def create_role(
    payload: schemas.RoleCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    existing = (
        db.query(models.ProjectRole)
        .filter(models.ProjectRole.key == payload.key)
        .first()
    )
    if existing:
        raise HTTPException(status_code=400, detail="Role key already exists.")

    project_role = models.ProjectRole(
        key=payload.key,
        name=payload.name,
        description=payload.description,
        sort_order=payload.sort_order,
    )
    db.add(project_role)
    db.commit()
    db.refresh(project_role)
    return project_role


@app.get("/roles/{project_role_id}", response_model=schemas.RoleWithPermissionsRead)
def get_role(
    project_role_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    project_role = db.query(models.ProjectRole).filter(models.ProjectRole.id == project_role_id).first()
    if not project_role:
        raise HTTPException(status_code=404, detail="Role not found.")

    perm_objs = [rp.permission for rp in project_role.permissions if rp.allowed]

    return schemas.RoleWithPermissionsRead(
        id=project_role.id,
        key=project_role.key,
        name=project_role.name,
        description=project_role.description,
        sort_order=project_role.sort_order,
        permissions=[
            schemas.PermissionRead.model_validate(p)
            for p in perm_objs
        ],
    )


@app.patch("/roles/{project_role_id}", response_model=schemas.RoleRead)
def update_role(
    project_role_id: int,
    payload: schemas.RoleUpdate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    project_role = db.query(models.ProjectRole).filter(models.ProjectRole.id == project_role_id).first()
    if not project_role:
        raise HTTPException(status_code=404, detail="Role not found.")

    if payload.key is not None:
        existing = (
            db.query(models.ProjectRole)
            .filter(models.ProjectRole.key == payload.key, models.ProjectRole.id != project_role_id)
            .first()
        )
        if existing:
            raise HTTPException(status_code=400, detail="Another role with that key already exists.")
        project_role.key = payload.key
    if payload.name is not None:
        project_role.name = payload.name
    if payload.description is not None:
        project_role.description = payload.description
    if payload.sort_order is not None:
        project_role.sort_order = payload.sort_order

    db.add(project_role)
    db.commit()
    db.refresh(project_role)
    return project_role


@app.delete("/roles/{project_role_id}", status_code=204)
def delete_role(
    project_role_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    project_role = db.query(models.ProjectRole).filter(models.ProjectRole.id == project_role_id).first()
    if not project_role:
        raise HTTPException(status_code=404, detail="Role not found.")

    db.delete(project_role)
    db.commit()
    return None


# -------------------------------------------------------------------
# CHAT HELPERS (LangGraph glue)
# -------------------------------------------------------------------

def append_user_turn(history: List[str], user_message: str) -> List[str]:
    new_history = list(history)
    new_history.append(f"USER: {user_message}")
    return new_history


def extract_latest_assistant_reply(messages: List[str]) -> str:
    for entry in reversed(messages):
        if entry.lower().startswith("assistant:"):
            return entry.split(":", 1)[1].strip()
    return "Sorry, I couldn't generate a response."


# -------------------------------------------------------------------
# CHAT ROUTES (non-stream + streaming)
# -------------------------------------------------------------------

@app.post("/chat")
async def chat(
    req: ChatRequest,
    db: Session = Depends(get_db),
    current_user: Optional[models.User] = Depends(get_current_user_optional),
):
    project_uuid: Optional[UUID] = None
    role_key: Optional[str] = None

    if req.projectId:
        if not current_user:
            raise HTTPException(
                status_code=401,
                detail="Authentication required to chat in a project.",
            )

        try:
            project_uuid = UUID(req.projectId)
        except ValueError:
            raise HTTPException(status_code=400, detail="Invalid projectId format.")

        project = (
            db.query(models.Project)
            .filter(models.Project.id == project_uuid)
            .first()
        )
        if not project:
            raise HTTPException(status_code=404, detail="Project not found.")

        membership_row = (
            db.query(models.ProjectMember, models.ProjectRole)
            .outerjoin(models.ProjectRole, models.ProjectMember.project_role_id == models.ProjectRole.id)
            .filter(
                models.ProjectMember.project_id == project_uuid,
                models.ProjectMember.user_id == current_user.id,
            )
            .first()
        )

        if not membership_row:
            raise HTTPException(
                status_code=403,
                detail="You are not a member of this project.",
            )

        membership, project_role = membership_row
        role_key = project_role.key if project_role else None

    messages_for_graph = append_user_turn(req.history, req.message)

    try:
        result_state = app_graph.invoke(
            {
                "messages": messages_for_graph,
                "projectId": str(project_uuid) if project_uuid else None,
                "userId": str(current_user.id) if current_user else None,
                "roleKey": role_key,
            }
        )

        updated_history: List[str] = result_state.get("messages", messages_for_graph)
        reply_text = extract_latest_assistant_reply(updated_history)

        return {
            "reply": reply_text,
            "messages": updated_history,
            "projectId": req.projectId,
            "userId": str(current_user.id) if current_user else None,
            "roleKey": role_key,
        }

    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@app.post("/chat/stream")
async def chat_stream(
    req: ChatRequest,
    db: Session = Depends(get_db),
    current_user: Optional[models.User] = Depends(get_current_user_optional),
):
    project_uuid: Optional[UUID] = None
    role_key: Optional[str] = None

    if req.projectId:
        if not current_user:
            raise HTTPException(
                status_code=401,
                detail="Authentication required to chat in a project.",
            )

        try:
            project_uuid = UUID(req.projectId)
        except ValueError:
            raise HTTPException(status_code=400, detail="Invalid projectId format.")

        project = (
            db.query(models.Project)
            .filter(models.Project.id == project_uuid)
            .first()
        )
        if not project:
            raise HTTPException(status_code=404, detail="Project not found.")

        membership_row = (
            db.query(models.ProjectMember, models.ProjectRole)
            .outerjoin(models.ProjectRole, models.ProjectMember.project_role_id == models.ProjectRole.id)
            .filter(
                models.ProjectMember.project_id == project_uuid,
                models.ProjectMember.user_id == current_user.id,
            )
            .first()
        )

        if not membership_row:
            raise HTTPException(
                status_code=403,
                detail="You are not a member of this project.",
            )

        membership, project_role = membership_row
        role_key = project_role.key if project_role else None

    messages_for_graph = append_user_turn(req.history, req.message)

    try:
        result_state = app_graph.invoke(
            {
                "messages": messages_for_graph,
                "projectId": str(project_uuid) if project_uuid else None,
                "userId": str(current_user.id) if current_user else None,
                "roleKey": role_key,
            }
        )

        updated_history: List[str] = result_state.get("messages", messages_for_graph)
        reply_text = extract_latest_assistant_reply(updated_history)

    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc

    async def text_stream():
        chunk_size = 32
        for i in range(0, len(reply_text), chunk_size):
            chunk = reply_text[i : i + chunk_size]
            yield chunk
            await asyncio.sleep(0)

    return StreamingResponse(text_stream(), media_type="text/plain; charset=utf-8")