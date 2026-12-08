import math

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.dependencies import AuthenticatedUser, require_permissions
from app.domain.enums import PermissionCode
from app.models.agent import AuditEvent
from app.schemas.common import PaginatedResponse, PaginationMeta
from app.schemas.patient import AuditEventItem
from app.services.audit_service import verify_audit_chain

router = APIRouter(prefix="/audit", tags=["Audit Logs"])


@router.get("/events", response_model=PaginatedResponse[AuditEventItem])
def list_audit_events(
    search: str = Query(default=""),
    status: str = Query(default="all"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    _current_user: AuthenticatedUser = Depends(require_permissions(PermissionCode.AUDIT_READ)),
    db: Session = Depends(get_db),
):
    filters = []
    if status != "all":
        filters.append(AuditEvent.status == status)
    if search.strip():
        term = f"%{search.strip()}%"
        filters.append(
            or_(
                AuditEvent.action.ilike(term),
                AuditEvent.actor_email.ilike(term),
                AuditEvent.resource_type.ilike(term),
            )
        )

    total = db.scalar(select(func.count(AuditEvent.id)).where(*filters)) or 0
    total_pages = max(1, math.ceil(total / page_size))
    rows = db.scalars(
        select(AuditEvent)
        .where(*filters)
        .order_by(AuditEvent.sequence_number.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()

    return PaginatedResponse(
        items=[
            AuditEventItem(
                id=e.id,
                sequence_number=e.sequence_number,
                actor_email=e.actor_email,
                actor_role=e.actor_role,
                action=e.action,
                resource_type=e.resource_type,
                resource_id=e.resource_id,
                status=e.status,
                ip_address=e.ip_address,
                details=e.details or {},
                prev_hash=e.prev_hash,
                event_hash=e.event_hash,
                created_at=e.created_at,
            )
            for e in rows
        ],
        meta=PaginationMeta(page=page, page_size=page_size, total=total, total_pages=total_pages),
        synthetic_demo=True,
    )


@router.get("/verify")
def verify_integrity(
    _current_user: AuthenticatedUser = Depends(require_permissions(PermissionCode.AUDIT_READ)),
    db: Session = Depends(get_db),
):
    return verify_audit_chain(db)
