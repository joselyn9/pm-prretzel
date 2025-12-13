# app/project_files_routes.py

from __future__ import annotations

from typing import List, Optional
from uuid import UUID

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from sqlalchemy.orm import Session

from app.deps import get_db, get_current_user
from app.dependencies.storage import get_storage_service
from app.services.storage import StorageService
from app import models, schemas

router = APIRouter(prefix="/projects/{project_id}/files", tags=["project_files"])


def _to_project_document_read(
    doc: models.ProjectDocument,
    storage: StorageService,
) -> schemas.ProjectDocumentRead:
    file_url = storage.generate_file_url(doc.storage_key)

    uploaded_by_name: Optional[str] = None
    if doc.created_by is not None:
        uploaded_by_name = getattr(doc.created_by, "full_name", None) or doc.created_by.email

    return schemas.ProjectDocumentRead(
        id=doc.id,
        project_id=doc.project_id,
        file_name=doc.file_name,
        mime_type=doc.mime_type,
        size_bytes=doc.size_bytes,
        is_rag_enabled=doc.is_rag_enabled,
        created_at=doc.created_at,
        url=file_url,
        uploaded_by_name=uploaded_by_name,
    )


@router.get("", response_model=List[schemas.ProjectDocumentRead])
def list_project_files(
    project_id: UUID,
    db: Session = Depends(get_db),
    storage: StorageService = Depends(get_storage_service),
    current_user: models.User = Depends(get_current_user),
):
    try:
        print(f"🔍 DEBUG: Fetching files for project {project_id}")
        
        project = db.query(models.Project).filter(models.Project.id == project_id).first()
        if not project:
            raise HTTPException(status_code=404, detail="Project not found.")

        print(f"🔍 DEBUG: Project found: {project.name}")
        
        docs = (
            db.query(models.ProjectDocument)
            .filter(models.ProjectDocument.project_id == project_id)
            .order_by(models.ProjectDocument.created_at.desc())
            .all()
        )
        
        print(f"🔍 DEBUG: Found {len(docs)} documents")
        
        result = []
        for d in docs:
            print(f"🔍 DEBUG: Processing document {d.id}: {d.file_name}")
            doc_read = _to_project_document_read(d, storage)
            print(f"🔍 DEBUG: Converted to schema: {doc_read}")
            result.append(doc_read)
        
        print(f"🔍 DEBUG: Returning {len(result)} documents")
        return result
        
    except HTTPException:
        raise
    except Exception as e:
        print(f"❌ ERROR in list_project_files: {type(e).__name__}: {str(e)}")
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Internal error: {str(e)}")


@router.post("", response_model=schemas.ProjectDocumentRead, status_code=status.HTTP_201_CREATED)
async def upload_project_file(
    project_id: UUID,
    file: UploadFile = File(...),
    is_rag_enabled: bool = Form(False),
    db: Session = Depends(get_db),
    storage: StorageService = Depends(get_storage_service),
    current_user: models.User = Depends(get_current_user),
):
    project = db.query(models.Project).filter(models.Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found.")

    if not file.filename:
        raise HTTPException(status_code=400, detail="Missing file name.")

    content_type = file.content_type or "application/octet-stream"

    storage_key = storage.upload_file(
        fileobj=file.file,
        content_type=content_type,
    )

    doc = models.ProjectDocument(
        project_id=project_id,
        file_name=file.filename,
        storage_key=storage_key,
        mime_type=content_type,
        size_bytes=getattr(file, "size", None),
        is_rag_enabled=is_rag_enabled,
        created_by_id=current_user.id,
    )

    db.add(doc)
    db.commit()
    db.refresh(doc)

    return _to_project_document_read(doc, storage)


@router.delete("/{document_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_project_file(
    project_id: UUID,
    document_id: UUID,
    db: Session = Depends(get_db),
    storage: StorageService = Depends(get_storage_service),
    current_user: models.User = Depends(get_current_user),
):
    doc = (
        db.query(models.ProjectDocument)
        .filter(
            models.ProjectDocument.id == document_id,
            models.ProjectDocument.project_id == project_id,
        )
        .first()
    )
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found.")

    try:
        storage.delete_file(doc.storage_key)
    except Exception:
        pass

    db.delete(doc)
    db.commit()
    return None
