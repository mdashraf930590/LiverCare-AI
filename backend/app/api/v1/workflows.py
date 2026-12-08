from collections import Counter
from datetime import datetime, timedelta, timezone
from pathlib import Path
import re
import uuid

from fastapi import APIRouter, Depends, File, Form, Query, Request, UploadFile
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.dependencies import (
    AuthenticatedUser,
    get_client_ip,
    is_deidentified_only,
    require_permissions,
)
from app.core.security_guards import scan_for_prompt_injection, validate_upload_file
from app.domain.enums import AgentType, ApprovalCategory, PermissionCode, RoleName
from app.domain.exceptions import ConflictError, NotFoundError
from app.models import (
    Appointment,
    ApprovalRequest,
    BiopsyReport,
    EndoscopyReport,
    FollowUpTask,
    Notification,
    Patient,
    TransplantEvaluation,
)
from app.schemas.workflows import (
    AppointmentCreateRequest,
    AppointmentUpdateRequest,
    BiopsyUpdateRequest,
    EndoscopyCreateRequest,
    EndoscopyUpdateRequest,
    FollowUpCreateRequest,
    FollowUpEscalateRequest,
    TransplantUpdateRequest,
)
from app.services.audit_service import record_audit_event
from app.services.document_service import extract_text_and_ocr

router = APIRouter(tags=["Clinical Workflows"])


def _patient_label_map(db: Session, deidentified: bool) -> dict[uuid.UUID, dict]:
    pts = db.scalars(select(Patient)).all()
    return {
        p.id: {
            "mrn": p.deidentified_code if deidentified else p.mrn,
            "name": f"Subject {p.deidentified_code}" if deidentified else p.full_name,
            "meld_na": p.meld_na_score,
            "child_pugh": p.child_pugh_class,
        }
        for p in pts
    }


# ---------------------------------------------------------------------------
# 1. LIVER TRANSPLANT WORKFLOW
# ---------------------------------------------------------------------------
@router.get("/transplant/evaluations")
def list_transplant_evaluations(
    phase: str = Query(default="all"),
    current_user: AuthenticatedUser = Depends(require_permissions(PermissionCode.TRANSPLANT_READ)),
    db: Session = Depends(get_db),
):
    q = select(TransplantEvaluation)
    if phase != "all":
        q = q.where(TransplantEvaluation.phase == phase)
    rows = db.scalars(q.order_by(TransplantEvaluation.updated_at.desc())).all()
    pt_map = _patient_label_map(db, is_deidentified_only(current_user))
    return {
        "guardrail_notice": "Transplant evaluation tracking only. Organ allocation and eligibility determinations remain strictly with the Liver Transplant MDT Board.",
        "items": [
            {
                "id": str(r.id),
                "patient_id": str(r.patient_id),
                "patient": pt_map.get(r.patient_id, {}),
                "evaluation_code": r.evaluation_code,
                "phase": r.phase,
                "donor_pathway": r.donor_pathway,
                "meld_na_at_eval": r.meld_na_at_eval,
                "mdt_review_status": r.mdt_review_status,
                "coordinator_name": r.coordinator_name,
                "investigations_checklist": r.investigations_checklist,
                "specialist_clearances": r.specialist_clearances,
                "missing_documents": r.missing_documents,
                "coordinator_tasks": r.coordinator_tasks,
                "notes": r.notes,
                "next_review_at": r.next_review_at.isoformat() if r.next_review_at else None,
            }
            for r in rows
        ],
    }


@router.patch("/transplant/evaluations/{eval_id}")
def update_transplant_evaluation(
    eval_id: uuid.UUID,
    payload: TransplantUpdateRequest,
    request: Request,
    current_user: AuthenticatedUser = Depends(require_permissions(PermissionCode.TRANSPLANT_WRITE)),
    db: Session = Depends(get_db),
):
    ev = db.scalar(select(TransplantEvaluation).where(TransplantEvaluation.id == eval_id))
    if not ev:
        raise NotFoundError("Transplant evaluation not found.")
    for field in [
        "phase",
        "mdt_review_status",
        "investigations_checklist",
        "specialist_clearances",
        "missing_documents",
        "coordinator_tasks",
        "notes",
    ]:
        val = getattr(payload, field)
        if val is not None:
            setattr(ev, field, val)
    db.commit()
    db.refresh(ev)
    record_audit_event(
        db,
        action="TRANSPLANT_EVALUATION_UPDATED",
        resource_type="transplant_evaluation",
        resource_id=str(ev.id),
        actor_user_id=current_user.id,
        actor_email=current_user.email,
        actor_role=current_user.role_name,
        ip_address=get_client_ip(request),
        details={"phase": ev.phase, "mdt_review_status": ev.mdt_review_status},
    )
    return {"status": "ok", "id": str(ev.id), "phase": ev.phase, "mdt_review_status": ev.mdt_review_status}


