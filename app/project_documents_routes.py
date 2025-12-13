from fastapi import APIRouter, UploadFile, File, Depends, HTTPException
from sqlalchemy.orm import Session
from uuid import UUID
from app.deps import get_db, get_current_user
from app.dependencies.storage import get_storage_service
from app.services.storage import StorageService
from app import models

router = APIRouter(prefix="/projects/{project_id}/documents", tags=["project-documents"])


@router.post("/upload")
async def upload_document(
    project_id: UUID,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    user=Depends(get_current_user),
    storage: StorageService = Depends(get_storage_service),
):
    # Generate a stable key
    storage_key = f"projects/{project_id}/uploads/{file.filename}"

    # Upload to GCS via StorageService
    url = storage.upload_file(
        key=storage_key,
        file_obj=file.file,
        content_type=file.content_type or "application/octet-stream",
    )

    # Save in DB
    doc = models.ProjectDocument(
        project_id=project_id,
        file_name=file.filename,
        storage_key=storage_key,
        mime_type=file.content_type or "application/octet-stream",
        size_bytes=None,  # could read from file.file if needed
        created_by_id=user.id,
    )

    db.add(doc)
    db.commit()
    db.refresh(doc)

    return {
        "id": doc.id,
        "file_name": doc.file_name,
        "mime_type": doc.mime_type,
        "url": url,
        "is_rag_enabled": doc.is_rag_enabled,
        "created_at": doc.created_at,
    }

@router.get("/")
def list_documents(
    project_id: UUID,
    db: Session = Depends(get_db),
    storage: StorageService = Depends(get_storage_service),
):
    docs = (
        db.query(models.ProjectDocument)
        .filter(models.ProjectDocument.project_id == project_id)
        .order_by(models.ProjectDocument.created_at.desc())
        .all()
    )

    result = []
    for d in docs:
        url = storage.get_file_url(d.storage_key)
        result.append(
            {
                "id": d.id,
                "project_id": d.project_id,
                "file_name": d.file_name,
                "mime_type": d.mime_type,
                "url": url,
                "size_bytes": d.size_bytes,
                "is_rag_enabled": d.is_rag_enabled,
                "created_at": d.created_at,
                "uploaded_by_name": getattr(d.created_by, "full_name", None),
            }
        )

    return result


@router.delete("/{doc_id}")
def delete_document(
    project_id: UUID,
    doc_id: UUID,
    db: Session = Depends(get_db),
    storage: StorageService = Depends(get_storage_service),
):
    doc = db.query(models.ProjectDocument).filter(
        models.ProjectDocument.id == doc_id,
        models.ProjectDocument.project_id == project_id,
    ).first()

    if not doc:
        raise HTTPException(404, "Document not found")

    # Delete from storage
    storage.delete_file(doc.storage_key)

    # Delete DB entry
    db.delete(doc)
    db.commit()

    return {"status": "deleted", "id": doc_id}
