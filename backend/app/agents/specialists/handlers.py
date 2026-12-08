from typing import Any
import uuid

from app.agents.tools.registry import LeastPrivilegeToolRunner
from app.domain.enums import AgentType


def run_specialist(
    agent_name: str,
    *,
    runner: LeastPrivilegeToolRunner,
    patient_id: uuid.UUID | None,
    request_text: str,
    department: str,
) -> dict[str, Any]:
    """Execute one of the 6 specialised liver hospital agents using least-privilege tools."""
    facts: list[str] = []
    missing: list[str] = []
    review_items: list[str] = []
    citations: list[dict] = []
    card: dict[str, Any] = {"agent": agent_name, "highlights": []}

    if agent_name == AgentType.CLINICAL_ASSISTANT.value:
        if patient_id:
            ov = runner.get_patient_overview(agent_name, patient_id)
            if ov.get("authorized") and ov.get("found"):
                facts.append(
                    f"Patient {ov['mrn']} ({ov['name']}): {ov['diagnosis']} | Etiology: {ov['etiology']} | MELD-Na: {ov.get('meld_na')} | CTP: {ov.get('child_pugh') or 'N/A'}."
                )
                card["highlights"].append(f"Diagnosis: {ov['diagnosis']}")
                for img in ov.get("imaging", [])[:2]:
                    facts.append(f"Imaging ({img['date']}, {img['modality']}): {img['impression']}")
            elif ov.get("authorized"):
                missing.append("Requested patient record could not be retrieved under active scope.")

            labs = runner.get_longitudinal_labs(agent_name, patient_id)
            if labs.get("authorized"):
                abnormal = [t for t in labs.get("trends", []) if t["flag"] != "normal"]
                for t in labs.get("trends", [])[:6]:
                    delta_txt = f" (Δ {t['delta']:+})" if t["delta"] is not None else ""
                    facts.append(
                        f"Lab {t['code']}: {t['latest']} {t['unit']} [{t['flag'].upper()}]{delta_txt}"
                    )
                if abnormal:
                    card["highlights"].append(
                        f"{len(abnormal)} abnormal biomarker(s): " + ", ".join(a["code"] for a in abnormal[:5])
                    )
                if labs.get("missing_parameters"):
                    missing.append(
                        "Missing lab markers: " + ", ".join(labs["missing_parameters"])
                    )
        else:
            missing.append("No specific patient selected; queried general clinical guidelines.")

        rag = runner.search_knowledge(agent_name, request_text)
        if rag.get("authorized") and not rag.get("insufficient_evidence"):
            citations.extend(rag.get("citations", []))
            card["highlights"].append(f"Grounded in {len(rag.get('citations', []))} SOP citation(s)")
        review_items.append("Clinician verification required for longitudinal assessment and care plan.")

    elif agent_name == AgentType.LIVER_TRANSPLANT.value:
        tx = runner.get_transplant_evaluations(agent_name, patient_id)
        if tx.get("authorized"):
            evals = tx.get("evaluations", [])
            if not evals:
                missing.append("No active liver transplant evaluation found for current scope.")
            for ev in evals:
                facts.append(
                    f"Transplant {ev['evaluation_code']} ({ev['phase']}): MDT status={ev['mdt_review_status']}, MELD-Na={ev['meld_na_at_eval']}."
                )
                if ev["missing_documents"]:
                    missing.extend([f"Missing Tx doc ({ev['evaluation_code']}): {d}" for d in ev["missing_documents"]])
                card["highlights"].append(
                    f"{ev['evaluation_code']} · {ev['phase']} · {len(ev['missing_documents'])} missing doc(s)"
                )
        review_items.append(
            "Safety Guardrail: Transplant eligibility and organ allocation decisions remain strictly with the Liver Transplant MDT Board."
        )

    elif agent_name == AgentType.BIOPSY_INTELLIGENCE.value:
        bx = runner.get_biopsy_reports(agent_name, patient_id)
        if bx.get("authorized"):
            reports = bx.get("biopsies", [])
            pending = [r for r in reports if r["status"] == "pending"]
            for r in reports[:4]:
                facts.append(
                    f"Biopsy {r['accession_number']} ({r['date']}): Fibrosis={r['fibrosis_stage']}, Activity={r['inflammation_grade']}, Status={r['status']}."
                )
            if pending:
                review_items.append(f"{len(pending)} pending biopsy report(s) await pathologist sign-off.")
            card["highlights"].append(f"{len(reports)} biopsy report(s) analysed ({len(pending)} pending)")

    elif agent_name == AgentType.ENDOSCOPY_WORKFLOW.value:
        en = runner.get_endoscopy_workflows(agent_name, patient_id)
        if en.get("authorized"):
            procs = en.get("procedures", [])
            unconsented = [p for p in procs if not p["consent_signed"]]
            for p in procs[:4]:
                facts.append(
                    f"Endoscopy {p['procedure_code']} ({p['procedure_type']}): status={p['status']}, prep={p['prep_status']}, consent={'Signed' if p['consent_signed'] else 'MISSING'}."
                )
            if unconsented:
                missing.append(f"{len(unconsented)} scheduled endoscopy procedure(s) missing signed consent.")
            card["highlights"].append(f"{len(procs)} endoscopy workflow(s) tracked")

    elif agent_name == AgentType.OPD_SCHEDULING.value:
        opd = runner.get_opd_appointments(agent_name, patient_id, department)
        if opd.get("authorized"):
            appts = opd.get("appointments", [])
            for a in appts[:5]:
                facts.append(
                    f"OPD {a['code']} ({a['department']}): {a['scheduled_at'][:16]} in {a['slot_room']} ({a['status']})."
                )
            card["highlights"].append(f"{len(appts)} OPD slot(s) retrieved across liver clinics")

    elif agent_name == AgentType.PATIENT_FOLLOWUP.value:
        fu = runner.get_followup_tasks(agent_name, patient_id)
        if fu.get("authorized"):
            tasks = fu.get("followups", [])
            escalated = [t for t in tasks if t["status"] in {"escalated", "overdue"}]
            for t in tasks[:4]:
                facts.append(
                    f"Follow-up '{t['title']}': status={t['status']}, priority={t['priority']}, clinician_approved={t['approved_by_clinician']}."
                )
                if t.get("warning_symptoms"):
                    review_items.append(
                        f"Escalated warning symptoms: {', '.join(t['warning_symptoms'])} -> {t.get('escalated_to') or 'Duty Hepatologist'}"
                    )
            card["highlights"].append(
                f"{len(tasks)} follow-up task(s) ({len(escalated)} overdue/escalated); EN/HI guidance ready for approval"
            )
            review_items.append(
                "Clinician approval required before issuing bilingual (EN/HI) patient instructions; no autonomous diagnosing or prescribing."
            )

    return {
        "facts": facts,
        "missing": missing,
        "review_items": review_items,
        "citations": citations,
        "card": card,
    }