# ---------------------------------------------------------------------------
# 2. BIOPSY INTELLIGENCE
# ---------------------------------------------------------------------------
@router.get("/biopsy/reports")
def list_biopsy_reports(
    status: str = Query(default="all"),
    current_user: AuthenticatedUser = Depends(require_permissions(PermissionCode.BIOPSY_READ)),
    db: Session = Depends(get_db),
):
    q = select(BiopsyReport)
    if status != "all":
        q = q.where(BiopsyReport.status == status)
    rows = db.scalars(q.order_by(BiopsyReport.biopsy_date.desc())).all()
    pt_map = _patient_label_map(db, is_deidentified_only(current_user))
    return {
        "items": [
            {
                "id": str(b.id),
                "patient_id": str(b.patient_id),
                "patient": pt_map.get(b.patient_id, {}),
                "accession_number": b.accession_number,
                "biopsy_date": b.biopsy_date.isoformat(),
                "specimen_site": b.specimen_site,
                "fibrosis_stage": b.fibrosis_stage,
                "inflammation_grade": b.inflammation_grade,
                "steatosis_grade": b.steatosis_grade,
                "histopathology_summary": b.histopathology_summary,
                "structured_observations": b.structured_observations,
                "ocr_confidence": b.ocr_confidence,
                "wsi_ready_metadata": b.wsi_ready_metadata,
                "pathologist": b.pathologist,
                "status": b.status,
            }
            for b in rows
        ]
    }


def _extract_histopathology_fields(text: str) -> dict:
    fib = re.search(r"\b(F[0-4])\b", text, re.IGNORECASE)
    act = re.search(r"\b(A[0-3])\b", text, re.IGNORECASE)
    ste = re.search(r"\b(S[0-3])\b", text, re.IGNORECASE)
    tracts = re.search(r"(\d{1,2})\s+portal\s+tracts?", text, re.IGNORECASE)
    return {
        "fibrosis_stage": f"{fib.group(1).upper()} (Extracted)" if fib else "Pending Review",
        "inflammation_grade": f"{act.group(1).upper()} (Extracted)" if act else "Pending Review",
        "steatosis_grade": f"{ste.group(1).upper()} (Extracted)" if ste else "Not Specified",
        "portal_tracts": int(tracts.group(1)) if tracts else None,
    }


@router.post("/biopsy/ingest", status_code=201)
async def ingest_biopsy_report(
    request: Request,
    patient_id: uuid.UUID = Form(...),
    specimen_site: str = Form(default="Liver Parenchyma"),
    file: UploadFile = File(...),
    current_user: AuthenticatedUser = Depends(require_permissions(PermissionCode.BIOPSY_WRITE)),
    db: Session = Depends(get_db),
):
    patient = db.scalar(select(Patient).where(Patient.id == patient_id))
    if not patient:
        raise NotFoundError("Patient not found.")

    raw = await file.read()
    clean_name = validate_upload_file(file.filename or "biopsy.pdf", len(raw), raw[:16])
    ext = Path(clean_name).suffix.lower()
    chunks, ocr_used, _pages = extract_text_and_ocr(raw, ext, f"Biopsy {clean_name}")
    full_text = "\n".join(c["content"] for c in chunks).strip()
    scan_for_prompt_injection(full_text)

    parsed = _extract_histopathology_fields(full_text)
    acc = f"BX-2026-{uuid.uuid4().hex[:4].upper()}"
    report = BiopsyReport(
        patient_id=patient.id,
        accession_number=acc,
        biopsy_date=datetime.now(timezone.utc),
        specimen_site=specimen_site,
        fibrosis_stage=parsed["fibrosis_stage"],
        inflammation_grade=parsed["inflammation_grade"],
        steatosis_grade=parsed["steatosis_grade"],
        histopathology_summary=full_text[:1200] or f"Ingested from {clean_name}",
        structured_observations={
            "portal_tracts": parsed["portal_tracts"],
            "ocr_applied": ocr_used,
            "source_file": clean_name,
        },
        ocr_confidence=0.92 if ocr_used else 0.99,
        wsi_ready_metadata={"scanner_compatible": True, "dicom_wsi_status": "ready_for_linking"},
        pathologist=current_user.full_name,
        status="pending",
    )
    db.add(report)
    db.commit()
    db.refresh(report)

    record_audit_event(
        db,
        action="BIOPSY_REPORT_INGESTED",
        resource_type="biopsy_report",
        resource_id=str(report.id),
        actor_user_id=current_user.id,
        actor_email=current_user.email,
        actor_role=current_user.role_name,
        ip_address=get_client_ip(request),
        details={"accession": acc, "ocr_applied": ocr_used},
    )
    return {"id": str(report.id), "accession_number": acc, "fibrosis_stage": report.fibrosis_stage, "status": report.status}


