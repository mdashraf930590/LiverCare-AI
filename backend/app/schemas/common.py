from datetime import datetime, timezone
from typing import Generic, TypeVar

from pydantic import BaseModel, Field

T = TypeVar("T")


class PaginationMeta(BaseModel):
    page: int = 1
    page_size: int = 20
    total: int = 0
    total_pages: int = 1


class PaginatedResponse(BaseModel, Generic[T]):
    items: list[T]
    meta: PaginationMeta
    synthetic_demo: bool = True


class StatusMessage(BaseModel):
    status: str = "ok"
    message: str
    timestamp: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
