# app/services/storage/base.py
from __future__ import annotations

from typing import Protocol, BinaryIO, Optional, runtime_checkable
from pathlib import Path
import uuid

from app.config import settings


@runtime_checkable
class StorageService(Protocol):
    def upload_file(
        self,
        *,
        fileobj: BinaryIO,
        content_type: str,
        destination: Optional[str] = None,
    ) -> str:
        """Store bytes, return storage key/path."""
        ...

    def delete_file(self, key: str) -> None:
        ...

    def generate_file_url(self, key: str, *, expires_in_seconds: int = 3600) -> str:
        """Return a URL the frontend can use to download/view the file."""
        ...


class LocalDiskStorageService:
    """
    Simple dev implementation that writes to the local filesystem.
    """

    def __init__(self, base_path: str | Path | None = None):
        base_path = base_path or settings.LOCAL_STORAGE_PATH
        self.base_path = Path(base_path)
        self.base_path.mkdir(parents=True, exist_ok=True)

    def upload_file(
        self,
        *,
        fileobj: BinaryIO,
        content_type: str,
        destination: Optional[str] = None,
    ) -> str:
        key = destination or f"uploads/{uuid.uuid4().hex}"
        full_path = self.base_path / key
        full_path.parent.mkdir(parents=True, exist_ok=True)

        with open(full_path, "wb") as out:
            out.write(fileobj.read())

        return key

    def delete_file(self, key: str) -> None:
        full_path = self.base_path / key
        if full_path.exists():
            full_path.unlink()

    def generate_file_url(self, key: str, *, expires_in_seconds: int = 3600) -> str:
        # later you can serve /files/{key} via StaticFiles or a download route
        return f"/files/{key}"
