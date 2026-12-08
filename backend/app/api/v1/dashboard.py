from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.dependencies import AuthenticatedUser, get_current_user, is_deidentified_only
from app.domain.enums import AgentType
from app.models import (
    AgentExecution,
    Appointment,
    ApprovalRequest,
    BiopsyReport,
    Encounter,
    EndoscopyReport,
    FollowUpTask,
    Patient,
    TransplantEvaluation,
)
from app.schemas.dashboard import (
    AgentActivitySummary,
    DashboardMetricCard,
    DashboardOverviewResponse,
    DepartmentLoadItem,
)

router = APIRouter(prefix="/dashboard", tags=["Dashboard"])

AGENT_LABELS = {
    AgentType.CLINICAL_ASSISTANT.value: "Clinical Assistant Agent",
    AgentType.LIVER_TRANSPLANT.value: "Liver Transplant Agent",
    AgentType.BIOPSY_INTELLIGENCE.value: "Biopsy Intelligence Agent",
    AgentType.ENDOSCOPY_WORKFLOW.value: "Endoscopy Workflow Agent",
    AgentType.OPD_SCHEDULING.value: "OPD Scheduling Agent",
    AgentType.PATIENT_FOLLOWUP.value: "Patient Follow-up Agent",
}

DEPARTMENT_LABELS = {
    "hepatology": "Hepatology",
    "gastroenterology": "Gastroenterology",
    "liver_surgery": "Liver Surgery",
    "endoscopy": "Endoscopy",
    "pathology": "Pathology",
    "liver_transplant": "Liver Transplant",
    "icu": "Liver ICU",
    "post_transplant": "Post-Transplant",
}