@router.patch("/biopsy/reports/{report_id}")
def update_biopsy_report(
    report_id: uuid.UUID,
    payload: BiopsyUpdateRequest,
    request: Request,
    current_user: AuthenticatedUser = Depends(require_permissions(PermissionCode.BIOPSY_WRITE)),
    db: Session = Depends(get_db),
):
    rep = db.scalar(select(BiopsyReport).where(BiopsyReport.id == report_id))
    if not rep:
        raise NotFoundError("Biopsy report not found.")
    for field in ["fibrosis_stage", "inflammation_grade", "steatosis_grade", "histopathology_summary", "status"]:
        val = getattr(payload, field)
        if val is not None:
            setattr(rep, field, val)
    db.commit()
    record_audit_event(
        db,
        action="BIOPSY_REPORT_UPDATED",
        resource_type="biopsy_report",
        resource_id=str(rep.id),
        actor_user_id=current_user.id,
        actor_email=current_user.email,
        actor_role=current_user.role_name,
        ip_address=get_client_ip(request),
        details={"status": rep.status, "fibrosis_stage": rep.fibrosis_stage},
    )
    return {"status": "ok", "id": str(rep.id)}


# ---------------------------------------------------------------------------
# 3. ENDOSCOPY WORKFLOW
# ---------------------------------------------------------------------------
@router.get("/endoscopy/procedures")
def list_endoscopy_procedures(
    status: str = Query(default="all"),
    current_user: AuthenticatedUser = Depends(require_permissions(PermissionCode.ENDOSCOPY_READ)),
    db: Session = Depends(get_db),
):
    q = select(EndoscopyReport)
    if status != "all":
        q = q.where(EndoscopyReport.status == status)
    rows = db.scalars(q.order_by(EndoscopyReport.procedure_date.desc())).all()
    pt_map = _patient_label_map(db, is_deidentified_only(current_user))
    return {
        "items": [
            {
                "id": str(e.id),
                "patient_id": str(e.patient_id),
                "patient": pt_map.get(e.patient_id, {}),
                "procedure_code": e.procedure_code,
                "procedure_type": e.procedure_type,
                "procedure_date": e.procedure_date.isoformat(),
                "prep_status": e.prep_status,
                "consent_signed": e.consent_signed,
                "findings": e.findings,
                "interventions": e.interventions,
                "variceal_grade": e.variceal_grade,
                "endoscopist": e.endoscopist,
                "follow_up_recommendation": e.follow_up_recommendation,
                "media_ready_metadata": e.media_ready_metadata,
                "status": e.status,
            }
            for e in rows
        ]
    }


@router.post("/endoscopy/procedures", status_code=201)
def create_endoscopy_procedure(
    payload: EndoscopyCreateRequest,
    request: Request,
    current_user: AuthenticatedUser = Depends(require_permissions(PermissionCode.ENDOSCOPY_WRITE)),
    db: Session = Depends(get_db),
):
    if not db.scalar(select(Patient.id).where(Patient.id == payload.patient_id)):
        raise NotFoundError("Patient not found.")
    code = f"ENDO-2026-{uuid.uuid4().hex[:4].upper()}"
    proc = EndoscopyReport(
        patient_id=payload.patient_id,
        procedure_code=code,
        procedure_type=payload.procedure_type,
        procedure_date=payload.procedure_date,
        prep_status=payload.prep_status,
        consent_signed=payload.consent_signed,
        endoscopist=payload.endoscopist,
        follow_up_recommendation=payload.follow_up_recommendation,
        media_ready_metadata={"video_capture_compatible": True},
        status="scheduled",
    )
    db.add(proc)
    db.commit()
    db.refresh(proc)
    record_audit_event(
        db,
        action="ENDOSCOPY_SCHEDULED",
        resource_type="endoscopy_report",
        resource_id=str(proc.id),
        actor_user_id=current_user.id,
        actor_email=current_user.email,
        actor_role=current_user.role_name,
        ip_address=get_client_ip(request),
        details={"procedure_code": code, "procedure_type": proc.procedure_type},
    )
    return {"id": str(proc.id), "procedure_code": code, "status": proc.status}


