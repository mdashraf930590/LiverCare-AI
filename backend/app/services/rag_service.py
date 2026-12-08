import hashlib
import math
import re
import uuid
from typing import Any

from qdrant_client import QdrantClient
from qdrant_client.models import Distance, FieldCondition, Filter, MatchAny, MatchValue, PointStruct, VectorParams
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security_guards import scan_for_prompt_injection
from app.models.document import Document, DocumentChunk
from app.schemas.documents import RagCitation, RagQueryResponse

TOKEN_RE = re.compile(r"[a-zA-Z0-9_\u0900-\u097F]{2,}")


class EmbeddingProvider:
    """Configurable embedding abstraction with deterministic local hybrid embeddings."""

    def __init__(self, dim: int = 384):
        self.dim = dim

    def embed(self, text: str) -> list[float]:
        vec = [0.0] * self.dim
        tokens = TOKEN_RE.findall(text.lower())
        if not tokens:
            vec[0] = 1.0
            return vec
        for tok in tokens:
            h = int(hashlib.blake2b(tok.encode("utf-8"), digest_size=8).hexdigest(), 16)
            idx = h % self.dim
            sign = 1.0 if ((h >> 8) & 1) == 0 else -1.0
            vec[idx] += sign * 1.0
            # character trigram boost for clinical term fuzziness
            if len(tok) >= 4:
                for i in range(len(tok) - 2):
                    tri = tok[i : i + 3]
                    th = int(hashlib.blake2b(tri.encode("utf-8"), digest_size=4).hexdigest(), 16)
                    vec[th % self.dim] += 0.35
        norm = math.sqrt(sum(v * v for v in vec)) or 1.0
        return [v / norm for v in vec]


class QdrantKnowledgeStore:
    """Manages Qdrant vector collection (remote server or embedded local disk/memory)."""

    def __init__(self):
        settings = get_settings()
        self.collection_name = settings.QDRANT_COLLECTION
        self.dim = settings.EMBEDDING_DIM
        self.embedder = EmbeddingProvider(dim=self.dim)
        if settings.QDRANT_URL:
            self.client = QdrantClient(url=settings.QDRANT_URL)
        elif settings.APP_ENV == "test" or settings.QDRANT_LOCAL_PATH.startswith("/tmp"):
            self.client = QdrantClient(":memory:")
        else:
            self.client = QdrantClient(path=settings.QDRANT_LOCAL_PATH)
        self._ensure_collection()

    def _ensure_collection(self) -> None:
        collections = {c.name for c in self.client.get_collections().collections}
        if self.collection_name not in collections:
            self.client.create_collection(
                collection_name=self.collection_name,
                vectors_config=VectorParams(size=self.dim, distance=Distance.COSINE),
            )

    def upsert_document_chunks(self, doc: Document, chunks: list[DocumentChunk]) -> int:
        if not chunks:
            return 0
        points: list[PointStruct] = []
        for ch in chunks:
            point_id = ch.qdrant_point_id or str(uuid.uuid4())
            ch.qdrant_point_id = point_id
            vector = self.embedder.embed(f"{doc.title}\n{ch.section_title}\n{ch.content}")
            points.append(
                PointStruct(
                    id=point_id,
                    vector=vector,
                    payload={
                        "document_id": str(doc.id),
                        "chunk_id": str(ch.id),
                        "document_title": doc.title,
                        "filename": doc.filename,
                        "category": doc.category,
                        "department": doc.department,
                        "version": doc.version,
                        "page_number": ch.page_number,
                        "section_title": ch.section_title,
                        "content": ch.content,
                        "access_roles": doc.access_roles or [],
                        "is_deidentified": doc.is_deidentified,
                    },
                )
            )
        self.client.upsert(collection_name=self.collection_name, points=points)
        return len(points)

    def search(
        self,
        *,
        query: str,
        user_role: str,
        require_deidentified: bool,
        department: str = "all",
        category: str = "all",
        top_k: int = 5,
    ) -> list[dict[str, Any]]:
        query_vec = self.embedder.embed(query)
        must_conditions: list[Any] = [
            FieldCondition(key="access_roles", match=MatchAny(any=[user_role]))
        ]
        if require_deidentified:
            must_conditions.append(FieldCondition(key="is_deidentified", match=MatchValue(value=True)))
        if department != "all":
            must_conditions.append(FieldCondition(key="department", match=MatchValue(value=department)))
        if category != "all":
            must_conditions.append(FieldCondition(key="category", match=MatchValue(value=category)))

        q_filter = Filter(must=must_conditions)
        response = self.client.query_points(
            collection_name=self.collection_name,
            query=query_vec,
            query_filter=q_filter,
            limit=max(top_k * 2, 8),
            with_payload=True,
        )

        query_tokens = set(TOKEN_RE.findall(query.lower()))
        reranked: list[dict[str, Any]] = []
        for hit in response.points:
            payload = hit.payload or {}
            text_lower = f"{payload.get('document_title', '')} {payload.get('content', '')}".lower()
            text_tokens = set(TOKEN_RE.findall(text_lower))
            lexical_overlap = (
                len(query_tokens & text_tokens) / max(1, len(query_tokens))
                if query_tokens
                else 0.0
            )
            hybrid_score = round((0.65 * float(hit.score)) + (0.35 * lexical_overlap), 4)
            reranked.append(
                {
                    "score": hybrid_score,
                    "vector_score": float(hit.score),
                    "lexical_score": lexical_overlap,
                    "payload": payload,
                }
            )
        reranked.sort(key=lambda x: x["score"], reverse=True)
        return reranked[:top_k]


