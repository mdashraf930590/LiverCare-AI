import uuid
from datetime import datetime

from pydantic import BaseModel, Field

from app.schemas.patient import (
    BiopsyReportItem,
    EncounterItem,
    EndoscopyReportItem,
    ImagingReportItem,
    LabResultItem,
    PatientSummary,
)


class LabSeriesPoint(BaseModel):
    collected_at: datetime
    value_numeric: float
    abnormal_flag: str
    source_system: str


class LabParameterTrend(BaseModel):
    parameter_code: str
    parameter_name: str
    unit: str
    reference_low: float | None
    reference_high: float | None
    latest_value: float
    previous_value: float | None
    delta: float | None
    latest_flag: str
    latest_collected_at: datetime
    points: list[LabSeriesPoint]


class TimelineEventItem(BaseModel):
    id: str
    event_type: str  # encounter, lab_panel, imaging, biopsy, endoscopy, procedure, transplant, appointment, followup, document
    title: str
    subtitle: str
    department: str
    status: str
    occurred_at: datetime
    details: dict = Field(default_factory=dict)


class ObservationItem(BaseModel):
    id: uuid.UUID
    category: str
    observation_key: str
    value_text: str
    unit: str
    severity: str
    recorded_at: datetime
    recorded_by: str


class Patient360Response(BaseModel):
    patient: PatientSummary
    lab_trends: list[LabParameterTrend]
    timeline: list[TimelineEventItem]
    encounters: list[EncounterItem]
    observations: list[ObservationItem]
    imaging_reports: list[ImagingReportItem]
    biopsy_reports: list[BiopsyReportItem]
    endoscopy_reports: list[EndoscopyReportItem]
    transplant_evaluations: list[dict]
    appointments: list[dict]
    follow_up_tasks: list[dict]
    documents: list[dict]
    synthetic_demo: bool = True


class LabCreateRequest(BaseModel):
    parameter_code: str
    value_numeric: float
    collected_at: datetime | None = None
    source_system: str = "MANUAL_CLINICAL_ENTRY"