@router.patch("/endoscopy/procedures/{proc_id}")
def update_endoscopy_procedure(
    proc_id: uuid.UUID,
    payload: EndoscopyUpdateRequest,
    request: Request,
    current_user: AuthenticatedUser = Depends(require_permissions(PermissionCode.ENDOSCOPY_WRITE)),
    db: Session = Depends(get_db),
):
    proc = db.scalar(select(EndoscopyReport).where(EndoscopyReport.id == proc_id))
    if not proc:
        raise NotFoundError("Endoscopy procedure not found.")
    for field in [
        "prep_status",
        "consent_signed",
        "findings",
        "interventions",
        "variceal_grade",
        "status",
        "follow_up_recommendation",
    ]:
        val = getattr(payload, field)
        if val is not None:
            setattr(proc, field, val)
    db.commit()
    record_audit_event(
        db,
        action="ENDOSCOPY_UPDATED",
        resource_type="endoscopy_report",
        resource_id=str(proc.id),
        actor_user_id=current_user.id,
        actor_email=current_user.email,
        actor_role=current_user.role_name,
        ip_address=get_client_ip(request),
        details={"status": proc.status, "consent_signed": proc.consent_signed},
    )
    return {"status": "ok", "id": str(proc.id)}


# ---------------------------------------------------------------------------
# 4. OPD SCHEDULING (WITH CONFLICT DETECTION)
# ---------------------------------------------------------------------------
def _ensure_aware_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _check_opd_conflict(
    db: Session,
    *,
    doctor_name: str,
    scheduled_at: datetime,
    duration_minutes: int,
    exclude_id: uuid.UUID | None = None,
) -> None:
    target_start = _ensure_aware_utc(scheduled_at)
    target_end = target_start + timedelta(minutes=duration_minutes)
    existing = db.scalars(
        select(Appointment).where(
            Appointment.doctor_name == doctor_name,
            Appointment.status != "cancelled",
        )
    ).all()
    for appt in existing:
        if exclude_id and appt.id == exclude_id:
            continue
        ex_start = _ensure_aware_utc(appt.scheduled_at)
        ex_end = ex_start + timedelta(minutes=appt.duration_minutes)
        if target_start < ex_end and target_end > ex_start:
            raise ConflictError(
                f"Scheduling conflict: {doctor_name} already has appointment {appt.appointment_code} from {ex_start.strftime('%H:%M')} to {ex_end.strftime('%H:%M')} UTC."
            )


@router.get("/opd/appointments")
def list_opd_appointments(
    department: str = Query(default="all"),
    status: str = Query(default="all"),
    current_user: AuthenticatedUser = Depends(require_permissions(PermissionCode.OPD_READ)),
    db: Session = Depends(get_db),
):
    q = select(Appointment)
    if department != "all":
        q = q.where(Appointment.department == department)
    if status != "all":
        q = q.where(Appointment.status == status)
    rows = db.scalars(q.order_by(Appointment.scheduled_at.asc())).all()
    pt_map = _patient_label_map(db, is_deidentified_only(current_user))
    by_dept = Counter(r.department for r in rows if r.status != "cancelled")
    by_status = Counter(r.status for r in rows)
    return {
        "analytics": {
            "total": len(rows),
            "by_department": dict(by_dept),
            "by_status": dict(by_status),
        },
        "items": [
            {
                "id": str(a.id),
                "patient_id": str(a.patient_id),
                "patient": pt_map.get(a.patient_id, {}),
                "appointment_code": a.appointment_code,
                "department": a.department,
                "doctor_name": a.doctor_name,
                "scheduled_at": a.scheduled_at.isoformat(),
                "duration_minutes": a.duration_minutes,
                "visit_type": a.visit_type,
                "slot_room": a.slot_room,
                "status": a.status,
                "notes": a.notes,
            }
            for a in rows
        ],
    }