_store_instance: QdrantKnowledgeStore | None = None


def get_knowledge_store() -> QdrantKnowledgeStore:
    global _store_instance
    if _store_instance is None:
        _store_instance = QdrantKnowledgeStore()
    return _store_instance


def reindex_all_documents(db: Session) -> int:
    store = get_knowledge_store()
    docs = db.scalars(select(Document)).all()
    total_points = 0
    for doc in docs:
        chunks = db.scalars(
            select(DocumentChunk)
            .where(DocumentChunk.document_id == doc.id)
            .order_by(DocumentChunk.chunk_index.asc())
        ).all()
        total_points += store.upsert_document_chunks(doc, list(chunks))
    db.commit()
    return total_points


def query_knowledge_base(
    db: Session,
    *,
    query: str,
    user_role: str,
    require_deidentified: bool,
    department: str = "all",
    category: str = "all",
    top_k: int = 5,
    model_used: str = "livercare-rag-grounded",
) -> RagQueryResponse:
    scan_for_prompt_injection(query)
    store = get_knowledge_store()

    # Ensure indexed documents exist in Qdrant (handles fresh memory store in tests/restarts)
    count_res = store.client.count(collection_name=store.collection_name)
    if count_res.count == 0:
        reindex_all_documents(db)

    hits = store.search(
        query=query,
        user_role=user_role,
        require_deidentified=require_deidentified,
        department=department,
        category=category,
        top_k=top_k,
    )

    # Filter weak irrelevant hits
    strong_hits = [h for h in hits if h["score"] >= 0.16]
    if not strong_hits:
        return RagQueryResponse(
            query=query,
            answer=(
                "Insufficient supporting evidence found in the authorised hospital knowledge base "
                "for your query. No clinical facts or references were fabricated. Please verify "
                "institutional SOPs or consult the attending hepatologist."
            ),
            insufficient_evidence=True,
            citations=[],
            retrieval_count=0,
            model_used=model_used,
        )

    citations: list[RagCitation] = []
    synthesized_lines: list[str] = []
    for idx, hit in enumerate(strong_hits, start=1):
        p = hit["payload"]
        doc_uuid = p.get("document_id", "")
        # Citation verification against SQL Document table
        verified = False
        try:
            verified = (
                db.scalar(select(Document.id).where(Document.id == uuid.UUID(doc_uuid)))
                is not None
            )
        except Exception:
            verified = False
        excerpt = str(p.get("content", "")).strip()
        if len(excerpt) > 320:
            excerpt = excerpt[:317] + "..."
        citations.append(
            RagCitation(
                document_id=doc_uuid,
                document_title=str(p.get("document_title", "Hospital Document")),
                filename=str(p.get("filename", "")),
                category=str(p.get("category", "sop")),
                department=str(p.get("department", "hepatology")),
                version=int(p.get("version", 1)),
                page_number=int(p.get("page_number", 1)),
                excerpt=excerpt,
                relevance_score=float(hit["score"]),
                verified=verified,
            )
        )
        synthesized_lines.append(
            f"[{idx}] {p.get('document_title')} (p. {p.get('page_number', 1)}): {excerpt}"
        )

    answer = (
        "Grounded Knowledge Synthesis (Source-Cited from Hospital Repository):\n\n"
        + "\n\n".join(synthesized_lines)
        + "\n\nNote: Retrieved passages are advisory institutional references; final clinical decisions remain with the treating clinician."
    )
    return RagQueryResponse(
        query=query,
        answer=answer,
        insufficient_evidence=False,
        citations=citations,
        retrieval_count=len(citations),
        model_used=model_used,
    )
