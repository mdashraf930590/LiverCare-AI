import math
import uuid

from fastapi import APIRouter, Depends, File, Form, Query, Request, UploadFile
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.dependencies import (
    AuthenticatedUser,
    get_client_ip,
    is_deidentified_only,
    require_permissions,
)
from app.domain.enums import PermissionCode
from app.domain.exceptions import ForbiddenError, NotFoundError
from app.models.document import Document, DocumentChunk
from app.schemas.common import PaginatedResponse, PaginationMeta, StatusMessage
from app.schemas.documents import (
    DocumentChunkItem,
    DocumentSummary,
    RagQueryRequest,
    RagQueryResponse,
)
from app.services.audit_service import record_audit_event
from app.services.document_service import ingest_document
from app.services.rag_service import query_knowledge_base, reindex_all_documents

router = APIRouter(tags=["Documents & RAG Knowledge Base"])


def _serialize_doc(doc: Document) -> DocumentSummary:
    return DocumentSummary(
        id=doc.id,
        patient_id=doc.patient_id,
        title=doc.title,
        filename=doc.filename,
        content_type=doc.content_type,
        file_size_bytes=doc.file_size_bytes,
        sha256_hash=doc.sha256_hash,
        category=doc.category,
        department=doc.department,
        version=doc.version,
        access_roles=doc.access_roles or [],
        is_deidentified=doc.is_deidentified,
        ocr_applied=doc.ocr_applied,
        ingestion_status=doc.ingestion_status,
        page_count=doc.page_count,
        summary_text=doc.summary_text,
        created_at=doc.created_at,
    )


@router.get("/documents", response_model=PaginatedResponse[DocumentSummary])
def list_documents(
    search: str = Query(default=""),
    category: str = Query(default="all"),
    department: str = Query(default="all"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=15, ge=1, le=100),
    current_user: AuthenticatedUser = Depends(require_permissions(PermissionCode.DOCUMENTS_READ)),
    db: Session = Depends(get_db),
):
    deidentified_only = is_deidentified_only(current_user)
    filters = []
    if deidentified_only:
        filters.append(Document.is_deidentified.is_(True))
    if category != "all":
        filters.append(Document.category == category)
    if department != "all":
        filters.append(Document.department == department)
    if search.strip():
        term = f"%{search.strip()}%"
        filters.append(or_(Document.title.ilike(term), Document.filename.ilike(term), Document.summary_text.ilike(term)))

    all_matching = db.scalars(select(Document).where(*filters).order_by(Document.created_at.desc())).all()
    # Enforce per-document role ACL
    authorized = [
        d for d in all_matching if not d.access_roles or current_user.role_name in d.access_roles
    ]
    total = len(authorized)
    total_pages = max(1, math.ceil(total / page_size))
    slice_items = authorized[(page - 1) * page_size : page * page_size]

    return PaginatedResponse(
        items=[_serialize_doc(d) for d in slice_items],
        meta=PaginationMeta(page=page, page_size=page_size, total=total, total_pages=total_pages),
        synthetic_demo=True,
    )


@router.post("/documents/upload", response_model=DocumentSummary, status_code=201)
async def upload_document(
    request: Request,
    file: UploadFile = File(...),
    title: str = Form(...),
    category: str = Form(default="sop"),
    department: str = Form(default="hepatology"),
    patient_id: str | None = Form(default=None),
    is_deidentified: bool = Form(default=True),
    current_user: AuthenticatedUser = Depends(require_permissions(PermissionCode.DOCUMENTS_WRITE)),
    db: Session = Depends(get_db),
):
    raw_bytes = await file.read()
    patient_uuid = uuid.UUID(patient_id) if patient_id else None
    doc = ingest_document(
        db,
        filename=file.filename or "upload.txt",
        content_type=file.content_type or "application/octet-stream",
        raw_bytes=raw_bytes,
        title=title.strip(),
        category=category,
        department=department,
        uploaded_by_id=current_user.id,
        patient_id=patient_uuid,
        is_deidentified=is_deidentified,
    )
    record_audit_event(
        db,
        action="DOCUMENT_INGESTED",
        resource_type="document",
        resource_id=str(doc.id),
        actor_user_id=current_user.id,
        actor_email=current_user.email,
        actor_role=current_user.role_name,
        ip_address=get_client_ip(request),
        details={"filename": doc.filename, "ocr_applied": doc.ocr_applied, "category": category},
    )
    return _serialize_doc(doc)


@router.get("/documents/{document_id}/chunks", response_model=list[DocumentChunkItem])
def get_document_chunks(
    document_id: uuid.UUID,
    current_user: AuthenticatedUser = Depends(require_permissions(PermissionCode.DOCUMENTS_READ)),
    db: Session = Depends(get_db),
):
    doc = db.scalar(select(Document).where(Document.id == document_id))
    if not doc:
        raise NotFoundError("Document not found.")
    if doc.access_roles and current_user.role_name not in doc.access_roles:
        raise ForbiddenError("Your role cannot access this document.")
    if is_deidentified_only(current_user) and not doc.is_deidentified:
        raise ForbiddenError("Identifiable patient documents are restricted in researcher mode.")
    chunks = db.scalars(
        select(DocumentChunk)
        .where(DocumentChunk.document_id == document_id)
        .order_by(DocumentChunk.chunk_index.asc())
    ).all()
    return [
        DocumentChunkItem(
            id=c.id,
            chunk_index=c.chunk_index,
            page_number=c.page_number,
            section_title=c.section_title,
            content=c.content,
            token_estimate=c.token_estimate,
        )
        for c in chunks
    ]


@router.post("/knowledge/query", response_model=RagQueryResponse)
def search_knowledge(
    payload: RagQueryRequest,
    request: Request,
    current_user: AuthenticatedUser = Depends(require_permissions(PermissionCode.KNOWLEDGE_READ)),
    db: Session = Depends(get_db),
):
    res = query_knowledge_base(
        db,
        query=payload.query,
        user_role=current_user.role_name,
        require_deidentified=is_deidentified_only(current_user),
        department=payload.department,
        category=payload.category,
        top_k=payload.top_k,
    )
    record_audit_event(
        db,
        action="KNOWLEDGE_BASE_QUERIED",
        resource_type="rag_knowledge",
        actor_user_id=current_user.id,
        actor_email=current_user.email,
        actor_role=current_user.role_name,
        ip_address=get_client_ip(request),
        details={"retrieval_count": res.retrieval_count, "insufficient_evidence": res.insufficient_evidence},
    )
    return res


@router.post("/knowledge/reindex", response_model=StatusMessage)
def reindex_knowledge(
    current_user: AuthenticatedUser = Depends(require_permissions(PermissionCode.KNOWLEDGE_WRITE)),
    db: Session = Depends(get_db),
):
    indexed = reindex_all_documents(db)
    return StatusMessage(status="ok", message=f"Re-indexed {indexed} chunks into Qdrant.")
