from collections import defaultdict
from datetime import datetime, timezone
import uuid

from fastapi import APIRouter, Depends, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.v1.patients import _serialize_patient
from app.core.database import get_db
from app.core.dependencies import (
    AuthenticatedUser,
    get_client_ip,
    is_deidentified_only,
    require_patient_read,
    require_permissions,
)
from app.domain.enums import PermissionCode
from app.domain.exceptions import NotFoundError, ValidationError
from app.models import (
    Appointment,
    BiopsyReport,
    ClinicalObservation,
    Document,
    Encounter,
    EndoscopyReport,
    FollowUpTask,
    ImagingReport,
    LaboratoryResult,
    Patient,
    Procedure,
    TransplantEvaluation,
)
from app.schemas.patient import (
    BiopsyReportItem,
    EncounterItem,
    EndoscopyReportItem,
    ImagingReportItem,
    LabResultItem,
)
from app.schemas.patient360 import (
    LabCreateRequest,
    LabParameterTrend,
    LabSeriesPoint,
    ObservationItem,
    Patient360Response,
    TimelineEventItem,
)
from app.seeds.seed_data import LAB_DEFINITIONS, _flag_for
from app.services.audit_service import record_audit_event

router = APIRouter(prefix="/patients", tags=["Patient 360° & Clinical History"])

PARAMETER_ORDER = [
    "BILIRUBIN",
    "ALT",
    "AST",
    "ALP",
    "GGT",
    "ALBUMIN",
    "INR",
    "CREATININE",
    "HAEMOGLOBIN",
    "PLATELETS",
    "SODIUM",
]


