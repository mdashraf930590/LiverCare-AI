import uuid

from fastapi import APIRouter, Depends, Request
from fastapi.responses import PlainTextResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.dependencies import (
    AuthenticatedUser,
    get_client_ip,
    get_current_user,
    is_deidentified_only,
    require_patient_read,
)
from app.domain.exceptions import NotFoundError
from app.integrations.adapters import (
    ALL_ADAPTERS,
    build_fhir_r4_patient_bundle,
    build_hl7_oru_r01,
)
from app.models import ImagingReport, LaboratoryResult, Patient
from app.services.audit_service import record_audit_event

router = APIRouter(prefix="/integrations", tags=["Hospital Integrations (FHIR / HL7)"])


@router.get("/adapters")
def list_adapters(
    _current_user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return {
        "integration_mode": "synthetic_local_adapters",
        "notice": "All adapters run against synthetic de-identified data; no external hospital APIs are assumed.",
        "adapters": [a.health_check(db) for a in ALL_ADAPTERS],
    }


@router.get("/fhir/Patient/{patient_id}")
def export_fhir_bundle(
    patient_id: uuid.UUID,
    request: Request,
    current_user: AuthenticatedUser = Depends(require_patient_read),
    db: Session = Depends(get_db),
):
    deidentified = is_deidentified_only(current_user)
    patient = db.scalar(select(Patient).where(Patient.id == patient_id, Patient.is_active.is_(True)))
    if not patient or (deidentified and not patient.consent_research):
        raise NotFoundError("Patient not found or restricted under consent policy.")
    labs = db.scalars(
        select(LaboratoryResult).where(LaboratoryResult.patient_id == patient.id)
    ).all()
    imaging = db.scalars(
        select(ImagingReport).where(ImagingReport.patient_id == patient.id)
    ).all()

    record_audit_event(
        db,
        action="FHIR_R4_BUNDLE_EXPORTED",
        resource_type="patient_fhir_bundle",
        resource_id=str(patient.id),
        actor_user_id=current_user.id,
        actor_email=current_user.email,
        actor_role=current_user.role_name,
        ip_address=get_client_ip(request),
        details={"deidentified": deidentified},
    )
    return build_fhir_r4_patient_bundle(patient, list(labs), list(imaging), deidentified=deidentified)


@router.get("/hl7/oru/{patient_id}", response_class=PlainTextResponse)
def export_hl7_oru(
    patient_id: uuid.UUID,
    current_user: AuthenticatedUser = Depends(require_patient_read),
    db: Session = Depends(get_db),
):
    deidentified = is_deidentified_only(current_user)
    patient = db.scalar(select(Patient).where(Patient.id == patient_id, Patient.is_active.is_(True)))
    if not patient or (deidentified and not patient.consent_research):
        raise NotFoundError("Patient not found or restricted under consent policy.")
    labs = db.scalars(
        select(LaboratoryResult).where(LaboratoryResult.patient_id == patient.id)
    ).all()
    return build_hl7_oru_r01(patient, list(labs), deidentified=deidentified)
