import uuid
from datetime import date, datetime

from sqlalchemy import (
    JSON,
    Boolean,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    Uuid,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.base_mixin import TimestampMixin, UUIDPrimaryKeyMixin


class Patient(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "patients"
    __table_args__ = (
        Index("ix_patients_mrn_active", "mrn", "is_active"),
        Index("ix_patients_primary_dept", "primary_department"),
    )

    mrn: Mapped[str] = mapped_column(String(40), unique=True, nullable=False, index=True)
    deidentified_code: Mapped[str] = mapped_column(String(40), unique=True, nullable=False, index=True)
    full_name: Mapped[str] = mapped_column(String(160), nullable=False)
    date_of_birth: Mapped[date] = mapped_column(Date, nullable=False)
    gender: Mapped[str] = mapped_column(String(24), nullable=False)
    blood_group: Mapped[str] = mapped_column(String(12), default="Unknown", nullable=False)
    phone: Mapped[str] = mapped_column(String(40), default="", nullable=False)
    preferred_language: Mapped[str] = mapped_column(String(24), default="en", nullable=False)
    primary_department: Mapped[str] = mapped_column(String(64), nullable=False)
    primary_diagnosis: Mapped[str] = mapped_column(String(255), nullable=False)
    etiology: Mapped[str] = mapped_column(String(160), default="", nullable=False)
    meld_na_score: Mapped[int | None] = mapped_column(Integer, nullable=True)
    child_pugh_class: Mapped[str | None] = mapped_column(String(8), nullable=True)
    care_status: Mapped[str] = mapped_column(String(64), default="outpatient", nullable=False)
    attending_physician: Mapped[str] = mapped_column(String(160), default="", nullable=False)
    consent_clinical_ai: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    consent_research: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    is_synthetic_demo: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    allergies: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    comorbidities: Mapped[list] = mapped_column(JSON, default=list, nullable=False)

    encounters: Mapped[list["Encounter"]] = relationship("Encounter", back_populates="patient", cascade="all, delete-orphan")
    observations: Mapped[list["ClinicalObservation"]] = relationship("ClinicalObservation", back_populates="patient", cascade="all, delete-orphan")
    lab_results: Mapped[list["LaboratoryResult"]] = relationship("LaboratoryResult", back_populates="patient", cascade="all, delete-orphan")
    imaging_reports: Mapped[list["ImagingReport"]] = relationship("ImagingReport", back_populates="patient", cascade="all, delete-orphan")
    biopsy_reports: Mapped[list["BiopsyReport"]] = relationship("BiopsyReport", back_populates="patient", cascade="all, delete-orphan")
    endoscopy_reports: Mapped[list["EndoscopyReport"]] = relationship("EndoscopyReport", back_populates="patient", cascade="all, delete-orphan")
    procedures: Mapped[list["Procedure"]] = relationship("Procedure", back_populates="patient", cascade="all, delete-orphan")


class Encounter(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "encounters"
    __table_args__ = (Index("ix_encounters_patient_date", "patient_id", "encounter_date"),)

    patient_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("patients.id", ondelete="CASCADE"), nullable=False
    )
    encounter_type: Mapped[str] = mapped_column(String(40), nullable=False)
    department: Mapped[str] = mapped_column(String(64), nullable=False)
    clinician_name: Mapped[str] = mapped_column(String(160), nullable=False)
    encounter_date: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    chief_complaint: Mapped[str] = mapped_column(Text, default="", nullable=False)
    assessment_summary: Mapped[str] = mapped_column(Text, default="", nullable=False)
    plan_summary: Mapped[str] = mapped_column(Text, default="", nullable=False)
    source_system: Mapped[str] = mapped_column(String(64), default="SYNTHETIC_EHR", nullable=False)
    status: Mapped[str] = mapped_column(String(40), default="completed", nullable=False)

    patient: Mapped["Patient"] = relationship("Patient", back_populates="encounters")


class ClinicalObservation(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "clinical_observations"
    __table_args__ = (Index("ix_obs_patient_recorded", "patient_id", "recorded_at"),)

    patient_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("patients.id", ondelete="CASCADE"), nullable=False
    )
    encounter_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("encounters.id", ondelete="SET NULL"), nullable=True
    )
    category: Mapped[str] = mapped_column(String(64), nullable=False)
    observation_key: Mapped[str] = mapped_column(String(120), nullable=False)
    value_text: Mapped[str] = mapped_column(String(255), nullable=False)
    unit: Mapped[str] = mapped_column(String(40), default="", nullable=False)
    severity: Mapped[str] = mapped_column(String(32), default="normal", nullable=False)
    recorded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    recorded_by: Mapped[str] = mapped_column(String(160), default="Clinical Staff", nullable=False)

    patient: Mapped["Patient"] = relationship("Patient", back_populates="observations")


class LaboratoryResult(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "laboratory_results"
    __table_args__ = (Index("ix_lab_patient_param_date", "patient_id", "parameter_code", "collected_at"),)

    patient_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("patients.id", ondelete="CASCADE"), nullable=False
    )
    parameter_code: Mapped[str] = mapped_column(String(48), nullable=False)
    parameter_name: Mapped[str] = mapped_column(String(120), nullable=False)
    value_numeric: Mapped[float] = mapped_column(Float, nullable=False)
    unit: Mapped[str] = mapped_column(String(32), nullable=False)
    reference_low: Mapped[float | None] = mapped_column(Float, nullable=True)
    reference_high: Mapped[float | None] = mapped_column(Float, nullable=True)
    abnormal_flag: Mapped[str] = mapped_column(String(24), default="normal", nullable=False)
    collected_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    source_system: Mapped[str] = mapped_column(String(64), default="SYNTHETIC_LIS", nullable=False)

    patient: Mapped["Patient"] = relationship("Patient", back_populates="lab_results")


class ImagingReport(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "imaging_reports"
    __table_args__ = (Index("ix_imaging_patient_date", "patient_id", "study_date"),)

    patient_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("patients.id", ondelete="CASCADE"), nullable=False
    )
    modality: Mapped[str] = mapped_column(String(48), nullable=False)
    study_title: Mapped[str] = mapped_column(String(200), nullable=False)
    study_date: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    findings: Mapped[str] = mapped_column(Text, nullable=False)
    impression: Mapped[str] = mapped_column(Text, nullable=False)
    radiologist: Mapped[str] = mapped_column(String(160), default="Radiology Dept", nullable=False)
    li_rads_category: Mapped[str | None] = mapped_column(String(32), nullable=True)
    status: Mapped[str] = mapped_column(String(32), default="final", nullable=False)

    patient: Mapped["Patient"] = relationship("Patient", back_populates="imaging_reports")


class BiopsyReport(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "biopsy_reports"
    __table_args__ = (Index("ix_biopsy_patient_date", "patient_id", "biopsy_date"),)

    patient_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("patients.id", ondelete="CASCADE"), nullable=False
    )
    accession_number: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    biopsy_date: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    specimen_site: Mapped[str] = mapped_column(String(120), default="Liver Parenchyma", nullable=False)
    fibrosis_stage: Mapped[str] = mapped_column(String(40), default="Pending", nullable=False)
    inflammation_grade: Mapped[str] = mapped_column(String(40), default="Pending", nullable=False)
    steatosis_grade: Mapped[str] = mapped_column(String(40), default="N/A", nullable=False)
    histopathology_summary: Mapped[str] = mapped_column(Text, default="", nullable=False)
    structured_observations: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    ocr_confidence: Mapped[float | None] = mapped_column(Float, nullable=True)
    wsi_ready_metadata: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    pathologist: Mapped[str] = mapped_column(String(160), default="Hepatopathology Dept", nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="pending", nullable=False)

    patient: Mapped["Patient"] = relationship("Patient", back_populates="biopsy_reports")


class EndoscopyReport(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "endoscopy_reports"
    __table_args__ = (Index("ix_endoscopy_patient_date", "patient_id", "procedure_date"),)

    patient_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("patients.id", ondelete="CASCADE"), nullable=False
    )
    procedure_code: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    procedure_type: Mapped[str] = mapped_column(String(120), nullable=False)
    procedure_date: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    prep_status: Mapped[str] = mapped_column(String(32), default="completed", nullable=False)
    consent_signed: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    findings: Mapped[str] = mapped_column(Text, default="", nullable=False)
    interventions: Mapped[str] = mapped_column(Text, default="", nullable=False)
    variceal_grade: Mapped[str | None] = mapped_column(String(48), nullable=True)
    endoscopist: Mapped[str] = mapped_column(String(160), default="Endoscopy Unit", nullable=False)
    follow_up_recommendation: Mapped[str] = mapped_column(Text, default="", nullable=False)
    media_ready_metadata: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="scheduled", nullable=False)

    patient: Mapped["Patient"] = relationship("Patient", back_populates="endoscopy_reports")


class Procedure(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "procedures"

    patient_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("patients.id", ondelete="CASCADE"), nullable=False, index=True
    )
    procedure_name: Mapped[str] = mapped_column(String(200), nullable=False)
    department: Mapped[str] = mapped_column(String(64), nullable=False)
    performed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    surgeon_or_lead: Mapped[str] = mapped_column(String(160), nullable=False)
    outcome_notes: Mapped[str] = mapped_column(Text, default="", nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="completed", nullable=False)

    patient: Mapped["Patient"] = relationship("Patient", back_populates="procedures")