@router.get("/{patient_id}/360", response_model=Patient360Response)
def get_patient_360(
    patient_id: uuid.UUID,
    request: Request,
    current_user: AuthenticatedUser = Depends(require_patient_read),
    db: Session = Depends(get_db),
):
    deidentified = is_deidentified_only(current_user)
    patient = db.scalar(select(Patient).where(Patient.id == patient_id, Patient.is_active.is_(True)))
    if not patient:
        raise NotFoundError("Patient record not found.")
    if deidentified and not patient.consent_research:
        raise NotFoundError("Patient record is restricted under research de-identification consent policy.")

    encounters = db.scalars(
        select(Encounter).where(Encounter.patient_id == patient_id).order_by(Encounter.encounter_date.desc())
    ).all()
    observations = db.scalars(
        select(ClinicalObservation)
        .where(ClinicalObservation.patient_id == patient_id)
        .order_by(ClinicalObservation.recorded_at.desc())
    ).all()
    labs = db.scalars(
        select(LaboratoryResult)
        .where(LaboratoryResult.patient_id == patient_id)
        .order_by(LaboratoryResult.collected_at.asc())
    ).all()
    imaging = db.scalars(
        select(ImagingReport).where(ImagingReport.patient_id == patient_id).order_by(ImagingReport.study_date.desc())
    ).all()
    biopsies = db.scalars(
        select(BiopsyReport).where(BiopsyReport.patient_id == patient_id).order_by(BiopsyReport.biopsy_date.desc())
    ).all()
    endoscopies = db.scalars(
        select(EndoscopyReport)
        .where(EndoscopyReport.patient_id == patient_id)
        .order_by(EndoscopyReport.procedure_date.desc())
    ).all()
    procedures = db.scalars(
        select(Procedure).where(Procedure.patient_id == patient_id).order_by(Procedure.performed_at.desc())
    ).all()
    transplants = db.scalars(
        select(TransplantEvaluation)
        .where(TransplantEvaluation.patient_id == patient_id)
        .order_by(TransplantEvaluation.created_at.desc())
    ).all()
    appointments = db.scalars(
        select(Appointment).where(Appointment.patient_id == patient_id).order_by(Appointment.scheduled_at.desc())
    ).all()
    followups = db.scalars(
        select(FollowUpTask).where(FollowUpTask.patient_id == patient_id).order_by(FollowUpTask.due_at.desc())
    ).all()
    documents = db.scalars(
        select(Document).where(Document.patient_id == patient_id).order_by(Document.created_at.desc())
    ).all()

    # Build longitudinal trends for all 11 hepatic/renal/hematologic biomarkers
    by_code: dict[str, list[LaboratoryResult]] = defaultdict(list)
    for lab in labs:
        by_code[lab.parameter_code].append(lab)

    ordered_codes = [c for c in PARAMETER_ORDER if c in by_code] + [
        c for c in by_code if c not in PARAMETER_ORDER
    ]
    lab_trends: list[LabParameterTrend] = []
    for code in ordered_codes:
        series = by_code[code]
        latest = series[-1]
        prev = series[-2] if len(series) > 1 else None
        delta = round(latest.value_numeric - prev.value_numeric, 2) if prev else None
        lab_trends.append(
            LabParameterTrend(
                parameter_code=code,
                parameter_name=latest.parameter_name,
                unit=latest.unit,
                reference_low=latest.reference_low,
                reference_high=latest.reference_high,
                latest_value=latest.value_numeric,
                previous_value=prev.value_numeric if prev else None,
                delta=delta,
                latest_flag=latest.abnormal_flag,
                latest_collected_at=latest.collected_at,
                points=[
                    LabSeriesPoint(
                        collected_at=pt.collected_at,
                        value_numeric=pt.value_numeric,
                        abnormal_flag=pt.abnormal_flag,
                        source_system=pt.source_system,
                    )
                    for pt in series
                ],
            )
        )

    # Build unified chronological timeline
    timeline: list[TimelineEventItem] = []
    for enc in encounters:
        timeline.append(
            TimelineEventItem(
                id=str(enc.id),
                event_type="encounter",
                title=f"{enc.encounter_type.upper()} Consultation — {enc.department.replace('_', ' ').title()}",
                subtitle=enc.chief_complaint,
                department=enc.department,
                status=enc.status,
                occurred_at=enc.encounter_date,
                details={"clinician": "De-identified" if deidentified else enc.clinician_name, "assessment": enc.assessment_summary, "plan": enc.plan_summary},
            )
        )
    for img in imaging:
        timeline.append(
            TimelineEventItem(
                id=str(img.id),
                event_type="imaging",
                title=f"{img.modality}: {img.study_title}",
                subtitle=img.impression,
                department="radiology",
                status=img.status,
                occurred_at=img.study_date,
                details={"li_rads": img.li_rads_category, "findings": img.findings},
            )
        )
    for bx in biopsies:
        timeline.append(
            TimelineEventItem(
                id=str(bx.id),
                event_type="biopsy",
                title=f"Liver Biopsy ({bx.accession_number}) — {bx.fibrosis_stage}",
                subtitle=bx.histopathology_summary,
                department="pathology",
                status=bx.status,
                occurred_at=bx.biopsy_date,
                details={"inflammation": bx.inflammation_grade, "steatosis": bx.steatosis_grade},
            )
        )
    for endo in endoscopies:
        timeline.append(
            TimelineEventItem(
                id=str(endo.id),
                event_type="endoscopy",
                title=f"{endo.procedure_type} ({endo.procedure_code})",
                subtitle=endo.findings or endo.follow_up_recommendation,
                department="endoscopy",
                status=endo.status,
                occurred_at=endo.procedure_date,
                details={"variceal_grade": endo.variceal_grade, "interventions": endo.interventions},
            )
        )
    for proc in procedures:
        timeline.append(
            TimelineEventItem(
                id=str(proc.id),
                event_type="procedure",
                title=proc.procedure_name,
                subtitle=proc.outcome_notes,
                department=proc.department,
                status=proc.status,
                occurred_at=proc.performed_at,
                details={"lead": "Surgical Team" if deidentified else proc.surgeon_or_lead},
            )
        )
    for tx in transplants:
        timeline.append(
            TimelineEventItem(
                id=str(tx.id),
                event_type="transplant",
                title=f"Transplant Evaluation ({tx.evaluation_code}) — {tx.phase.replace('_', ' ').title()}",
                subtitle=f"MDT Status: {tx.mdt_review_status.replace('_', ' ')} | Missing docs: {len(tx.missing_documents)}",
                department="liver_transplant",
                status=tx.mdt_review_status,
                occurred_at=tx.updated_at,
                details={"missing_documents": tx.missing_documents},
            )
        )
    for fu in followups:
        timeline.append(
            TimelineEventItem(
                id=str(fu.id),
                event_type="followup",
                title=f"Follow-up: {fu.title}",
                subtitle=fu.instructions_en,
                department=patient.primary_department,
                status=fu.status,
                occurred_at=fu.due_at,
                details={"warning_symptoms": fu.warning_symptoms_reported, "approved": fu.approved_by_clinician},
            )
        )

    # Group lab panels by collection timestamp into timeline
    lab_dates = sorted({l.collected_at for l in labs}, reverse=True)
    for dt in lab_dates:
        panel = [l for l in labs if l.collected_at == dt]
        abnormal_count = sum(1 for l in panel if l.abnormal_flag != "normal")
        timeline.append(
            TimelineEventItem(
                id=f"lab-{dt.isoformat()}",
                event_type="lab_panel",
                title=f"Comprehensive Liver & Renal Panel ({len(panel)} parameters)",
                subtitle=f"{abnormal_count} out-of-range marker(s) flagged",
                department="laboratory",
                status="flagged" if abnormal_count > 0 else "normal",
                occurred_at=dt,
                details={"markers": {l.parameter_code: f"{l.value_numeric} {l.unit}" for l in panel}},
            )
        )

    timeline.sort(key=lambda item: item.occurred_at, reverse=True)

    record_audit_event(
        db,
        action="PATIENT_360_VIEWED",
        resource_type="patient_360",
        resource_id=str(patient.id),
        actor_user_id=current_user.id,
        actor_email=current_user.email,
        actor_role=current_user.role_name,
        ip_address=get_client_ip(request),
        details={"deidentified_mode": deidentified},
    )

    return Patient360Response(
        patient=_serialize_patient(patient, deidentified),
        lab_trends=lab_trends,
        timeline=timeline,
        encounters=[
            EncounterItem(
                id=e.id,
                encounter_type=e.encounter_type,
                department=e.department,
                clinician_name="De-identified" if deidentified else e.clinician_name,
                encounter_date=e.encounter_date,
                chief_complaint=e.chief_complaint,
                assessment_summary=e.assessment_summary,
                plan_summary=e.plan_summary,
                status=e.status,
            )
            for e in encounters
        ],
        observations=[
            ObservationItem(
                id=o.id,
                category=o.category,
                observation_key=o.observation_key,
                value_text=o.value_text,
                unit=o.unit,
                severity=o.severity,
                recorded_at=o.recorded_at,
                recorded_by="Clinical Staff" if deidentified else o.recorded_by,
            )
            for o in observations
        ],
        imaging_reports=[
            ImagingReportItem(
                id=i.id,
                modality=i.modality,
                study_title=i.study_title,
                study_date=i.study_date,
                findings=i.findings,
                impression=i.impression,
                radiologist="Radiology Dept" if deidentified else i.radiologist,
                li_rads_category=i.li_rads_category,
                status=i.status,
            )
            for i in imaging
        ],
        biopsy_reports=[
            BiopsyReportItem(
                id=b.id,
                accession_number=b.accession_number,
                biopsy_date=b.biopsy_date,
                specimen_site=b.specimen_site,
                fibrosis_stage=b.fibrosis_stage,
                inflammation_grade=b.inflammation_grade,
                steatosis_grade=b.steatosis_grade,
                histopathology_summary=b.histopathology_summary,
                structured_observations=b.structured_observations or {},
                ocr_confidence=b.ocr_confidence,
                pathologist="Hepatopathology Dept" if deidentified else b.pathologist,
                status=b.status,
            )
            for b in biopsies
        ],
        endoscopy_reports=[
            EndoscopyReportItem(
                id=en.id,
                procedure_code=en.procedure_code,
                procedure_type=en.procedure_type,
                procedure_date=en.procedure_date,
                prep_status=en.prep_status,
                consent_signed=en.consent_signed,
                findings=en.findings,
                interventions=en.interventions,
                variceal_grade=en.variceal_grade,
                endoscopist="Endoscopy Unit" if deidentified else en.endoscopist,
                follow_up_recommendation=en.follow_up_recommendation,
                status=en.status,
            )
            for en in endoscopies
        ],
        transplant_evaluations=[
            {
                "id": str(t.id),
                "evaluation_code": t.evaluation_code,
                "phase": t.phase,
                "donor_pathway": t.donor_pathway,
                "meld_na_at_eval": t.meld_na_at_eval,
                "mdt_review_status": t.mdt_review_status,
                "investigations_checklist": t.investigations_checklist,
                "specialist_clearances": t.specialist_clearances,
                "missing_documents": t.missing_documents,
                "notes": t.notes,
            }
            for t in transplants
        ],
        appointments=[
            {
                "id": str(a.id),
                "appointment_code": a.appointment_code,
                "department": a.department,
                "doctor_name": "Clinic Physician" if deidentified else a.doctor_name,
                "scheduled_at": a.scheduled_at.isoformat(),
                "status": a.status,
                "visit_type": a.visit_type,
            }
            for a in appointments
        ],
        follow_up_tasks=[
            {
                "id": str(f.id),
                "title": f.title,
                "status": f.status,
                "priority": f.priority,
                "due_at": f.due_at.isoformat(),
                "instructions_en": f.instructions_en,
                "instructions_hi": f.instructions_hi,
                "warning_symptoms_reported": f.warning_symptoms_reported,
                "approved_by_clinician": f.approved_by_clinician,
            }
            for f in followups
        ],
        documents=[
            {
                "id": str(d.id),
                "title": d.title,
                "category": d.category,
                "filename": d.filename,
                "created_at": d.created_at.isoformat(),
            }
            for d in documents
            if (not deidentified or d.is_deidentified)
        ],
        synthetic_demo=True,
    )


