import math
import uuid
from datetime import date

from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.dependencies import (
    AuthenticatedUser,
    get_client_ip,
    is_deidentified_only,
    require_patient_read,
    require_permissions,
)
from app.domain.enums import PermissionCode
from app.domain.exceptions import ConflictError, NotFoundError
from app.models.patient import Patient
from app.schemas.common import PaginatedResponse, PaginationMeta
from app.schemas.patient import PatientCreateRequest, PatientSummary
from app.services.audit_service import record_audit_event

router = APIRouter(prefix="/patients", tags=["Patients"])


def _serialize_patient(patient: Patient, deidentified: bool) -> PatientSummary:
    if deidentified:
        safe_dob = date(patient.date_of_birth.year, 1, 1)
        return PatientSummary(
            id=patient.id,
            mrn=patient.deidentified_code,
            deidentified_code=patient.deidentified_code,
            full_name=f"Subject {patient.deidentified_code}",
            date_of_birth=safe_dob,
            gender=patient.gender,
            blood_group=patient.blood_group,
            phone="[REDACTED-RESEARCH-MODE]",
            preferred_language=patient.preferred_language,
            primary_department=patient.primary_department,
            primary_diagnosis=patient.primary_diagnosis,
            etiology=patient.etiology,
            meld_na_score=patient.meld_na_score,
            child_pugh_class=patient.child_pugh_class,
            care_status=patient.care_status,
            attending_physician="De-identified Team",
            consent_clinical_ai=patient.consent_clinical_ai,
            consent_research=patient.consent_research,
            is_synthetic_demo=patient.is_synthetic_demo,
            is_deidentified_view=True,
            allergies=patient.allergies or [],
            comorbidities=patient.comorbidities or [],
        )
    return PatientSummary(
        id=patient.id,
        mrn=patient.mrn,
        deidentified_code=patient.deidentified_code,
        full_name=patient.full_name,
        date_of_birth=patient.date_of_birth,
        gender=patient.gender,
        blood_group=patient.blood_group,
        phone=patient.phone,
        preferred_language=patient.preferred_language,
        primary_department=patient.primary_department,
        primary_diagnosis=patient.primary_diagnosis,
        etiology=patient.etiology,
        meld_na_score=patient.meld_na_score,
        child_pugh_class=patient.child_pugh_class,
        care_status=patient.care_status,
        attending_physician=patient.attending_physician,
        consent_clinical_ai=patient.consent_clinical_ai,
        consent_research=patient.consent_research,
        is_synthetic_demo=patient.is_synthetic_demo,
        is_deidentified_view=False,
        allergies=patient.allergies or [],
        comorbidities=patient.comorbidities or [],
    )


@router.get("", response_model=PaginatedResponse[PatientSummary])
def list_patients(
    search: str = Query(default=""),
    department: str = Query(default="all"),
    care_status: str = Query(default="all"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=12, ge=1, le=100),
    current_user: AuthenticatedUser = Depends(require_patient_read),
    db: Session = Depends(get_db),
):
    deidentified = is_deidentified_only(current_user)
    filters = [Patient.is_active.is_(True)]
    if deidentified:
        filters.append(Patient.consent_research.is_(True))
    if department != "all":
        filters.append(Patient.primary_department == department)
    if care_status != "all":
        filters.append(Patient.care_status == care_status)
    if search.strip():
        term = f"%{search.strip()}%"
        if deidentified:
            filters.append(
                or_(
                    Patient.deidentified_code.ilike(term),
                    Patient.primary_diagnosis.ilike(term),
                    Patient.etiology.ilike(term),
                )
            )
        else:
            filters.append(
                or_(
                    Patient.mrn.ilike(term),
                    Patient.full_name.ilike(term),
                    Patient.primary_diagnosis.ilike(term),
                    Patient.etiology.ilike(term),
                )
            )

    total = db.scalar(select(func.count(Patient.id)).where(*filters)) or 0
    total_pages = max(1, math.ceil(total / page_size))
    rows = db.scalars(
        select(Patient)
        .where(*filters)
        .order_by(Patient.mrn.asc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()

    return PaginatedResponse(
        items=[_serialize_patient(p, deidentified) for p in rows],
        meta=PaginationMeta(page=page, page_size=page_size, total=total, total_pages=total_pages),
        synthetic_demo=True,
    )


@router.get("/{patient_id}", response_model=PatientSummary)
def get_patient(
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
        raise NotFoundError("De-identified patient record not available under research consent policy.")
    record_audit_event(
        db,
        action="PATIENT_RECORD_VIEWED",
        resource_type="patient",
        resource_id=str(patient.id),
        actor_user_id=current_user.id,
        actor_email=current_user.email,
        actor_role=current_user.role_name,
        ip_address=get_client_ip(request),
        details={"deidentified_mode": deidentified},
    )
    return _serialize_patient(patient, deidentified)


@router.post("", response_model=PatientSummary, status_code=201)
def create_patient(
    payload: PatientCreateRequest,
    request: Request,
    current_user: AuthenticatedUser = Depends(require_permissions(PermissionCode.PATIENTS_WRITE)),
    db: Session = Depends(get_db),
):
    if db.scalar(select(Patient).where(Patient.mrn == payload.mrn)):
        raise ConflictError(f"Patient with MRN '{payload.mrn}' already exists.")
    deid_code = f"DEID-{uuid.uuid4().hex[:6].upper()}"
    patient = Patient(
        mrn=payload.mrn,
        deidentified_code=deid_code,
        full_name=payload.full_name,
        date_of_birth=payload.date_of_birth,
        gender=payload.gender,
        blood_group=payload.blood_group,
        phone=payload.phone,
        preferred_language=payload.preferred_language,
        primary_department=payload.primary_department,
        primary_diagnosis=payload.primary_diagnosis,
        etiology=payload.etiology,
        meld_na_score=payload.meld_na_score,
        child_pugh_class=payload.child_pugh_class,
        care_status=payload.care_status,
        attending_physician=payload.attending_physician or current_user.full_name,
        consent_clinical_ai=payload.consent_clinical_ai,
        consent_research=payload.consent_research,
        is_synthetic_demo=True,
        allergies=payload.allergies,
        comorbidities=payload.comorbidities,
    )
    db.add(patient)
    db.commit()
    db.refresh(patient)
    record_audit_event(
        db,
        action="PATIENT_REGISTERED",
        resource_type="patient",
        resource_id=str(patient.id),
        actor_user_id=current_user.id,
        actor_email=current_user.email,
        actor_role=current_user.role_name,
        ip_address=get_client_ip(request),
        details={"mrn": patient.mrn, "department": patient.primary_department},
    )
    return _serialize_patient(patient, False)
