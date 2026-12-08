from datetime import datetime
import uuid

from pydantic import BaseModel, Field


class TransplantUpdateRequest(BaseModel):
    phase: str | None = None
    mdt_review_status: str | None = None
    investigations_checklist: list[dict] | None = None
    specialist_clearances: list[dict] | None = None
    missing_documents: list[str] | None = None
    coordinator_tasks: list[dict] | None = None
    notes: str | None = None


class BiopsyUpdateRequest(BaseModel):
    fibrosis_stage: str | None = None
    inflammation_grade: str | None = None
    steatosis_grade: str | None = None
    histopathology_summary: str | None = None
    status: str | None = None


class EndoscopyCreateRequest(BaseModel):
    patient_id: uuid.UUID
    procedure_type: str = Field(min_length=3, max_length=120)
    procedure_date: datetime
    prep_status: str = "prep_instructions_sent"
    consent_signed: bool = False
    endoscopist: str = "Dr. Kavita Rao"
    follow_up_recommendation: str = ""


class EndoscopyUpdateRequest(BaseModel):
    prep_status: str | None = None
    consent_signed: bool | None = None
    findings: str | None = None
    interventions: str | None = None
    variceal_grade: str | None = None
    status: str | None = None
    follow_up_recommendation: str | None = None


class AppointmentCreateRequest(BaseModel):
    patient_id: uuid.UUID
    department: str
    doctor_name: str
    scheduled_at: datetime
    duration_minutes: int = Field(default=20, ge=10, le=120)
    visit_type: str = "follow_up"
    slot_room: str = "OPD-1"
    notes: str = ""


class AppointmentUpdateRequest(BaseModel):
    scheduled_at: datetime | None = None
    status: str | None = None
    slot_room: str | None = None
    notes: str | None = None


class FollowUpCreateRequest(BaseModel):
    patient_id: uuid.UUID
    title: str = Field(min_length=3, max_length=200)
    due_at: datetime
    priority: str = "routine"
    preferred_language: str = "en"
    instructions_en: str = Field(min_length=5)
    instructions_hi: str = ""
    pending_investigations: list[str] = Field(default_factory=list)


class FollowUpEscalateRequest(BaseModel):
    warning_symptoms: list[str] = Field(min_length=1)
    escalate_to: str = "Dr. Kavita Rao"
    notes: str = ""
