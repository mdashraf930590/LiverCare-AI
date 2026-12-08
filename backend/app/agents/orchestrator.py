import time
from typing import Any, TypedDict
import uuid

from langgraph.graph import END, START, StateGraph
from sqlalchemy.orm import Session

from app.agents.llm_provider import LLMProvider
from app.agents.specialists.handlers import run_specialist
from app.agents.tools.registry import LeastPrivilegeToolRunner
from app.core.security_guards import scan_for_prompt_injection
from app.domain.enums import AgentType, ApprovalCategory, ApprovalStatus


class OrchestratorState(TypedDict):
    request_text: str
    patient_id: str | None
    department: str
    user_role: str
    create_approval: bool
    step_count: int
    max_steps: int
    detected_intent: str
    routed_agents: list[str]
    agent_queue: list[str]
    trace_steps: list[dict[str, Any]]
    source_derived_facts: list[str]
    missing_information: list[str]
    items_requiring_clinician_review: list[str]
    citations: list[dict[str, Any]]
    agent_cards: list[dict[str, Any]]
    final_answer: str
    llm_provider: str
    token_usage: int


ROUTING_KEYWORDS: dict[str, list[str]] = {
    AgentType.CLINICAL_ASSISTANT.value: [
        "lab", "labs", "bilirubin", "alt", "ast", "inr", "albumin", "meld", "child-pugh",
        "summary", "history", "patient 360", "imaging", "mri", "ct", "clinical",
    ],
    AgentType.LIVER_TRANSPLANT.value: [
        "transplant", "mdt", "donor", "ldlt", "ddlt", "waitlist", "workup", "clearance",
    ],
    AgentType.BIOPSY_INTELLIGENCE.value: [
        "biopsy", "histopathology", "fibrosis", "metavir", "ishak", "pathology", "steatosis",
    ],
    AgentType.ENDOSCOPY_WORKFLOW.value: [
        "endoscopy", "evl", "ercp", "varices", "variceal", "ogd", "consent", "npo",
    ],
    AgentType.OPD_SCHEDULING.value: [
        "opd", "appointment", "schedule", "slot", "reschedule", "cancel", "booking", "clinic",
    ],
    AgentType.PATIENT_FOLLOWUP.value: [
        "follow-up", "followup", "discharge", "hindi", "bilingual", "reminder", "symptom", "escalat",
    ],
}


def classify_intent_and_agents(text: str) -> tuple[str, list[str]]:
    lowered = text.lower()
    matched: list[str] = []
    for agent_name, kws in ROUTING_KEYWORDS.items():
        if any(kw in lowered for kw in kws):
            matched.append(agent_name)
    if not matched:
        matched = [AgentType.CLINICAL_ASSISTANT.value]
    if len(matched) > 1:
        intent = f"multi_agent_{'_'.join(a.split('_')[0] for a in matched[:3])}"
    else:
        intent = f"single_agent_{matched[0]}"
    return intent, matched


