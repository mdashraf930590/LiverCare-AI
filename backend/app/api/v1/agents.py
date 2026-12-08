import json
import uuid

from fastapi import APIRouter, Depends, Query, Request
from fastapi.responses import StreamingResponse
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.agents.orchestrator import run_langgraph_orchestration
from app.core.database import get_db
from app.core.dependencies import AuthenticatedUser, get_client_ip, require_permissions
from app.domain.enums import AgentType, PermissionCode
from app.models.agent import (
    AgentConversation,
    AgentExecution,
    AgentMessage,
    ApprovalRequest,
    ToolInvocation,
)
from app.schemas.agents import (
    AgentChatRequest,
    AgentChatResponse,
    AgentExecutionSummary,
    ConversationSummary,
    StructuredClinicalOutput,
    ToolInvocationItem,
)
from app.services.audit_service import record_audit_event

router = APIRouter(prefix="/agents", tags=["LangGraph Multi-Agent Orchestrator"])


def _execute_and_persist(
    db: Session,
    *,
    payload: AgentChatRequest,
    current_user: AuthenticatedUser,
    ip_address: str,
) -> AgentChatResponse:
    conv: AgentConversation | None = None
    if payload.conversation_id:
        conv = db.scalar(
            select(AgentConversation).where(
                AgentConversation.id == payload.conversation_id,
                AgentConversation.user_id == current_user.id,
            )
        )
    if not conv:
        conv = AgentConversation(
            user_id=current_user.id,
            patient_id=payload.patient_id,
            title=payload.message[:90],
            department=payload.department,
        )
        db.add(conv)
        db.flush()

    db.add(AgentMessage(conversation_id=conv.id, role="user", content=payload.message))

    result = run_langgraph_orchestration(
        db,
        request_text=payload.message,
        user_id=current_user.id,
        user_role=current_user.role_name,
        user_permissions=current_user.permissions,
        patient_id=payload.patient_id,
        department=payload.department,
        create_approval_if_applicable=payload.create_approval_if_applicable,
    )

    exec_row = AgentExecution(
        conversation_id=conv.id,
        user_id=current_user.id,
        patient_id=payload.patient_id,
        request_text=payload.message,
        detected_intent=result["detected_intent"],
        routed_agents=result["routed_agents"],
        status="completed",
        latency_ms=result["latency_ms"],
        token_usage=result["token_usage"],
        llm_provider=result["llm_provider"],
        output_summary=result["final_answer"][:360],
        structured_output={
            "source_derived_facts": result["source_derived_facts"],
            "missing_information": result["missing_information"],
            "items_requiring_clinician_review": result["items_requiring_clinician_review"],
        },
        trace_steps=result["trace_steps"],
    )
    db.add(exec_row)
    db.flush()

    tool_items: list[ToolInvocationItem] = []
    for inv in result["tool_invocations"]:
        db.add(
            ToolInvocation(
                execution_id=exec_row.id,
                agent_name=inv["agent_name"],
                tool_name=inv["tool_name"],
                rbac_authorized=inv["rbac_authorized"],
                input_summary=inv["input_summary"],
                output_summary=inv["output_summary"],
                status=inv["status"],
                duration_ms=inv["duration_ms"],
            )
        )
        tool_items.append(ToolInvocationItem(**inv))

    approval_id: str | None = None
    if result["should_create_approval"]:
        approval = ApprovalRequest(
            execution_id=exec_row.id,
            patient_id=payload.patient_id,
            requested_by_id=current_user.id,
            agent_name=result["routed_agents"][0] if result["routed_agents"] else AgentType.ORCHESTRATOR.value,
            category=result["approval_category"],
            title=f"Review AI Draft: {payload.message[:110]}",
            original_request=payload.message,
            generated_output={
                "draft_text": result["final_answer"],
                "source_derived_facts": result["source_derived_facts"],
                "missing_information": result["missing_information"],
            },
            target_action="publish_clinical_output",
            status="pending",
        )
        db.add(approval)
        db.flush()
        approval_id = str(approval.id)

    structured = StructuredClinicalOutput(
        source_derived_facts=result["source_derived_facts"],
        generated_summary=result["final_answer"],
        missing_information=result["missing_information"],
        items_requiring_clinician_review=result["items_requiring_clinician_review"],
        confidence_indicator=(
            f"Verified ({len(result['citations'])} SOP citation(s))"
            if result["citations"]
            else "Structured EHR/LIS Synthesis (Clinician Verification Required)"
        ),
        citations=result["citations"],
        agent_cards=result["agent_cards"],
        approval_request_id=approval_id,
    )

    db.add(
        AgentMessage(
            conversation_id=conv.id,
            role="assistant",
            content=result["final_answer"],
            structured_payload=structured.model_dump(),
            citations=result["citations"],
        )
    )
    db.commit()

    record_audit_event(
        db,
        action="AGENT_ORCHESTRATION_EXECUTED",
        resource_type="agent_execution",
        resource_id=str(exec_row.id),
        actor_user_id=current_user.id,
        actor_email=current_user.email,
        actor_role=current_user.role_name,
        ip_address=ip_address,
        details={
            "intent": result["detected_intent"],
            "routed_agents": result["routed_agents"],
            "approval_created": approval_id,
        },
    )

    return AgentChatResponse(
        conversation_id=conv.id,
        execution_id=exec_row.id,
        detected_intent=result["detected_intent"],
        routed_agents=result["routed_agents"],
        status="completed",
        latency_ms=result["latency_ms"],
        token_usage=result["token_usage"],
        llm_provider=result["llm_provider"],
        answer=result["final_answer"],
        structured_output=structured,
        trace_steps=result["trace_steps"],
        tool_invocations=tool_items,
    )


