import hashlib
import io
import uuid
from pathlib import Path

import fitz  # PyMuPDF
from PIL import Image
import pytesseract
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security_guards import scan_for_prompt_injection, validate_upload_file
from app.domain.enums import RoleName
from app.domain.exceptions import ConflictError
from app.models.document import Document, DocumentChunk
from app.services.rag_service import get_knowledge_store


def _chunk_page_text(text: str, page_number: int, section_title: str, max_words: int = 160) -> list[dict]:
    words = text.split()
    if not words:
        return []
    chunks: list[dict] = []
    stride = max(40, max_words - 25)
    idx = 0
    while idx < len(words):
        window = words[idx : idx + max_words]
        chunk_text = " ".join(window).strip()
        if chunk_text:
            chunks.append(
                {
                    "page_number": page_number,
                    "section_title": section_title,
                    "content": chunk_text,
                    "token_estimate": len(window),
                }
            )
        if idx + max_words >= len(words):
            break
        idx += stride
    return chunks


def extract_text_and_ocr(raw_bytes: bytes, ext: str, title: str) -> tuple[list[dict], bool, int]:
    """Extract per-page text via PyMuPDF, falling back to Tesseract OCR for scanned PDFs/images."""
    ocr_used = False
    pages_chunks: list[dict] = []
    page_count = 1

    if ext == ".pdf":
        doc = fitz.open(stream=raw_bytes, filetype="pdf")
        page_count = max(1, len(doc))
        for page_idx, page in enumerate(doc, start=1):
            text = (page.get_text("text") or "").strip()
            if len(text) < 40:
                # Scanned page -> rasterize and run Tesseract OCR
                try:
                    pix = page.get_pixmap(dpi=200)
                    img = Image.open(io.BytesIO(pix.tobytes("png")))
                    ocr_text = (pytesseract.image_to_string(img) or "").strip()
                    if ocr_text:
                        text = ocr_text
                        ocr_used = True
                except Exception:
                    pass
            if text:
                pages_chunks.extend(_chunk_page_text(text, page_idx, title))
        doc.close()
    elif ext in {".png", ".jpg", ".jpeg"}:
        img = Image.open(io.BytesIO(raw_bytes))
        ocr_used = True
        text = (pytesseract.image_to_string(img) or "").strip()
        if text:
            pages_chunks.extend(_chunk_page_text(text, 1, title))
    else:
        text = raw_bytes.decode("utf-8", errors="replace").strip()
        if text:
            pages_chunks.extend(_chunk_page_text(text, 1, title))

    return pages_chunks, ocr_used, page_count


def ingest_document(
    db: Session,
    *,
    filename: str,
    content_type: str,
    raw_bytes: bytes,
    title: str,
    category: str,
    department: str,
    uploaded_by_id: uuid.UUID,
    patient_id: uuid.UUID | None = None,
    is_deidentified: bool = True,
    access_roles: list[str] | None = None,
) -> Document:
    settings = get_settings()
    clean_name = validate_upload_file(filename, len(raw_bytes), raw_bytes[:16])
    sha256_hash = hashlib.sha256(raw_bytes).hexdigest()

    existing = db.scalar(select(Document).where(Document.sha256_hash == sha256_hash))
    if existing:
        raise ConflictError(
            f"Duplicate document detected (matches '{existing.title}', SHA-256 {sha256_hash[:12]})."
        )

    ext = Path(clean_name).suffix.lower()
    raw_chunks, ocr_used, page_count = extract_text_and_ocr(raw_bytes, ext, title)

    combined_text = "\n".join(c["content"] for c in raw_chunks)
    scan_for_prompt_injection(combined_text)

    if not raw_chunks:
        raw_chunks = [
            {
                "page_number": 1,
                "section_title": title,
                "content": f"Uploaded document '{clean_name}' ({category}) with no extractable text layer.",
                "token_estimate": 10,
            }
        ]

    # Save file securely to upload storage
    stored_filename = f"{uuid.uuid4()}_{clean_name}"
    storage_file = settings.upload_path / stored_filename
    storage_file.write_bytes(raw_bytes)

    summary = (combined_text[:400] + "...") if len(combined_text) > 400 else combined_text
    if not summary:
        summary = f"Document {clean_name} ingested ({page_count} page(s))."

    if access_roles is None:
        if patient_id is not None and not is_deidentified:
            access_roles = [
                r.value
                for r in RoleName
                if r != RoleName.RESEARCHER
            ]
        else:
            access_roles = [r.value for r in RoleName]

    doc = Document(
        patient_id=patient_id,
        uploaded_by_id=uploaded_by_id,
        title=title,
        filename=clean_name,
        content_type=content_type or "application/octet-stream",
        file_size_bytes=len(raw_bytes),
        sha256_hash=sha256_hash,
        storage_path=str(storage_file),
        category=category,
        department=department,
        version=1,
        access_roles=access_roles,
        is_deidentified=is_deidentified,
        ocr_applied=ocr_used,
        ingestion_status="indexed",
        page_count=page_count,
        summary_text=summary,
    )
    db.add(doc)
    db.flush()

    chunk_models: list[DocumentChunk] = []
    for idx, ch in enumerate(raw_chunks):
        cm = DocumentChunk(
            document_id=doc.id,
            chunk_index=idx,
            page_number=ch["page_number"],
            section_title=ch["section_title"],
            content=ch["content"],
            token_estimate=ch["token_estimate"],
        )
        db.add(cm)
        chunk_models.append(cm)
    db.flush()

    # Vector index into Qdrant
    get_knowledge_store().upsert_document_chunks(doc, chunk_models)
    db.commit()
    db.refresh(doc)
    return doc
