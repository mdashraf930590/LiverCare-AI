from functools import lru_cache
import os
from pathlib import Path
from typing import Literal

from pydantic import Field, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


def _is_vercel() -> bool:
    return bool(os.environ.get("VERCEL") or os.environ.get("VERCEL_ENV"))


class Settings(BaseSettings):
    """Centralised environment-based application configuration."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_NAME: str = "LiverCare AI"
    APP_ENV: Literal["development", "staging", "production", "test"] = "development"
    DEBUG: bool = True
    API_V1_PREFIX: str = "/api/v1"

    SECRET_KEY: str = Field(
        default="dev-only-change-in-production-livercare-ai-secret-key-2026"
    )
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 120
    REFRESH_TOKEN_EXPIRE_MINUTES: int = 1440
    CORS_ORIGINS: list[str] = Field(
        default=["http://localhost:5173", "http://127.0.0.1:5173"]
    )

    DATABASE_URL: str = "sqlite:///./livercare_dev.db"

    QDRANT_URL: str = ""
    QDRANT_LOCAL_PATH: str = "./qdrant_local_data"
    QDRANT_COLLECTION: str = "livercare_knowledge"

    REDIS_URL: str = ""

    LLM_PROVIDER: Literal["mock", "openai_compatible", "ollama"] = "mock"
    LLM_MODEL: str = "livercare-clinical-mock-v1"
    LLM_API_KEY: str = ""
    LLM_BASE_URL: str = ""
    EMBEDDING_PROVIDER: str = "hash_bow_hybrid"
    EMBEDDING_DIM: int = 384
    ALLOW_EXTERNAL_LLM_PHI: bool = False

    UPLOAD_DIR: str = "./storage/uploads"
    MAX_UPLOAD_MB: int = 20
    ALLOWED_UPLOAD_EXTENSIONS: list[str] = Field(
        default=[".pdf", ".png", ".jpg", ".jpeg", ".txt", ".md"]
    )

    RATE_LIMIT_REQUESTS_PER_MINUTE: int = 180
    DATA_RETENTION_DAYS: int = 2555  # 7 years clinical default

    @model_validator(mode="after")
    def adapt_serverless_paths(self):
        # Pick up Vercel/Neon Postgres env vars if provisioned
        pg_url = os.environ.get("POSTGRES_URL") or os.environ.get("DATABASE_URL")
        if pg_url and pg_url.startswith("postgres://"):
            pg_url = pg_url.replace("postgres://", "postgresql+psycopg://", 1)
        elif pg_url and pg_url.startswith("postgresql://") and "+psycopg" not in pg_url:
            pg_url = pg_url.replace("postgresql://", "postgresql+psycopg://", 1)
        if pg_url:
            self.DATABASE_URL = pg_url

        if _is_vercel():
            if self.DATABASE_URL == "sqlite:///./livercare_dev.db":
                self.DATABASE_URL = "sqlite:////tmp/livercare_vercel.db"
            if self.UPLOAD_DIR == "./storage/uploads":
                self.UPLOAD_DIR = "/tmp/livercare_uploads"
            if self.QDRANT_LOCAL_PATH == "./qdrant_local_data":
                self.QDRANT_LOCAL_PATH = "/tmp/qdrant_local_data"
        return self

    @field_validator("CORS_ORIGINS", mode="before")
    @classmethod
    def parse_cors(cls, value: str | list[str]) -> list[str]:
        if isinstance(value, str):
            return [item.strip() for item in value.split(",") if item.strip()]
        return value

    @property
    def upload_path(self) -> Path:
        path = Path(self.UPLOAD_DIR)
        path.mkdir(parents=True, exist_ok=True)
        return path


@lru_cache
def get_settings() -> Settings:
    return Settings()