@router.post("/{patient_id}/labs", response_model=LabResultItem, status_code=201)
def add_lab_result(
    patient_id: uuid.UUID,
    payload: LabCreateRequest,
    request: Request,
    current_user: AuthenticatedUser = Depends(require_permissions(PermissionCode.LABS_WRITE)),
    db: Session = Depends(get_db),
):
    patient = db.scalar(select(Patient).where(Patient.id == patient_id, Patient.is_active.is_(True)))
    if not patient:
        raise NotFoundError("Patient not found.")
    code = payload.parameter_code.upper()
    if code not in LAB_DEFINITIONS:
        raise ValidationError(f"Unsupported lab parameter '{code}'.")
    name, unit, low, high = LAB_DEFINITIONS[code]
    lab = LaboratoryResult(
        patient_id=patient.id,
        parameter_code=code,
        parameter_name=name,
        value_numeric=payload.value_numeric,
        unit=unit,
        reference_low=low,
        reference_high=high,
        abnormal_flag=_flag_for(payload.value_numeric, low, high),
        collected_at=payload.collected_at or datetime.now(timezone.utc),
        source_system=payload.source_system,
    )
    db.add(lab)
    db.commit()
    db.refresh(lab)
    record_audit_event(
        db,
        action="LAB_RESULT_RECORDED",
        resource_type="laboratory_result",
        resource_id=str(lab.id),
        actor_user_id=current_user.id,
        actor_email=current_user.email,
        actor_role=current_user.role_name,
        ip_address=get_client_ip(request),
        details={"patient_id": str(patient_id), "parameter": code, "value": payload.value_numeric},
    )
    return LabResultItem(
        id=lab.id,
        parameter_code=lab.parameter_code,
        parameter_name=lab.parameter_name,
        value_numeric=lab.value_numeric,
        unit=lab.unit,
        reference_low=lab.reference_low,
        reference_high=lab.reference_high,
        abnormal_flag=lab.abnormal_flag,
        collected_at=lab.collected_at,
        source_system=lab.source_system,
    )
