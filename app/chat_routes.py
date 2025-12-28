# app/chat_routes.py
import asyncio
from uuid import UUID
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.deps import get_db, get_current_user_optional
from app import models
from app.graph import app_graph

router = APIRouter(prefix="/api", tags=["chat"])


class ChatRequest(BaseModel):
    message: str
    history: List[str] = []
    projectId: Optional[str] = None


def append_user_turn(history: List[str], user_message: str) -> List[str]:
    new_history = list(history)
    new_history.append(f"USER: {user_message}")
    return new_history


def extract_latest_assistant_reply(messages: List[str]) -> str:
    for entry in reversed(messages):
        if entry.lower().startswith("assistant:"):
            return entry.split(":", 1)[1].strip()
    return "Sorry, I couldn't generate a response."


@router.post("/chat")
async def chat(
    req: ChatRequest,
    db: Session = Depends(get_db),
    current_user: Optional[models.User] = Depends(get_current_user_optional),
):
    project_uuid: Optional[UUID] = None
    key: Optional[str] = None

    if req.projectId:
        if not current_user:
            raise HTTPException(status_code=401, detail="Authentication required to chat in a project.")

        try:
            project_uuid = UUID(req.projectId)
        except ValueError:
            raise HTTPException(status_code=400, detail="Invalid projectId format.")

        project = db.query(models.Project).filter(models.Project.id == project_uuid).first()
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
            raise HTTPException(status_code=403, detail="You are not a member of this project.")

        _, project_role = membership_row
        key = project_role.key if project_role else None

    messages_for_graph = append_user_turn(req.history, req.message)

    try:
        result_state = app_graph.invoke(
            {
                "messages": messages_for_graph,
                "projectId": str(project_uuid) if project_uuid else None,
                "userId": str(current_user.id) if current_user else None,
                "roleKey": key,
            }
        )
        updated_history: List[str] = result_state.get("messages", messages_for_graph)
        reply_text = extract_latest_assistant_reply(updated_history)

        return {
            "reply": reply_text,
            "messages": updated_history,
            "projectId": req.projectId,
            "userId": str(current_user.id) if current_user else None,
            "roleKey": key,
        }

    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@router.post("/chat/stream")
async def chat_stream(
    req: ChatRequest,
    db: Session = Depends(get_db),
    current_user: Optional[models.User] = Depends(get_current_user_optional),
):
    project_uuid: Optional[UUID] = None
    key: Optional[str] = None

    if req.projectId:
        if not current_user:
            raise HTTPException(status_code=401, detail="Authentication required to chat in a project.")

        try:
            project_uuid = UUID(req.projectId)
        except ValueError:
            raise HTTPException(status_code=400, detail="Invalid projectId format.")

        project = db.query(models.Project).filter(models.Project.id == project_uuid).first()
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
            raise HTTPException(status_code=403, detail="You are not a member of this project.")

        _, project_role = membership_row
        key = project_role.key if project_role else None

    messages_for_graph = append_user_turn(req.history, req.message)

    try:
        result_state = app_graph.invoke(
            {
                "messages": messages_for_graph,
                "projectId": str(project_uuid) if project_uuid else None,
                "userId": str(current_user.id) if current_user else None,
                "roleKey": key,
            }
        )
        updated_history: List[str] = result_state.get("messages", messages_for_graph)
        reply_text = extract_latest_assistant_reply(updated_history)

    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc

    async def text_stream():
        chunk_size = 32
        for i in range(0, len(reply_text), chunk_size):
            yield reply_text[i : i + chunk_size]
            await asyncio.sleep(0)

    return StreamingResponse(text_stream(), media_type="text/plain; charset=utf-8")
