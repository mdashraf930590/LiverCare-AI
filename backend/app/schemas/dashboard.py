import uuid
from datetime import datetime

from pydantic import BaseModel


class DashboardMetricCard(BaseModel):
    key: str
    label: str
    value: int
    delta_label: str
    severity: str = "neutral"  # neutral, info, warning, critical, success
    route: str


class DepartmentLoadItem(BaseModel):
    department: str
    label: str
    active_patients: int
    opd_today: int
    pending_tasks: int


class AgentActivitySummary(BaseModel):
    agent_name: str
    display_name: str
    executions_count: int
    avg_latency_ms: float
    success_rate: float


class DashboardOverviewResponse(BaseModel):
    synthetic_demo_banner: str
    department_filter: str
    metrics: list[DashboardMetricCard]
    department_load: list[DepartmentLoadItem]
    agent_activity: list[AgentActivitySummary]
    recent_executions: list[dict]
    urgent_queues: list[dict]
    todays_schedule: list[dict] = []
    upcoming_consultations: list[dict] = []
    recent_notes: list[dict] = []
    risk_alerts: list[dict] = []
    queue_status_breakdown: list[dict] = []
    generated_at: datetime


class NotificationItem(BaseModel):
    id: uuid.UUID
    title: str
    message: str
    severity: str
    category: str
    link_path: str
    is_read: bool
    created_at: datetime
