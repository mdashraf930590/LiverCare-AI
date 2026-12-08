from datetime import datetime, timezone
import uuid

from fastapi import APIRouter, Depends, Query, Request
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.dependencies import AuthenticatedUser, get_client_ip, require_permissions
from app.domain.enums import ApprovalStatus, PermissionCode
from app.domain.exceptions import ConflictError, NotFoundError, ValidationError
from app.models import ApprovalRequest, FollowUpTask, Patient
from app.services.audit_service import record_audit_event

router = APIRouter(prefix="/approvals", tags=["Human Approval & Governance Centre"])


class ApprovalDecisionRequest(BaseModel):
    decision: str  # "approve" or "reject"
    modified_output: dict | None = None
    reviewer_notes: str = Field(default="", max_length=1500)


@router.get("")
def list_approvals(
    status: str = Query(default="all"),
    _current_user: AuthenticatedUser = Depends(require_permissions(PermissionCode.APPROVALS_READ)),
    db: Session = Depends(get_db),
):
    q = select(ApprovalRequest)
    if status != "all":
        q = q.where(ApprovalRequest.status == status)
    rows = db.scalars(q.order_by(ApprovalRequest.created_at.desc())).all()
    patients = {p.id: p for p in db.scalars(select(Patient)).all()}
    return {
        "items": [
            {
                "id": str(r.id),
                "patient_id": str(r.patient_id) if r.patient_id else None,
                "patient_mrn": patients[r.patient_id].mrn if r.patient_id in patients else None,
                "patient_name": patients[r.patient_id].full_name if r.patient_id in patients else None,
                "agent_name": r.agent_name,
                "category": r.category,
                "title": r.title,
                "original_request": r.original_request,
                "generated_output": r.generated_output,
                "modified_output": r.modified_output,
                "target_action": r.target_action,
                "status": r.status,
                "reviewer_notes": r.reviewer_notes,
                "decided_at": r.decided_at.isoformat() if r.decided_at else None,
                "resulting_changes": r.resulting_changes,
                "created_at": r.created_at.isoformat(),
            }
            for r in rows
        ]
    }


@router.post("/{approval_id}/decide")
def decide_approval(
    approval_id: uuid.UUID,
    payload: ApprovalDecisionRequest,
    request: Request,
    current_user: AuthenticatedUser = Depends(require_permissions(PermissionCode.APPROVALS_DECIDE)),
    db: Session = Depends(get_db),
):
    req_row = db.scalar(select(ApprovalRequest).where(ApprovalRequest.id == approval_id))
    if not req_row:
        raise NotFoundError("Approval request not found.")
    if req_row.status != ApprovalStatus.PENDING.value:
        raise ConflictError(f"Approval request already finalized with status '{req_row.status}'.")

    decision = payload.decision.lower().strip()
    if decision not in {"approve", "reject"}:
        raise ValidationError("Decision must be 'approve' or 'reject'.")

    now = datetime.now(timezone.utc)
    req_row.approver_id = current_user.id
    req_row.decided_at = now
    req_row.reviewer_notes = payload.reviewer_notes
    if payload.modified_output is not None:
        req_row.modified_output = payload.modified_output

    resulting: dict = {"action": req_row.target_action, "executed": False}
    if decision == "reject":
        req_row.status = ApprovalStatus.REJECTED.value
    else:
        effective_payload = payload.modified_output if payload.modified_output is not None else req_row.generated_output
        # Execute state mutation for linked follow-up tasks when applicable
        if req_row.target_action == "approve_followup_task" and effective_payload.get("follow_up_task_id"):
            try:
                task_uuid = uuid.UUID(str(effective_payload["follow_up_task_id"]))
                task = db.scalar(select(FollowUpTask).where(FollowUpTask.id == task_uuid))
                if task:
                    task.approved_by_clinician = True
                    if effective_payload.get("instructions_en"):
                        task.instructions_en = str(effective_payload["instructions_en"])
                    if effective_payload.get("instructions_hi"):
                        task.instructions_hi = str(effective_payload["instructions_hi"])
                    resulting = {
                        "action": "approve_followup_task",
                        "executed": True,
                        "follow_up_task_id": str(task.id),
                        "approved_by_clinician": True,
                    }
            except Exception:
                pass
        else:
            resulting = {
                "action": req_row.target_action,
                "executed": True,
                "published_by": current_user.full_name,
            }
        req_row.status = ApprovalStatus.EXECUTED.value
        req_row.resulting_changes = resulting

    db.commit()
    db.refresh(req_row)

    record_audit_event(
        db,
        action=f"APPROVAL_{decision.upper()}D",
        resource_type="approval_request",
        resource_id=str(req_row.id),
        actor_user_id=current_user.id,
        actor_email=current_user.email,
        actor_role=current_user.role_name,
        ip_address=get_client_ip(request),
        details={
            "category": req_row.category,
            "agent_name": req_row.agent_name,
            "modified_by_reviewer": payload.modified_output is not None,
            "resulting_changes": req_row.resulting_changes,
        },
    )
    return {
        "id": str(req_row.id),
        "status": req_row.status,
        "decided_at": req_row.decided_at.isoformat() if req_row.decided_at else None,
        "resulting_changes": req_row.resulting_changes,
    }