@router.post("/chat", response_model=AgentChatResponse)
def agent_chat(
    payload: AgentChatRequest,
    request: Request,
    current_user: AuthenticatedUser = Depends(require_permissions(PermissionCode.AGENTS_INVOKE)),
    db: Session = Depends(get_db),
):
    return _execute_and_persist(
        db, payload=payload, current_user=current_user, ip_address=get_client_ip(request)
    )


@router.post("/chat/stream")
def agent_chat_stream(
    payload: AgentChatRequest,
    request: Request,
    current_user: AuthenticatedUser = Depends(require_permissions(PermissionCode.AGENTS_INVOKE)),
    db: Session = Depends(get_db),
):
    """Server-Sent Events streaming execution trace + consolidated structured result."""
    res = _execute_and_persist(
        db, payload=payload, current_user=current_user, ip_address=get_client_ip(request)
    )

    def event_stream():
        for step in res.trace_steps:
            yield f"event: trace\ndata: {json.dumps(step)}\n\n"
        for tool in res.tool_invocations:
            yield f"event: tool\ndata: {json.dumps(tool.model_dump())}\n\n"
        yield f"event: final\ndata: {res.model_dump_json()}\n\n"

    return StreamingResponse(event_stream(), media_type="text/event-stream")


@router.get("/executions", response_model=list[AgentExecutionSummary])
def list_executions(
    limit: int = Query(default=25, ge=1, le=100),
    _current_user: AuthenticatedUser = Depends(require_permissions(PermissionCode.AGENTS_INVOKE)),
    db: Session = Depends(get_db),
):
    rows = db.scalars(
        select(AgentExecution)
        .options(joinedload(AgentExecution.tool_invocations))
        .order_by(AgentExecution.created_at.desc())
        .limit(limit)
    ).unique().all()
    return [
        AgentExecutionSummary(
            id=e.id,
            conversation_id=e.conversation_id,
            patient_id=e.patient_id,
            request_text=e.request_text,
            detected_intent=e.detected_intent,
            routed_agents=e.routed_agents or [],
            status=e.status,
            latency_ms=e.latency_ms,
            token_usage=e.token_usage,
            llm_provider=e.llm_provider,
            output_summary=e.output_summary,
            trace_steps=e.trace_steps or [],
            tool_invocations=[
                ToolInvocationItem(
                    agent_name=t.agent_name,
                    tool_name=t.tool_name,
                    rbac_authorized=t.rbac_authorized,
                    status=t.status,
                    duration_ms=t.duration_ms,
                    input_summary=t.input_summary or {},
                    output_summary=t.output_summary or {},
                )
                for t in e.tool_invocations
            ],
            created_at=e.created_at,
        )
        for e in rows
    ]


@router.get("/conversations", response_model=list[ConversationSummary])
def list_conversations(
    current_user: AuthenticatedUser = Depends(require_permissions(PermissionCode.AGENTS_INVOKE)),
    db: Session = Depends(get_db),
):
    rows = db.scalars(
        select(AgentConversation)
        .where(AgentConversation.user_id == current_user.id)
        .order_by(AgentConversation.updated_at.desc())
        .limit(20)
    ).all()
    return [
        ConversationSummary(
            id=c.id,
            title=c.title,
            patient_id=c.patient_id,
            department=c.department,
            updated_at=c.updated_at,
        )
        for c in rows
    ]
