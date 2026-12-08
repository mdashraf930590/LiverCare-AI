import uuid
from datetime import datetime

from sqlalchemy import JSON, Boolean, DateTime, ForeignKey, Index, Integer, String, Text, Uuid
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base
from app.models.base_mixin import TimestampMixin, UUIDPrimaryKeyMixin


class TransplantEvaluation(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "transplant_evaluations"
    __table_args__ = (Index("ix_transplant_patient_phase", "patient_id", "phase"),)

    patient_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("patients.id", ondelete="CASCADE"), nullable=False
    )
    evaluation_code: Mapped[str] = mapped_column(String(48), unique=True, nullable=False)
    phase: Mapped[str] = mapped_column(String(48), nullable=False)  # workup, mdt_review, waitlist_coordination, post_transplant
    donor_pathway: Mapped[str] = mapped_column(String(48), default="living_related", nullable=False)
    meld_na_at_eval: Mapped[int] = mapped_column(Integer, default=15, nullable=False)
    mdt_review_status: Mapped[str] = mapped_column(String(48), default="pending_review", nullable=False)
    coordinator_name: Mapped[str] = mapped_column(String(160), nullable=False)
    investigations_checklist: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    specialist_clearances: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    missing_documents: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    coordinator_tasks: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    notes: Mapped[str] = mapped_column(Text, default="", nullable=False)
    next_review_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class Appointment(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "appointments"
    __table_args__ = (Index("ix_appt_dept_time", "department", "scheduled_at"),)

    patient_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("patients.id", ondelete="CASCADE"), nullable=False, index=True
    )
    appointment_code: Mapped[str] = mapped_column(String(48), unique=True, nullable=False)
    department: Mapped[str] = mapped_column(String(64), nullable=False)
    doctor_name: Mapped[str] = mapped_column(String(160), nullable=False)
    scheduled_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    duration_minutes: Mapped[int] = mapped_column(Integer, default=20, nullable=False)
    visit_type: Mapped[str] = mapped_column(String(48), default="follow_up", nullable=False)
    slot_room: Mapped[str] = mapped_column(String(64), default="OPD-1", nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="scheduled", nullable=False)
    notes: Mapped[str] = mapped_column(Text, default="", nullable=False)


class FollowUpTask(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "follow_up_tasks"
    __table_args__ = (Index("ix_followup_status_due", "status", "due_at"),)

    patient_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("patients.id", ondelete="CASCADE"), nullable=False, index=True
    )
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    due_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="pending", nullable=False)
    priority: Mapped[str] = mapped_column(String(24), default="routine", nullable=False)
    preferred_language: Mapped[str] = mapped_column(String(16), default="en", nullable=False)
    instructions_en: Mapped[str] = mapped_column(Text, default="", nullable=False)
    instructions_hi: Mapped[str] = mapped_column(Text, default="", nullable=False)
    pending_investigations: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    warning_symptoms_reported: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    escalated_to: Mapped[str | None] = mapped_column(String(160), nullable=True)
    approved_by_clinician: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)


class Notification(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "notifications"
    __table_args__ = (Index("ix_notif_role_read", "target_role", "is_read"),)

    target_role: Mapped[str | None] = mapped_column(String(64), nullable=True)
    target_user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=True
    )
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    message: Mapped[str] = mapped_column(Text, nullable=False)
    severity: Mapped[str] = mapped_column(String(24), default="info", nullable=False)
    category: Mapped[str] = mapped_column(String(48), default="workflow", nullable=False)
    link_path: Mapped[str] = mapped_column(String(255), default="/dashboard", nullable=False)
    is_read: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
