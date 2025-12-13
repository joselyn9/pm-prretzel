# app/config.py
from functools import lru_cache
from typing import Optional

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    # === Core app / DB ===
    database_url: str = Field(
        default="postgresql+psycopg2://postgres:password@localhost:5432/project_pretzel",
        alias="DATABASE_URL",
    )

    # === Auth / JWT ===
    jwt_secret: str = Field(..., alias="JWT_SECRET")
    access_token_expire_minutes: int = Field(
        default=43200, alias="ACCESS_TOKEN_EXPIRE_MINUTES"
    )

    # === OpenAI / LLM ===
    openai_api_key: str = Field(..., alias="OPENAI_API_KEY")
    openai_model: str = Field(default="gpt-4.1-mini", alias="OPENAI_MODEL")
    
    # Storage configuration
    STORAGE_BACKEND: str = "LOCAL"  # or "GCS" for Google Cloud Storage
    LOCAL_STORAGE_PATH: str = "./uploads"  # where to store files locally

    # === Google OAuth ===
    google_client_id: Optional[str] = Field(default=None, alias="GOOGLE_CLIENT_ID")
    google_client_secret: Optional[str] = Field(
        default=None, alias="GOOGLE_CLIENT_SECRET"
    )

    # === Storage (GCS) ===
    gcs_bucket_name: Optional[str] = Field(default=None, alias="GCS_BUCKET_NAME")
    gcs_credentials_path: Optional[str] = Field(
        default=None, alias="GCS_CREDENTIALS_PATH"
    )

    # Pydantic v2 config
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",  # <--- IMPORTANT: don't blow up on extra env vars
    )


@lru_cache
def get_settings() -> Settings:
    """Cached settings instance."""
    return Settings()


settings = get_settings()