@router.post("/opd/appointments", status_code=201)
def create_opd_appointment(
    payload: AppointmentCreateRequest,
    request: Request,
    current_user: AuthenticatedUser = Depends(require_permissions(PermissionCode.OPD_WRITE)),
    db: Session = Depends(get_db),
):
    if not db.scalar(select(Patient.id).where(Patient.id == payload.patient_id)):
        raise NotFoundError("Patient not found.")
    _check_opd_conflict(
        db,
        doctor_name=payload.doctor_name,
        scheduled_at=payload.scheduled_at,
        duration_minutes=payload.duration_minutes,
    )
    code = f"OPD-2026-{uuid.uuid4().hex[:4].upper()}"
    appt = Appointment(
        patient_id=payload.patient_id,
        appointment_code=code,
        department=payload.department,
        doctor_name=payload.doctor_name,
        scheduled_at=_ensure_aware_utc(payload.scheduled_at),
        duration_minutes=payload.duration_minutes,
        visit_type=payload.visit_type,
        slot_room=payload.slot_room,
        status="scheduled",
        notes=payload.notes,
    )
    db.add(appt)
    db.commit()
    db.refresh(appt)
    record_audit_event(
        db,
        action="OPD_APPOINTMENT_BOOKED",
        resource_type="appointment",
        resource_id=str(appt.id),
        actor_user_id=current_user.id,
        actor_email=current_user.email,
        actor_role=current_user.role_name,
        ip_address=get_client_ip(request),
        details={"code": code, "doctor": appt.doctor_name, "department": appt.department},
    )
    return {"id": str(appt.id), "appointment_code": code, "status": appt.status}


@router.patch("/opd/appointments/{appt_id}")
def update_opd_appointment(
    appt_id: uuid.UUID,
    payload: AppointmentUpdateRequest,
    request: Request,
    current_user: AuthenticatedUser = Depends(require_permissions(PermissionCode.OPD_WRITE)),
    db: Session = Depends(get_db),
):
    appt = db.scalar(select(Appointment).where(Appointment.id == appt_id))
    if not appt:
        raise NotFoundError("Appointment not found.")
    if payload.scheduled_at is not None:
        _check_opd_conflict(
            db,
            doctor_name=appt.doctor_name,
            scheduled_at=payload.scheduled_at,
            duration_minutes=appt.duration_minutes,
            exclude_id=appt.id,
        )
        appt.scheduled_at = _ensure_aware_utc(payload.scheduled_at)
    if payload.status is not None:
        appt.status = payload.status
    if payload.slot_room is not None:
        appt.slot_room = payload.slot_room
    if payload.notes is not None:
        appt.notes = payload.notes
    db.commit()
    record_audit_event(
        db,
        action="OPD_APPOINTMENT_UPDATED",
        resource_type="appointment",
        resource_id=str(appt.id),
        actor_user_id=current_user.id,
        actor_email=current_user.email,
        actor_role=current_user.role_name,
        ip_address=get_client_ip(request),
        details={"code": appt.appointment_code, "status": appt.status},
    )
    return {"status": "ok", "id": str(appt.id), "appointment_status": appt.status}


# ---------------------------------------------------------------------------
# 5. PATIENT FOLLOW-UP & BILINGUAL (EN/HI) ESCALATION
# ---------------------------------------------------------------------------
@router.get("/followups/tasks")
def list_followup_tasks(
    status: str = Query(default="all"),
    current_user: AuthenticatedUser = Depends(require_permissions(PermissionCode.FOLLOWUP_READ)),
    db: Session = Depends(get_db),
):
    q = select(FollowUpTask)
    if status != "all":
        q = q.where(FollowUpTask.status == status)
    rows = db.scalars(q.order_by(FollowUpTask.due_at.asc())).all()
    pt_map = _patient_label_map(db, is_deidentified_only(current_user))
    return {
        "guardrail_notice": "Follow-up agent supports clinician-approved bilingual communication and symptom escalation only. It never independently diagnoses, prescribes, or modifies treatment.",
        "items": [
            {
                "id": str(f.id),
                "patient_id": str(f.patient_id),
                "patient": pt_map.get(f.patient_id, {}),
                "title": f.title,
                "due_at": f.due_at.isoformat(),
                "status": f.status,
                "priority": f.priority,
                "preferred_language": f.preferred_language,
                "instructions_en": f.instructions_en,
                "instructions_hi": f.instructions_hi,
                "pending_investigations": f.pending_investigations,
                "warning_symptoms_reported": f.warning_symptoms_reported,
                "escalated_to": f.escalated_to,
                "approved_by_clinician": f.approved_by_clinician,
            }
            for f in rows
        ],
    }


