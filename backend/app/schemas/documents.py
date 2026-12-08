import uuid
from datetime import datetime

from pydantic import BaseModel, Field


class DocumentSummary(BaseModel):
    id: uuid.UUID
    patient_id: uuid.UUID | None
    title: str
    filename: str
    content_type: str
    file_size_bytes: int
    sha256_hash: str
    category: str
    department: str
    version: int
    access_roles: list[str]
    is_deidentified: bool
    ocr_applied: bool
    ingestion_status: str
    page_count: int
    summary_text: str
    created_at: datetime


class DocumentChunkItem(BaseModel):
    id: uuid.UUID
    chunk_index: int
    page_number: int
    section_title: str
    content: str
    token_estimate: int


class RagCitation(BaseModel):
    document_id: str
    document_title: str
    filename: str
    category: str
    department: str
    version: int
    page_number: int
    excerpt: str
    relevance_score: float
    verified: bool = True


class RagQueryRequest(BaseModel):
    query: str = Field(min_length=2, max_length=1000)
    department: str = "all"
    category: str = "all"
    top_k: int = Field(default=5, ge=1, le=12)


class RagQueryResponse(BaseModel):
    query: str
    answer: str
    insufficient_evidence: bool
    citations: list[RagCitation]
    retrieval_count: int
    model_used: str