def run_langgraph_orchestration(
    db: Session,
    *,
    request_text: str,
    user_id: uuid.UUID,
    user_role: str,
    user_permissions: set[str],
    patient_id: uuid.UUID | None,
    department: str = "all",
    create_approval_if_applicable: bool = True,
) -> dict[str, Any]:
    start_ts = time.perf_counter()
    scan_for_prompt_injection(request_text)

    runner = LeastPrivilegeToolRunner(
        db, user_role=user_role, user_permissions=user_permissions
    )
    llm = LLMProvider()

    def supervisor_node(state: OrchestratorState) -> dict[str, Any]:
        intent, agents = classify_intent_and_agents(state["request_text"])
        trace = list(state["trace_steps"])
        trace.append(
            {
                "step": "supervisor_intent_routing",
                "agent": AgentType.ORCHESTRATOR.value,
                "status": "completed",
                "detail": f"Intent '{intent}' -> routed to {', '.join(agents)}",
            }
        )
        return {
            "detected_intent": intent,
            "routed_agents": agents,
            "agent_queue": list(agents),
            "trace_steps": trace,
            "step_count": state["step_count"] + 1,
        }

    def specialist_node(state: OrchestratorState) -> dict[str, Any]:
        queue = list(state["agent_queue"])
        if not queue:
            return {}
        current = queue.pop(0)
        p_uuid = uuid.UUID(state["patient_id"]) if state["patient_id"] else None
        out = run_specialist(
            current,
            runner=runner,
            patient_id=p_uuid,
            request_text=state["request_text"],
            department=state["department"],
        )
        trace = list(state["trace_steps"])
        trace.append(
            {
                "step": f"specialist_{current}",
                "agent": current,
                "status": "completed",
                "detail": f"Extracted {len(out['facts'])} fact(s), {len(out['missing'])} missing item(s)",
            }
        )
        return {
            "agent_queue": queue,
            "step_count": state["step_count"] + 1,
            "trace_steps": trace,
            "source_derived_facts": state["source_derived_facts"] + out["facts"],
            "missing_information": state["missing_information"] + out["missing"],
            "items_requiring_clinician_review": state["items_requiring_clinician_review"] + out["review_items"],
            "citations": state["citations"] + out["citations"],
            "agent_cards": state["agent_cards"] + [out["card"]],
        }

    def route_after_specialist(state: OrchestratorState) -> str:
        if state["agent_queue"] and state["step_count"] < state["max_steps"]:
            return "specialist"
        return "consolidator"

    def consolidator_node(state: OrchestratorState) -> dict[str, Any]:
        facts = state["source_derived_facts"]
        missing = state["missing_information"]
        review = state["items_requiring_clinician_review"]
        sections = []
        if facts:
            sections.append("Source-Derived Clinical Facts:\n- " + "\n- ".join(facts[:12]))
        else:
            sections.append(
                "Source-Derived Clinical Facts:\n- No matching clinical records found under your current access permissions."
            )
        if missing:
            sections.append("Missing Information / Pending Items:\n- " + "\n- ".join(dict.fromkeys(missing)))
        if review:
            sections.append("Items Requiring Clinician Review:\n- " + "\n- ".join(dict.fromkeys(review)))

        deterministic_summary = "\n\n".join(sections)
        llm_res = llm.generate_clinical_synthesis(
            prompt=f"Request: {state['request_text']}\n\n{deterministic_summary}",
            contains_phi=bool(state["patient_id"] and not runner.deidentified),
            deterministic_fallback=deterministic_summary,
        )

        trace = list(state["trace_steps"])
        trace.append(
            {
                "step": "consolidator_synthesis",
                "agent": AgentType.ORCHESTRATOR.value,
                "status": "completed",
                "detail": f"Consolidated via {llm_res.provider} ({llm_res.token_usage} tokens)",
            }
        )
        return {
            "final_answer": llm_res.content,
            "llm_provider": llm_res.provider,
            "token_usage": llm_res.token_usage,
            "trace_steps": trace,
        }

    graph = StateGraph(OrchestratorState)
    graph.add_node("supervisor", supervisor_node)
    graph.add_node("specialist", specialist_node)
    graph.add_node("consolidator", consolidator_node)
    graph.add_edge(START, "supervisor")
    graph.add_edge("supervisor", "specialist")
    graph.add_conditional_edges(
        "specialist",
        route_after_specialist,
        {"specialist": "specialist", "consolidator": "consolidator"},
    )
    graph.add_edge("consolidator", END)

    compiled = graph.compile()
    initial_state: OrchestratorState = {
        "request_text": request_text,
        "patient_id": str(patient_id) if patient_id else None,
        "department": department,
        "user_role": user_role,
        "create_approval": create_approval_if_applicable,
        "step_count": 0,
        "max_steps": 8,
        "detected_intent": "",
        "routed_agents": [],
        "agent_queue": [],
        "trace_steps": [],
        "source_derived_facts": [],
        "missing_information": [],
        "items_requiring_clinician_review": [],
        "citations": [],
        "agent_cards": [],
        "final_answer": "",
        "llm_provider": "mock",
        "token_usage": 0,
    }
    final_state = compiled.invoke(initial_state)
    total_latency_ms = round((time.perf_counter() - start_ts) * 1000, 1)

    return {
        "detected_intent": final_state["detected_intent"],
        "routed_agents": final_state["routed_agents"],
        "trace_steps": final_state["trace_steps"],
        "tool_invocations": runner.invocations,
        "source_derived_facts": list(dict.fromkeys(final_state["source_derived_facts"])),
        "missing_information": list(dict.fromkeys(final_state["missing_information"])),
        "items_requiring_clinician_review": list(
            dict.fromkeys(final_state["items_requiring_clinician_review"])
        ),
        "citations": final_state["citations"],
        "agent_cards": final_state["agent_cards"],
        "final_answer": final_state["final_answer"],
        "llm_provider": final_state["llm_provider"],
        "token_usage": final_state["token_usage"],
        "latency_ms": total_latency_ms,
        "should_create_approval": create_approval_if_applicable
        and any(
            kw in request_text.lower()
            for kw in ["draft", "discharge", "instruction", "hindi", "approve", "summary", "communicate"]
        ),
        "approval_category": (
            ApprovalCategory.DISCHARGE_INSTRUCTION.value
            if "discharge" in request_text.lower()
            else ApprovalCategory.PATIENT_COMMUNICATION.value
            if any(k in request_text.lower() for k in ["hindi", "instruction", "communicate"])
            else ApprovalCategory.CLINICAL_SUMMARY.value
        ),
        "approval_status": ApprovalStatus.PENDING.value,
    }
