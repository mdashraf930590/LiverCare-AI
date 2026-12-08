from collections import defaultdict
import time
from typing import Any
import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.domain.enums import PermissionCode, RoleName
from app.models import (
    Appointment,
    BiopsyReport,
    Encounter,
    EndoscopyReport,
    FollowUpTask,
    ImagingReport,
    LaboratoryResult,
    Patient,
    TransplantEvaluation,
)
from app.services.rag_service import query_knowledge_base

ALL_11_LABS = [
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


class LeastPrivilegeToolRunner:
    """Executes domain tools with strict per-tool RBAC permission checks and full invocation tracing."""

    def __init__(self, db: Session, *, user_role: str, user_permissions: set[str]):
        self.db = db
        self.user_role = user_role
        self.user_permissions = user_permissions
        self.deidentified = (
            user_role == RoleName.RESEARCHER.value
            or PermissionCode.PATIENTS_READ.value not in user_permissions
        )
        self.invocations: list[dict[str, Any]] = []

    def _run_tool(
        self,
        *,
        agent_name: str,
        tool_name: str,
        required_any: set[str],
        input_summary: dict[str, Any],
        fn,
    ) -> dict[str, Any]:
        t0 = time.perf_counter()
        authorized = bool(self.user_permissions & required_any)
        if not authorized:
            dur = round((time.perf_counter() - t0) * 1000, 2)
            self.invocations.append(
                {
                    "agent_name": agent_name,
                    "tool_name": tool_name,
                    "rbac_authorized": False,
                    "status": "denied",
                    "duration_ms": dur,
                    "input_summary": input_summary,
                    "output_summary": {"error": f"RBAC denied for role '{self.user_role}'"},
                }
            )
            return {"authorized": False, "error": "Insufficient permissions for tool."}

        result = fn()
        dur = round((time.perf_counter() - t0) * 1000, 2)
        self.invocations.append(
            {
                "agent_name": agent_name,
                "tool_name": tool_name,
                "rbac_authorized": True,
                "status": "success",
                "duration_ms": dur,
                "input_summary": input_summary,
                "output_summary": result.get("_summary", {"ok": True}),
            }
        )
        return {"authorized": True, **result}

    def get_patient_overview(self, agent_name: str, patient_id: uuid.UUID) -> dict[str, Any]:
        return self._run_tool(
            agent_name=agent_name,
            tool_name="get_patient_overview",
            required_any={PermissionCode.PATIENTS_READ.value, PermissionCode.PATIENTS_READ_DEIDENTIFIED.value},
            input_summary={"patient_id": str(patient_id)},
            fn=lambda: self._fetch_patient_overview(patient_id),
        )

    def _fetch_patient_overview(self, patient_id: uuid.UUID) -> dict[str, Any]:
        p = self.db.scalar(select(Patient).where(Patient.id == patient_id, Patient.is_active.is_(True)))
        if not p or (self.deidentified and not p.consent_research):
            return {"found": False, "_summary": {"found": False}}
        encounters = self.db.scalars(
            select(Encounter).where(Encounter.patient_id == p.id).order_by(Encounter.encounter_date.desc()).limit(5)
        ).all()
        imaging = self.db.scalars(
            select(ImagingReport).where(ImagingReport.patient_id == p.id).order_by(ImagingReport.study_date.desc()).limit(5)
        ).all()
        display_name = f"Subject {p.deidentified_code}" if self.deidentified else p.full_name
        display_mrn = p.deidentified_code if self.deidentified else p.mrn
        return {
            "found": True,
            "mrn": display_mrn,
            "name": display_name,
            "diagnosis": p.primary_diagnosis,
            "etiology": p.etiology,
            "meld_na": p.meld_na_score,
            "child_pugh": p.child_pugh_class,
            "care_status": p.care_status,
            "preferred_language": p.preferred_language,
            "encounters": [
                {
                    "date": e.encounter_date.date().isoformat(),
                    "type": e.encounter_type,
                    "assessment": e.assessment_summary,
                    "plan": e.plan_summary,
                }
                for e in encounters
            ],
            "imaging": [
                {
                    "date": i.study_date.date().isoformat(),
                    "modality": i.modality,
                    "impression": i.impression,
                    "li_rads": i.li_rads_category,
                }
                for i in imaging
            ],
            "_summary": {"found": True, "encounters": len(encounters), "imaging": len(imaging)},
        }

    def get_longitudinal_labs(self, agent_name: str, patient_id: uuid.UUID) -> dict[str, Any]:
        return self._run_tool(
            agent_name=agent_name,
            tool_name="get_longitudinal_labs",
            required_any={PermissionCode.LABS_READ.value},
            input_summary={"patient_id": str(patient_id)},
            fn=lambda: self._fetch_labs(patient_id),
        )

    def _fetch_labs(self, patient_id: uuid.UUID) -> dict[str, Any]:
        rows = self.db.scalars(
            select(LaboratoryResult)
            .where(LaboratoryResult.patient_id == patient_id)
            .order_by(LaboratoryResult.collected_at.asc())
        ).all()
        grouped: dict[str, list[LaboratoryResult]] = defaultdict(list)
        for r in rows:
            grouped[r.parameter_code].append(r)

        trends = []
        missing = []
        for code in ALL_11_LABS:
            pts = grouped.get(code, [])
            if not pts:
                missing.append(code)
                continue
            latest = pts[-1]
            prev = pts[-2] if len(pts) > 1 else None
            delta = round(latest.value_numeric - prev.value_numeric, 2) if prev else None
            trends.append(
                {
                    "code": code,
                    "name": latest.parameter_name,
                    "latest": latest.value_numeric,
                    "previous": prev.value_numeric if prev else None,
                    "delta": delta,
                    "unit": latest.unit,
                    "flag": latest.abnormal_flag,
                    "series": [f"{p.value_numeric} ({p.collected_at.date().isoformat()})" for p in pts],
                }
            )
        return {
            "trends": trends,
            "missing_parameters": missing,
            "_summary": {"total_readings": len(rows), "parameters_present": len(trends)},
        }

    def search_knowledge(self, agent_name: str, query: str) -> dict[str, Any]:
        return self._run_tool(
            agent_name=agent_name,
            tool_name="search_medical_knowledge",
            required_any={PermissionCode.KNOWLEDGE_READ.value},
            input_summary={"query": query[:120]},
            fn=lambda: self._search_rag(query),
        )

    def _search_rag(self, query: str) -> dict[str, Any]:
        res = query_knowledge_base(
            self.db,
            query=query,
            user_role=self.user_role,
            require_deidentified=self.deidentified,
            top_k=3,
        )
        return {
            "insufficient_evidence": res.insufficient_evidence,
            "citations": [c.model_dump() for c in res.citations],
            "answer": res.answer,
            "_summary": {"citations": len(res.citations), "insufficient_evidence": res.insufficient_evidence},
        }

    def get_transplant_evaluations(self, agent_name: str, patient_id: uuid.UUID | None) -> dict[str, Any]:
        return self._run_tool(
            agent_name=agent_name,
            tool_name="get_transplant_evaluations",
            required_any={PermissionCode.TRANSPLANT_READ.value},
            input_summary={"patient_id": str(patient_id) if patient_id else "all"},
            fn=lambda: self._fetch_transplants(patient_id),
        )

    def _fetch_transplants(self, patient_id: uuid.UUID | None) -> dict[str, Any]:
        q = select(TransplantEvaluation)
        if patient_id:
            q = q.where(TransplantEvaluation.patient_id == patient_id)
        rows = self.db.scalars(q.order_by(TransplantEvaluation.updated_at.desc())).all()
        items = [
            {
                "evaluation_code": t.evaluation_code,
                "phase": t.phase,
                "donor_pathway": t.donor_pathway,
                "meld_na_at_eval": t.meld_na_at_eval,
                "mdt_review_status": t.mdt_review_status,
                "missing_documents": t.missing_documents,
                "investigations_checklist": t.investigations_checklist,
                "coordinator_tasks": t.coordinator_tasks,
            }
            for t in rows
        ]
        return {"evaluations": items, "_summary": {"count": len(items)}}

    def get_biopsy_reports(self, agent_name: str, patient_id: uuid.UUID | None) -> dict[str, Any]:
        return self._run_tool(
            agent_name=agent_name,
            tool_name="get_biopsy_reports",
            required_any={PermissionCode.BIOPSY_READ.value},
            input_summary={"patient_id": str(patient_id) if patient_id else "all"},
            fn=lambda: self._fetch_biopsies(patient_id),
        )

    def _fetch_biopsies(self, patient_id: uuid.UUID | None) -> dict[str, Any]:
        q = select(BiopsyReport)
        if patient_id:
            q = q.where(BiopsyReport.patient_id == patient_id)
        rows = self.db.scalars(q.order_by(BiopsyReport.biopsy_date.desc())).all()
        items = [
            {
                "accession_number": b.accession_number,
                "date": b.biopsy_date.date().isoformat(),
                "fibrosis_stage": b.fibrosis_stage,
                "inflammation_grade": b.inflammation_grade,
                "steatosis_grade": b.steatosis_grade,
                "summary": b.histopathology_summary,
                "status": b.status,
                "ocr_confidence": b.ocr_confidence,
            }
            for b in rows
        ]
        return {"biopsies": items, "_summary": {"count": len(items)}}

    def get_endoscopy_workflows(self, agent_name: str, patient_id: uuid.UUID | None) -> dict[str, Any]:
        return self._run_tool(
            agent_name=agent_name,
            tool_name="get_endoscopy_workflows",
            required_any={PermissionCode.ENDOSCOPY_READ.value},
            input_summary={"patient_id": str(patient_id) if patient_id else "all"},
            fn=lambda: self._fetch_endoscopy(patient_id),
        )

    def _fetch_endoscopy(self, patient_id: uuid.UUID | None) -> dict[str, Any]:
        q = select(EndoscopyReport)
        if patient_id:
            q = q.where(EndoscopyReport.patient_id == patient_id)
        rows = self.db.scalars(q.order_by(EndoscopyReport.procedure_date.desc())).all()
        items = [
            {
                "procedure_code": e.procedure_code,
                "procedure_type": e.procedure_type,
                "date": e.procedure_date.isoformat(),
                "prep_status": e.prep_status,
                "consent_signed": e.consent_signed,
                "variceal_grade": e.variceal_grade,
                "findings": e.findings,
                "status": e.status,
            }
            for e in rows
        ]
        return {"procedures": items, "_summary": {"count": len(items)}}

    def get_opd_appointments(self, agent_name: str, patient_id: uuid.UUID | None, department: str) -> dict[str, Any]:
        return self._run_tool(
            agent_name=agent_name,
            tool_name="get_opd_appointments",
            required_any={PermissionCode.OPD_READ.value},
            input_summary={"patient_id": str(patient_id) if patient_id else "all", "department": department},
            fn=lambda: self._fetch_opd(patient_id, department),
        )

    def _fetch_opd(self, patient_id: uuid.UUID | None, department: str) -> dict[str, Any]:
        q = select(Appointment)
        if patient_id:
            q = q.where(Appointment.patient_id == patient_id)
        if department != "all":
            q = q.where(Appointment.department == department)
        rows = self.db.scalars(q.order_by(Appointment.scheduled_at.asc())).all()
        items = [
            {
                "code": a.appointment_code,
                "department": a.department,
                "doctor": "Clinic Physician" if self.deidentified else a.doctor_name,
                "scheduled_at": a.scheduled_at.isoformat(),
                "slot_room": a.slot_room,
                "status": a.status,
            }
            for a in rows
        ]
        return {"appointments": items, "_summary": {"count": len(items)}}

    def get_followup_tasks(self, agent_name: str, patient_id: uuid.UUID | None) -> dict[str, Any]:
        return self._run_tool(
            agent_name=agent_name,
            tool_name="get_followup_tasks",
            required_any={PermissionCode.FOLLOWUP_READ.value},
            input_summary={"patient_id": str(patient_id) if patient_id else "all"},
            fn=lambda: self._fetch_followups(patient_id),
        )

    def _fetch_followups(self, patient_id: uuid.UUID | None) -> dict[str, Any]:
        q = select(FollowUpTask)
        if patient_id:
            q = q.where(FollowUpTask.patient_id == patient_id)
        rows = self.db.scalars(q.order_by(FollowUpTask.due_at.asc())).all()
        items = [
            {
                "title": f.title,
                "status": f.status,
                "priority": f.priority,
                "due_at": f.due_at.isoformat(),
                "warning_symptoms": f.warning_symptoms_reported,
                "escalated_to": f.escalated_to,
                "instructions_en": f.instructions_en,
                "instructions_hi": f.instructions_hi,
                "approved_by_clinician": f.approved_by_clinician,
            }
            for f in rows
        ]
        return {"followups": items, "_summary": {"count": len(items)}}
