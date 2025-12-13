# app/services/storage/gcs.py
from __future__ import annotations

from datetime import timedelta
from typing import BinaryIO, Optional
import uuid

from google.cloud import storage  # type: ignore

from app.services.storage.base import StorageService


class GCSStorageService:
    def __init__(self, bucket_name: str):
        # uses GOOGLE_APPLICATION_CREDENTIALS or default creds
        self.client = storage.Client()
        self.bucket = self.client.bucket(bucket_name)

    def upload_file(
        self,
        *,
        fileobj: BinaryIO,
        content_type: str,
        destination: Optional[str] = None,
    ) -> str:
        key = destination or f"uploads/{uuid.uuid4().hex}"
        blob = self.bucket.blob(key)
        blob.upload_from_file(fileobj, content_type=content_type)
        return key

    def delete_file(self, key: str) -> None:
        blob = self.bucket.blob(key)
        if blob.exists():
            blob.delete()


    def generate_file_url(self, key: str, *, expires_in_seconds: int = 3600) -> str:
        blob = self.bucket.blob(key)
        return blob.generate_signed_url(expiration=timedelta(seconds=expires_in_seconds))
