import hashlib
import json
import uuid
from datetime import datetime, timezone
from typing import Any

from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.models.agent import AuditEvent

GENESIS_HASH = "0" * 64
SENSITIVE_KEYS = {"password", "hashed_password", "token", "secret", "api_key", "authorization"}


def _sanitize_details(details: dict[str, Any] | None) -> dict[str, Any]:
    if not details:
        return {}
    cleaned: dict[str, Any] = {}
    for k, v in details.items():
        if k.lower() in SENSITIVE_KEYS:
            cleaned[k] = "[REDACTED]"
        elif isinstance(v, dict):
            cleaned[k] = _sanitize_details(v)
        else:
            cleaned[k] = v
    return cleaned


def compute_event_hash(
    sequence_number: int,
    prev_hash: str,
    actor_email: str,
    action: str,
    resource_type: str,
    resource_id: str,
    status: str,
    details: dict[str, Any],
    created_at: datetime,
) -> str:
    ts = created_at if created_at.tzinfo is not None else created_at.replace(tzinfo=timezone.utc)
    canonical = json.dumps(
        {
            "seq": sequence_number,
            "prev_hash": prev_hash,
            "actor_email": actor_email,
            "action": action,
            "resource_type": resource_type,
            "resource_id": resource_id,
            "status": status,
            "details": details,
            "created_at": ts.astimezone(timezone.utc).isoformat(),
        },
        sort_keys=True,
        separators=(",", ":"),
        default=str,
    )
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def record_audit_event(
    db: Session,
    *,
    action: str,
    resource_type: str,
    resource_id: str = "",
    actor_user_id: uuid.UUID | None = None,
    actor_email: str = "system",
    actor_role: str = "system",
    status: str = "success",
    ip_address: str = "",
    details: dict[str, Any] | None = None,
    commit: bool = True,
) -> AuditEvent:
    """Append a tamper-evident hash-chained audit event."""
    last_event = db.scalar(
        select(AuditEvent).order_by(desc(AuditEvent.sequence_number)).limit(1)
    )
    next_seq = (last_event.sequence_number + 1) if last_event else 1
    prev_hash = last_event.event_hash if last_event else GENESIS_HASH
    now = datetime.now(timezone.utc)
    clean_details = _sanitize_details(details)
    event_hash = compute_event_hash(
        sequence_number=next_seq,
        prev_hash=prev_hash,
        actor_email=actor_email,
        action=action,
        resource_type=resource_type,
        resource_id=str(resource_id),
        status=status,
        details=clean_details,
        created_at=now,
    )
    event = AuditEvent(
        sequence_number=next_seq,
        actor_user_id=actor_user_id,
        actor_email=actor_email,
        actor_role=actor_role,
        action=action,
        resource_type=resource_type,
        resource_id=str(resource_id),
        status=status,
        ip_address=ip_address,
        details=clean_details,
        prev_hash=prev_hash,
        event_hash=event_hash,
        created_at=now,
    )
    db.add(event)
    if commit:
        db.commit()
        db.refresh(event)
    return event


def verify_audit_chain(db: Session) -> dict[str, Any]:
    """Verify hash-chain integrity across all audit events."""
    events = db.scalars(select(AuditEvent).order_by(AuditEvent.sequence_number.asc())).all()
    expected_prev = GENESIS_HASH
    for ev in events:
        if ev.prev_hash != expected_prev:
            return {
                "valid": False,
                "checked_count": len(events),
                "broken_at_sequence": ev.sequence_number,
                "reason": "prev_hash mismatch",
            }
        recomputed = compute_event_hash(
            sequence_number=ev.sequence_number,
            prev_hash=ev.prev_hash,
            actor_email=ev.actor_email,
            action=ev.action,
            resource_type=ev.resource_type,
            resource_id=ev.resource_id,
            status=ev.status,
            details=ev.details or {},
            created_at=ev.created_at,
        )
        if ev.event_hash != recomputed:
            return {
                "valid": False,
                "checked_count": len(events),
                "broken_at_sequence": ev.sequence_number,
                "reason": "event_hash tamper detected",
            }
        expected_prev = ev.event_hash
    return {"valid": True, "checked_count": len(events), "broken_at_sequence": None}
