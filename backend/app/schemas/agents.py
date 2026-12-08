import uuid
from datetime import datetime

from pydantic import BaseModel, Field


class AgentChatRequest(BaseModel):
    message: str = Field(min_length=2, max_length=3000)
    patient_id: uuid.UUID | None = None
    conversation_id: uuid.UUID | None = None
    department: str = "all"
    create_approval_if_applicable: bool = True


class ToolInvocationItem(BaseModel):
    agent_name: str
    tool_name: str
    rbac_authorized: bool
    status: str
    duration_ms: float
    input_summary: dict
    output_summary: dict


class StructuredClinicalOutput(BaseModel):
    source_derived_facts: list[str] = Field(default_factory=list)
    generated_summary: str = ""
    missing_information: list[str] = Field(default_factory=list)
    items_requiring_clinician_review: list[str] = Field(default_factory=list)
    confidence_indicator: str = "Evidence-grounded (Synthetic Clinical Data)"
    citations: list[dict] = Field(default_factory=list)
    agent_cards: list[dict] = Field(default_factory=list)
    approval_request_id: str | None = None


class AgentChatResponse(BaseModel):
    conversation_id: uuid.UUID
    execution_id: uuid.UUID
    detected_intent: str
    routed_agents: list[str]
    status: str
    latency_ms: float
    token_usage: int
    llm_provider: str
    answer: str
    structured_output: StructuredClinicalOutput
    trace_steps: list[dict]
    tool_invocations: list[ToolInvocationItem]


class AgentExecutionSummary(BaseModel):
    id: uuid.UUID
    conversation_id: uuid.UUID | None
    patient_id: uuid.UUID | None
    request_text: str
    detected_intent: str
    routed_agents: list[str]
    status: str
    latency_ms: float
    token_usage: int
    llm_provider: str
    output_summary: str
    trace_steps: list[dict]
    tool_invocations: list[ToolInvocationItem]
    created_at: datetime


class ConversationSummary(BaseModel):
    id: uuid.UUID
    title: str
    patient_id: uuid.UUID | None
    department: str
    updated_at: datetime
