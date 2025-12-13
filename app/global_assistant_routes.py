# app/global_assistant_routes.py
import os
from typing import List, Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy.orm import Session
from langchain_openai import ChatOpenAI

from app import models, deps
from app.schemas import LanguageCode
from app.graph import app_graph, ChatState  # same graph.py as before

router = APIRouter(
    tags=["assistant"],
)


# ---------- Schema ----------

class GlobalAssistantRequest(BaseModel):
    message: str
    # Optional array of project IDs the UI wants to focus on.
    # If empty/None, we'll auto-load all projects the user belongs to.
    project_ids: Optional[List[UUID]] = None


class GlobalAssistantResponse(BaseModel):
    reply: str


class TranslationRequest(BaseModel):
    text: str
    target_language: Optional[LanguageCode] = None


class TranslationResponse(BaseModel):
    translated_text: str
    target_language: LanguageCode
    detected_source_language: Optional[str] = None


LANGUAGE_LABELS = {
    LanguageCode.ENGLISH: "English",
    LanguageCode.MANDARIN: "Mandarin Chinese",
    LanguageCode.JAPANESE: "Japanese",
    LanguageCode.GERMAN: "German",
    LanguageCode.KOREAN: "Korean",
    LanguageCode.SPANISH: "Spanish",
    LanguageCode.FRENCH: "French",
    LanguageCode.RUSSIAN: "Russian",
    LanguageCode.ARABIC: "Arabic",
}

translator_llm = ChatOpenAI(
    model=os.getenv("OPENAI_MODEL", "gpt-4o-mini"),
    temperature=0.0,
)


# ---------- Helper: load user's projects ----------

def get_user_projects(
    db: Session,
    user_id: UUID,
    project_ids: Optional[List[UUID]] = None,
) -> List[models.Project]:
    q = (
        db.query(models.Project)
        .join(models.ProjectMember, models.ProjectMember.project_id == models.Project.id)
        .filter(models.ProjectMember.user_id == user_id)
    )

    if project_ids:
        q = q.filter(models.Project.id.in_(project_ids))

    # You can tweak this limit as needed
    return q.order_by(models.Project.created_at.desc()).limit(25).all()


def format_project_portfolio(projects: List[models.Project]) -> str:
    """
    Turn a list of projects into a short text block the LLM can use.
    """
    if not projects:
        return "The user currently has no active projects in the system."

    lines = []
    for p in projects:
        parts = [f"Name: {p.name}"]
        if p.status:
            parts.append(f"Status: {p.status}")
        if p.city and p.state:
            parts.append(f"Location: {p.city}, {p.state}")
        elif p.city:
            parts.append(f"Location: {p.city}")
        line = " | ".join(parts)
        lines.append(f"- {line}")

    return "Here is the user's current project portfolio:\n" + "\n".join(lines)


# ---------- Route: Global (company/portfolio) assistant ----------

@router.post("/chat", response_model=GlobalAssistantResponse)
async def global_assistant_chat(
    payload: GlobalAssistantRequest,
    db: Session = Depends(deps.get_db),
    current_user: models.User = Depends(deps.get_current_user),
):
    """
    Company & Project Copilot (global assistant).

    - Not tied to a *single* project.
    - Accepts an array of project_ids (optional).
    - If no project_ids provided, uses all projects the user is a member of.
    - Can answer portfolio-wide questions like:
        - "Show me my projects"
        - "Where are my biggest schedule risks?"
        - "Summarize my portfolio this week"
    """

    user_id = current_user.id

    # Load relevant projects (filtered by project_ids if provided)
    projects = get_user_projects(db, user_id=user_id, project_ids=payload.project_ids)
    portfolio_text = format_project_portfolio(projects)

    user_msg = payload.message.strip()
    if not user_msg:
        raise HTTPException(status_code=400, detail="Message cannot be empty.")

    lower_msg = user_msg.lower()

    # --- 1) Hard-coded portfolio answer for "show me my projects" type questions ---
    portfolio_keywords = [
        "my projects",
        "show me my projects",
        "what projects do i have",
        "project list",
        "portfolio summary",
    ]
    if any(k in lower_msg for k in portfolio_keywords):
        # Deterministic answer using the DB, no LLM hallucination.
        reply = portfolio_text
        return GlobalAssistantResponse(reply=reply)

    # --- 2) General AI answer using LangGraph, enriched with portfolio context ---

    # We'll reuse your graph/app_graph, but without a specific projectId.
    # We stuff the portfolio summary into the user's "message" so the Assistant
    # can reason about multiple projects if needed.
    enriched_question = (
        "You are a company & project portfolio AI copilot.\n"
        "You help the user reason across ALL of their projects and priorities.\n\n"
        f"{portfolio_text}\n\n"
        f"User's request:\n{user_msg}"
    )

    state: ChatState = {
        "messages": [f"USER: {enriched_question}"],
        "projectId": None,               # no single active project
        "userId": str(user_id),
        "roleKey": None,                 # can extend later if you want a global role
    }

    try:
        result_state: ChatState = app_graph.invoke(state)
    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=f"Global assistant error: {e}",
        )

    if not result_state["messages"]:
        raise HTTPException(
            status_code=500,
            detail="Global assistant returned empty message history.",
        )

    last_raw = result_state["messages"][-1]
    lower = last_raw.lower()

    if lower.startswith("assistant:"):
        ai_text = last_raw[10:].strip()
    else:
        ai_text = last_raw.strip()

    return GlobalAssistantResponse(reply=ai_text)


@router.post("/translate", response_model=TranslationResponse)
async def translate_text(
    payload: TranslationRequest,
    current_user: models.User = Depends(deps.get_current_user),
):
    """
    Translate arbitrary text (e.g., chat messages) into the user's preferred language.
    If target_language is omitted, we fall back to the user's profile preference, then English.
    """
    target_language = (
        payload.target_language
        or getattr(current_user, "preferred_language", None)
        or LanguageCode.ENGLISH
    )

    target_label = LANGUAGE_LABELS.get(target_language, "English")

    try:
        response = translator_llm.invoke(
            f"Translate the following text to {target_label}. "
            "Preserve tone and meaning. Return only the translated text, no preamble:\n\n"
            f"Text:\n{payload.text}"
        )
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Translation failed: {exc}",
        ) from exc

    translated = response.content.strip() if hasattr(response, "content") else str(response)

    return TranslationResponse(
        translated_text=translated,
        target_language=target_language,
        detected_source_language=None,
    )