@router.post("/followups/tasks", status_code=201)
def create_followup_task(
    payload: FollowUpCreateRequest,
    request: Request,
    current_user: AuthenticatedUser = Depends(require_permissions(PermissionCode.FOLLOWUP_WRITE)),
    db: Session = Depends(get_db),
):
    if not db.scalar(select(Patient.id).where(Patient.id == payload.patient_id)):
        raise NotFoundError("Patient not found.")

    hindi_text = payload.instructions_hi.strip() or (
        "कृपया निर्धारित जांच और दवा की समय-सारणी का पालन करें; किसी भी चेतावनी लक्षण (तेज बुखार, उल्टी में खून, काला मल, या पीलिया बढ़ना) पर तुरंत अस्पताल से संपर्क करें।"
    )
    task = FollowUpTask(
        patient_id=payload.patient_id,
        title=payload.title,
        due_at=_ensure_aware_utc(payload.due_at),
        status="pending",
        priority=payload.priority,
        preferred_language=payload.preferred_language,
        instructions_en=payload.instructions_en,
        instructions_hi=hindi_text,
        pending_investigations=payload.pending_investigations,
        approved_by_clinician=False,
    )
    db.add(task)
    db.flush()

    # Queue mandatory approval request before publishing instructions to patient
    approval = ApprovalRequest(
        patient_id=payload.patient_id,
        requested_by_id=current_user.id,
        agent_name=AgentType.PATIENT_FOLLOWUP.value,
        category=ApprovalCategory.PATIENT_COMMUNICATION.value,
        title=f"Approve Bilingual Follow-up Instructions: {payload.title}",
        original_request=payload.title,
        generated_output={
            "follow_up_task_id": str(task.id),
            "instructions_en": task.instructions_en,
            "instructions_hi": task.instructions_hi,
        },
        target_action="approve_followup_task",
        status="pending",
    )
    db.add(approval)
    db.commit()
    db.refresh(task)

    record_audit_event(
        db,
        action="FOLLOWUP_TASK_CREATED_PENDING_APPROVAL",
        resource_type="follow_up_task",
        resource_id=str(task.id),
        actor_user_id=current_user.id,
        actor_email=current_user.email,
        actor_role=current_user.role_name,
        ip_address=get_client_ip(request),
        details={"approval_id": str(approval.id)},
    )
    return {"id": str(task.id), "approval_request_id": str(approval.id), "status": task.status}


@router.post("/followups/tasks/{task_id}/escalate")
def escalate_warning_symptoms(
    task_id: uuid.UUID,
    payload: FollowUpEscalateRequest,
    request: Request,
    current_user: AuthenticatedUser = Depends(require_permissions(PermissionCode.FOLLOWUP_WRITE)),
    db: Session = Depends(get_db),
):
    task = db.scalar(select(FollowUpTask).where(FollowUpTask.id == task_id))
    if not task:
        raise NotFoundError("Follow-up task not found.")

    existing = list(task.warning_symptoms_reported or [])
    existing.extend(payload.warning_symptoms)
    task.warning_symptoms_reported = existing
    task.status = "escalated"
    task.priority = "urgent"
    task.escalated_to = payload.escalate_to

    db.add(
        Notification(
            target_role=RoleName.DOCTOR.value,
            title=f"URGENT Symptom Escalation: {task.title}",
            message=f"Patient reported: {', '.join(payload.warning_symptoms)}. Escalated to {payload.escalate_to}.",
            severity="critical",
            category="escalation",
            link_path="/follow-up",
        )
    )
    db.commit()

    record_audit_event(
        db,
        action="FOLLOWUP_SYMPTOMS_ESCALATED",
        resource_type="follow_up_task",
        resource_id=str(task.id),
        actor_user_id=current_user.id,
        actor_email=current_user.email,
        actor_role=current_user.role_name,
        ip_address=get_client_ip(request),
        details={"symptoms": payload.warning_symptoms, "escalated_to": payload.escalate_to},
    )
    return {"status": "escalated", "id": str(task.id), "escalated_to": task.escalated_to}
