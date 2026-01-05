# app/project_intake_routes.py

from __future__ import annotations

import json
from datetime import datetime
from typing import Any, Dict
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.deps import get_db
from app.models import Project, ProjectDocument
from app.schemas import ProjectIntakeCreate  # defined in schemas.py

# 🔹 All routes in this file will be prefixed with /projects
# Final paths (with api.py prefix) look like:
#   /api/projects/{project_id}/intake
router = APIRouter(prefix="/projects", tags=["project-intake"])


# ---------- RESPONSE / REQUEST MODELS ----------

class ProjectIntakeRead(BaseModel):
    project_id: UUID
    document_id: UUID
    title: str
    content: dict
    created_at: datetime


class ProjectIntakePatch(BaseModel):
    """
    Partial update payload.

    Example:
    {
      "patch": {
        "project_name_final": "New name",
        "notes": "Add HOA constraint",
        "address": { "city": "Woodstock" }
      }
    }
    """
    patch: Dict[str, Any]


# ---------- HELPERS ----------

def _deep_merge(base: Dict[str, Any], patch: Dict[str, Any]) -> Dict[str, Any]:
    """
    Recursively merge `patch` into `base`.
    - If value is a dict in both, merge recursively.
    - Otherwise, overwrite base[key] with patch[key].
    """
    for key, value in patch.items():
        if key in base and isinstance(base[key], dict) and isinstance(value, dict):
            base[key] = _deep_merge(base[key], value)
        else:
            base[key] = value
    return base


def _parse_json_safely(value: Any) -> Dict[str, Any]:
    """
    Parse a JSON string into a dict.
    Returns {} if value is None, invalid JSON, or not a dict.
    """
    if not value:
        return {}
    if isinstance(value, dict):
        return value
    if not isinstance(value, str):
        return {}

    try:
        parsed = json.loads(value)
    except json.JSONDecodeError:
        return {}

    return parsed if isinstance(parsed, dict) else {}


# ---------- ROUTES ----------

@router.post("/{project_id}/intake")
def save_project_intake(
    project_id: UUID,
    payload: ProjectIntakeCreate,
    db: Session = Depends(get_db),
):
    """
    Save a single JSON "Project Intake" document for this project.
    This is what will later be fed into the project's RAG.

    NOTE:
    ProjectDocument model does NOT have `title` or `content`.
    It has:
      - file_name
      - storage_key
      - mime_type
      - size_bytes
      - is_rag_enabled
      - created_by_id
      - created_at

    This route stores the intake JSON as a "document record" (metadata) only.
    If you want to persist the intake JSON itself, add a dedicated table/model
    (e.g., project_intakes) or add a `content_json` / `content_text` column to
    ProjectDocument and migrate.
    """
    project = db.query(Project).filter(Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")

    # Convert intake payload to JSON text (useful for later storage/ingestion)
    content_str = json.dumps(payload.model_dump(), indent=2)

    # Persist ONLY metadata fields that exist on ProjectDocument.
    # We store the intake JSON in `storage_key` as a placeholder reference to where
    # the JSON would live (e.g. GCS/R2). This keeps the DB insert valid and unblocks the 500.
    # Replace this with your real upload flow when ready.
    doc = ProjectDocument(
        project_id=project_id,
        file_name="Project Intake.json",
        storage_key=f"intake/{project_id}/project-intake.json",
        mime_type="application/json",
        size_bytes=len(content_str.encode("utf-8")),
        is_rag_enabled=True,
        created_by_id=project.created_by_id,
    )

    db.add(doc)
    db.commit()
    db.refresh(doc)

    return {"status": "ok", "document_id": str(doc.id)}


@router.get("/{project_id}/intake", response_model=ProjectIntakeRead)
def get_project_intake(
    project_id: UUID,
    db: Session = Depends(get_db),
):
    """
    Fetch the latest "Project Intake" document for this project.

    Since ProjectDocument does not store JSON content, this endpoint returns `{}` for content.
    Once you add a dedicated intake storage mechanism (table or content column),
    you can return the real payload here.
    """
    project = db.query(Project).filter(Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")

    doc = (
        db.query(ProjectDocument)
        .filter(
            ProjectDocument.project_id == project_id,
            ProjectDocument.file_name == "Project Intake.json",
        )
        .order_by(ProjectDocument.created_at.desc())
        .first()
    )

    if not doc:
        raise HTTPException(status_code=404, detail="Project intake not found")

    # ProjectDocument has no `content`; return empty dict for now.
    # If you later store content in DB, parse it with _parse_json_safely.
    content_dict: Dict[str, Any] = {}

    return ProjectIntakeRead(
        project_id=project_id,
        document_id=doc.id,
        title="Project Intake",
        content=content_dict,
        created_at=doc.created_at,
    )


@router.patch("/{project_id}/intake", response_model=ProjectIntakeRead)
def patch_project_intake(
    project_id: UUID,
    payload: ProjectIntakePatch,
    db: Session = Depends(get_db),
):
    """
    Apply a partial JSON patch to the existing intake document.

    IMPORTANT:
    ProjectDocument does not store JSON content, so we cannot patch persisted content.
    This endpoint currently:
      - Finds the latest intake "document record" (metadata)
      - Returns the merged JSON (computed in-memory) but does not persist it.

    To persist patches, add:
      - a `project_intakes` table (recommended), OR
      - a `content_text` / `content_json` column on ProjectDocument + migration, OR
      - store JSON in object storage (GCS/R2) and read/write it using storage_key.
    """
    project = db.query(Project).filter(Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")

    doc = (
        db.query(ProjectDocument)
        .filter(
            ProjectDocument.project_id == project_id,
            ProjectDocument.file_name == "Project Intake.json",
        )
        .order_by(ProjectDocument.created_at.desc())
        .first()
    )

    if not doc:
        raise HTTPException(status_code=404, detail="Project intake not found")

    # No stored JSON in ProjectDocument; start from empty.
    existing_content: Dict[str, Any] = {}

    if not isinstance(existing_content, dict):
        existing_content = {}

    merged = _deep_merge(existing_content, payload.patch)

    return ProjectIntakeRead(
        project_id=project_id,
        document_id=doc.id,
        title="Project Intake",
        content=merged,
        created_at=doc.created_at,
    )
