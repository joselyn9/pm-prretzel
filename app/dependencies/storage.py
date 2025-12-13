# app/dependencies/storage.py

from functools import lru_cache

from app.config import settings
from app.services.storage import (
    StorageService,
    LocalDiskStorageService,
    GCSStorageService,
)


@lru_cache
def _build_storage_service() -> StorageService:
    """
    Build a singleton StorageService based on config.

    LOCAL  -> LocalDiskStorageService (writes to disk)
    GCS    -> GCSStorageService (Google Cloud Storage)
    """
    backend = (settings.STORAGE_BACKEND or "LOCAL").upper()

    if backend == "GCS":
        if not settings.GCS_BUCKET_NAME:
            raise RuntimeError(
                "STORAGE_BACKEND=GCS but GCS_BUCKET_NAME is not configured."
            )
        return GCSStorageService(bucket_name=settings.GCS_BUCKET_NAME)

    # Default: local dev
    return LocalDiskStorageService(base_path=settings.LOCAL_STORAGE_PATH)


def get_storage_service() -> StorageService:
    """
    FastAPI dependency wrapper so you can do:

        storage: StorageService = Depends(get_storage_service)
    """
    return _build_storage_service()
