import uuid
from datetime import date, datetime

from pydantic import BaseModel, Field


class PatientSummary(BaseModel):
    id: uuid.UUID
    mrn: str
    deidentified_code: str
    full_name: str
    date_of_birth: date
    gender: str
    blood_group: str
    phone: str
    preferred_language: str
    primary_department: str
    primary_diagnosis: str
    etiology: str
    meld_na_score: int | None
    child_pugh_class: str | None
    care_status: str
    attending_physician: str
    consent_clinical_ai: bool
    consent_research: bool
    is_synthetic_demo: bool
    is_deidentified_view: bool = False
    allergies: list[str] = Field(default_factory=list)
    comorbidities: list[str] = Field(default_factory=list)


class PatientCreateRequest(BaseModel):
    mrn: str = Field(min_length=4, max_length=40)
    full_name: str = Field(min_length=2, max_length=160)
    date_of_birth: date
    gender: str
    blood_group: str = "O+"
    phone: str = ""
    preferred_language: str = "en"
    primary_department: str
    primary_diagnosis: str
    etiology: str = ""
    meld_na_score: int | None = Field(default=None, ge=6, le=40)
    child_pugh_class: str | None = None
    care_status: str = "outpatient"
    attending_physician: str = ""
    consent_clinical_ai: bool = True
    consent_research: bool = False
    allergies: list[str] = Field(default_factory=list)
    comorbidities: list[str] = Field(default_factory=list)


class LabResultItem(BaseModel):
    id: uuid.UUID
    parameter_code: str
    parameter_name: str
    value_numeric: float
    unit: str
    reference_low: float | None
    reference_high: float | None
    abnormal_flag: str
    collected_at: datetime
    source_system: str


class EncounterItem(BaseModel):
    id: uuid.UUID
    encounter_type: str
    department: str
    clinician_name: str
    encounter_date: datetime
    chief_complaint: str
    assessment_summary: str
    plan_summary: str
    status: str


class ImagingReportItem(BaseModel):
    id: uuid.UUID
    modality: str
    study_title: str
    study_date: datetime
    findings: str
    impression: str
    radiologist: str
    li_rads_category: str | None
    status: str


class BiopsyReportItem(BaseModel):
    id: uuid.UUID
    accession_number: str
    biopsy_date: datetime
    specimen_site: str
    fibrosis_stage: str
    inflammation_grade: str
    steatosis_grade: str
    histopathology_summary: str
    structured_observations: dict
    ocr_confidence: float | None
    pathologist: str
    status: str


class EndoscopyReportItem(BaseModel):
    id: uuid.UUID
    procedure_code: str
    procedure_type: str
    procedure_date: datetime
    prep_status: str
    consent_signed: bool
    findings: str
    interventions: str
    variceal_grade: str | None
    endoscopist: str
    follow_up_recommendation: str
    status: str


class AuditEventItem(BaseModel):
    id: uuid.UUID
    sequence_number: int
    actor_email: str
    actor_role: str
    action: str
    resource_type: str
    resource_id: str
    status: str
    ip_address: str
    details: dict
    prev_hash: str
    event_hash: str
    created_at: datetime