@router.get("/overview", response_model=DashboardOverviewResponse)
def get_dashboard_overview(
    department: str = Query(default="all"),
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    now = datetime.now(timezone.utc)
    day_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    day_end = day_start + timedelta(days=1)

    patient_q = select(func.count(Patient.id)).where(Patient.is_active.is_(True))
    if is_deidentified_only(current_user):
        patient_q = patient_q.where(Patient.consent_research.is_(True))
    if department != "all":
        patient_q = patient_q.where(Patient.primary_department == department)
    registered_patients = db.scalar(patient_q) or 0

    active_transplant = (
        db.scalar(
            select(func.count(TransplantEvaluation.id)).where(
                TransplantEvaluation.phase.in_(["workup", "mdt_review", "waitlist_coordination"])
            )
        )
        or 0
    )

    appt_q = select(func.count(Appointment.id)).where(
        Appointment.scheduled_at >= day_start,
        Appointment.scheduled_at < day_end,
        Appointment.status != "cancelled",
    )
    if department != "all":
        appt_q = appt_q.where(Appointment.department == department)
    todays_opd = db.scalar(appt_q) or 0

    scheduled_endo = (
        db.scalar(
            select(func.count(EndoscopyReport.id)).where(EndoscopyReport.status == "scheduled")
        )
        or 0
    )

    pending_biopsy = (
        db.scalar(
            select(func.count(BiopsyReport.id)).where(BiopsyReport.status == "pending")
        )
        or 0
    )

    overdue_followups = (
        db.scalar(
            select(func.count(FollowUpTask.id)).where(
                FollowUpTask.status.in_(["overdue", "escalated"])
            )
        )
        or 0
    )

    pending_approvals = (
        db.scalar(
            select(func.count(ApprovalRequest.id)).where(ApprovalRequest.status == "pending")
        )
        or 0
    )

    total_executions = db.scalar(select(func.count(AgentExecution.id))) or 0

    metrics = [
        DashboardMetricCard(
            key="registered_patients",
            label="Registered Patients",
            value=registered_patients,
            delta_label="Synthetic cohort",
            severity="info",
            route="/clinical-records",
        ),
        DashboardMetricCard(
            key="active_transplant",
            label="Active Transplant Workflows",
            value=active_transplant,
            delta_label="Workup & MDT",
            severity="info",
            route="/transplant",
        ),
        DashboardMetricCard(
            key="todays_opd",
            label="Today's OPD Appointments",
            value=todays_opd,
            delta_label="Across 5 OPD units",
            severity="neutral",
            route="/opd-scheduling",
        ),
        DashboardMetricCard(
            key="scheduled_endoscopy",
            label="Scheduled Endoscopies",
            value=scheduled_endo,
            delta_label="Prep & consent tracked",
            severity="neutral",
            route="/endoscopy",
        ),
        DashboardMetricCard(
            key="pending_biopsy",
            label="Pending Biopsy Reports",
            value=pending_biopsy,
            delta_label="Awaiting pathology sign-off",
            severity="warning" if pending_biopsy > 0 else "success",
            route="/biopsy",
        ),
        DashboardMetricCard(
            key="overdue_followups",
            label="Overdue / Escalated Follow-ups",
            value=overdue_followups,
            delta_label="Requires clinical review",
            severity="critical" if overdue_followups > 0 else "success",
            route="/follow-up",
        ),
        DashboardMetricCard(
            key="pending_approvals",
            label="Pending Human Approvals",
            value=pending_approvals,
            delta_label="HITL governance gate",
            severity="warning" if pending_approvals > 0 else "success",
            route="/approvals",
        ),
        DashboardMetricCard(
            key="agent_activity",
            label="AI Agent Executions",
            value=total_executions,
            delta_label="LangGraph traced runs",
            severity="info",
            route="/agent-monitor",
        ),
    ]

    # Department load breakdown
    department_load: list[DepartmentLoadItem] = []
    for dept_key, dept_label in DEPARTMENT_LABELS.items():
        p_count = (
            db.scalar(
                select(func.count(Patient.id)).where(
                    Patient.primary_department == dept_key, Patient.is_active.is_(True)
                )
            )
            or 0
        )
        o_count = (
            db.scalar(
                select(func.count(Appointment.id)).where(
                    Appointment.department == dept_key,
                    Appointment.scheduled_at >= day_start,
                    Appointment.scheduled_at < day_end,
                )
            )
            or 0
        )
        department_load.append(
            DepartmentLoadItem(
                department=dept_key,
                label=dept_label,
                active_patients=p_count,
                opd_today=o_count,
                pending_tasks=p_count + o_count,
            )
        )

    # Agent activity breakdown
    executions = db.scalars(
        select(AgentExecution).order_by(AgentExecution.created_at.desc()).limit(50)
    ).all()
    agent_activity: list[AgentActivitySummary] = []
    for agent_key, display in AGENT_LABELS.items():
        matched = [e for e in executions if agent_key in (e.routed_agents or [])]
        count = len(matched)
        avg_lat = round(sum(e.latency_ms for e in matched) / count, 1) if count else 0.0
        succ = round(
            (sum(1 for e in matched if e.status == "completed") / count) * 100.0, 1
        ) if count else 100.0
        agent_activity.append(
            AgentActivitySummary(
                agent_name=agent_key,
                display_name=display,
                executions_count=count,
                avg_latency_ms=avg_lat,
                success_rate=succ,
            )
        )

    recent_exec_items = [
        {
            "id": str(e.id),
            "intent": e.detected_intent,
            "routed_agents": e.routed_agents,
            "status": e.status,
            "latency_ms": e.latency_ms,
            "output_summary": e.output_summary,
            "created_at": e.created_at.isoformat(),
        }
        for e in executions[:5]
    ]

    urgent_tasks = db.scalars(
        select(FollowUpTask)
        .where(FollowUpTask.status.in_(["overdue", "escalated"]))
        .order_by(FollowUpTask.due_at.asc())
        .limit(5)
    ).all()
    urgent_queues = [
        {
            "id": str(t.id),
            "title": t.title,
            "status": t.status,
            "priority": t.priority,
            "escalated_to": t.escalated_to,
            "warning_symptoms": t.warning_symptoms_reported,
            "due_at": t.due_at.isoformat(),
        }
        for t in urgent_tasks
    ]

    deidentified = is_deidentified_only(current_user)
    all_patients = db.scalars(
        select(Patient).where(Patient.is_active.is_(True))
    ).all()
    pt_lookup = {
        p.id: {
            "id": str(p.id),
            "mrn": p.deidentified_code if deidentified else p.mrn,
            "name": f"Subject {p.deidentified_code}" if deidentified else p.full_name,
            "meld_na": p.meld_na_score,
            "child_pugh": p.child_pugh_class,
            "diagnosis": p.primary_diagnosis,
            "care_status": p.care_status,
        }
        for p in all_patients
    }

    appts = db.scalars(
        select(Appointment).order_by(Appointment.scheduled_at.asc()).limit(10)
    ).all()
    todays_schedule = [
        {
            "id": str(a.id),
            "patient_id": str(a.patient_id),
            "patient_name": pt_lookup.get(a.patient_id, {}).get("name", "Patient"),
            "mrn": pt_lookup.get(a.patient_id, {}).get("mrn", ""),
            "time": a.scheduled_at.strftime("%I:%M %p"),
            "visit_type": a.visit_type.replace("_", " ").title(),
            "department": a.department.replace("_", " ").title(),
            "doctor_name": "Clinic Physician" if deidentified else a.doctor_name,
            "status": a.status,
        }
        for a in appts[:5]
    ]
    upcoming_consultations = [
        {
            "id": str(a.id),
            "patient_id": str(a.patient_id),
            "patient_name": pt_lookup.get(a.patient_id, {}).get("name", "Patient"),
            "time": a.scheduled_at.strftime("%I:%M %p"),
            "visit_type": a.notes or a.visit_type.replace("_", " ").title(),
            "department": a.department,
        }
        for a in appts[:4]
    ]

    recent_encounters = db.scalars(
        select(Encounter).order_by(Encounter.encounter_date.desc()).limit(4)
    ).all()
    recent_notes = [
        {
            "id": str(enc.id),
            "patient_id": str(enc.patient_id),
            "patient_name": pt_lookup.get(enc.patient_id, {}).get("name", "Patient"),
            "summary": enc.assessment_summary,
            "date": enc.encounter_date.strftime("%d %b %Y, %I:%M %p"),
            "department": enc.department,
        }
        for enc in recent_encounters
    ]

    # Risk alerts derived from high MELD-Na / ICU / Escalated synthetic patients
    high_risk_pts = sorted(
        [p for p in all_patients if (not deidentified or p.consent_research)],
        key=lambda x: x.meld_na_score or 0,
        reverse=True,
    )[:3]
    risk_alerts = [
        {
            "patient_id": str(p.id),
            "patient_name": pt_lookup[p.id]["name"],
            "mrn": pt_lookup[p.id]["mrn"],
            "risk_level": "High Risk" if (p.meld_na_score or 0) >= 22 else "Medium Risk",
            "reason": f"MELD-Na {p.meld_na_score or 'N/A'} · {p.primary_diagnosis[:52]}",
        }
        for p in high_risk_pts
    ]

    queue_status_breakdown = [
        {"label": "Outpatient / Waiting", "count": sum(1 for p in all_patients if p.care_status == "outpatient"), "color": "#2563EB"},
        {"label": "Transplant Eval", "count": sum(1 for p in all_patients if p.care_status == "transplant_evaluation"), "color": "#0EA5E9"},
        {"label": "Post-Transplant", "count": sum(1 for p in all_patients if p.care_status == "post_transplant"), "color": "#10B981"},
        {"label": "ICU / Surgical", "count": sum(1 for p in all_patients if p.care_status in {"icu_inpatient", "surgical_workup", "daycare_procedure"}), "color": "#F59E0B"},
    ]

    return DashboardOverviewResponse(
        synthetic_demo_banner="SYNTHETIC DEMONSTRATION ENVIRONMENT — Figures reflect fictional seeded liver hospital records for validation and workflow testing only.",
        department_filter=department,
        metrics=metrics,
        department_load=department_load,
        agent_activity=agent_activity,
        recent_executions=recent_exec_items,
        urgent_queues=urgent_queues,
        todays_schedule=todays_schedule,
        upcoming_consultations=upcoming_consultations,
        recent_notes=recent_notes,
        risk_alerts=risk_alerts,
        queue_status_breakdown=queue_status_breakdown,
        generated_at=now,
    )
