export interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  role_name: string;
  role_display_name: string;
  department: string;
  designation: string;
  phone: string;
  is_active: boolean;
  permissions: string[];
  last_login_at: string | null;
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
  expires_in_minutes: number;
  user: UserProfile;
}

export interface DemoAccount {
  email: string;
  full_name: string;
  role_name: string;
  role_display_name: string;
  department: string;
  designation: string;
}

export interface RoleSummary {
  id: string;
  name: string;
  display_name: string;
  description: string;
  is_clinical: boolean;
  permissions: string[];
}

export interface PaginationMeta {
  page: number;
  page_size: number;
  total: number;
  total_pages: number;
}

export interface PaginatedResponse<T> {
  items: T[];
  meta: PaginationMeta;
  synthetic_demo: boolean;
}

export interface PatientSummary {
  id: string;
  mrn: string;
  deidentified_code: string;
  full_name: string;
  date_of_birth: string;
  gender: string;
  blood_group: string;
  phone: string;
  preferred_language: string;
  primary_department: string;
  primary_diagnosis: string;
  etiology: string;
  meld_na_score: number | null;
  child_pugh_class: string | null;
  care_status: string;
  attending_physician: string;
  consent_clinical_ai: boolean;
  consent_research: boolean;
  is_synthetic_demo: boolean;
  is_deidentified_view: boolean;
  allergies: string[];
  comorbidities: string[];
}

export interface DashboardMetricCard {
  key: string;
  label: string;
  value: number;
  delta_label: string;
  severity: 'neutral' | 'info' | 'warning' | 'critical' | 'success';
  route: string;
}

export interface DepartmentLoadItem {
  department: string;
  label: string;
  active_patients: number;
  opd_today: number;
  pending_tasks: number;
}

export interface AgentActivitySummary {
  agent_name: string;
  display_name: string;
  executions_count: number;
  avg_latency_ms: number;
  success_rate: number;
}

export interface DashboardOverviewResponse {
  synthetic_demo_banner: string;
  department_filter: string;
  metrics: DashboardMetricCard[];
  department_load: DepartmentLoadItem[];
  agent_activity: AgentActivitySummary[];
  recent_executions: Array<{
    id: string;
    intent: string;
    routed_agents: string[];
    status: string;
    latency_ms: number;
    output_summary: string;
    created_at: string;
  }>;
  urgent_queues: Array<{
    id: string;
    title: string;
    status: string;
    priority: string;
    escalated_to: string | null;
    warning_symptoms: string[];
    due_at: string;
  }>;
  todays_schedule: Array<{
    id: string;
    patient_id: string;
    patient_name: string;
    mrn: string;
    time: string;
    visit_type: string;
    department: string;
    doctor_name: string;
    status: string;
  }>;
  upcoming_consultations: Array<{
    id: string;
    patient_id: string;
    patient_name: string;
    time: string;
    visit_type: string;
    department: string;
  }>;
  recent_notes: Array<{
    id: string;
    patient_id: string;
    patient_name: string;
    summary: string;
    date: string;
    department: string;
  }>;
  risk_alerts: Array<{
    patient_id: string;
    patient_name: string;
    mrn: string;
    risk_level: string;
    reason: string;
  }>;
  queue_status_breakdown: Array<{
    label: string;
    count: number;
    color: string;
  }>;
  generated_at: string;
}

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  severity: string;
  category: string;
  link_path: string;
  is_read: boolean;
  created_at: string;
}

export interface AuditEventItem {
  id: string;
  sequence_number: number;
  actor_email: string;
  actor_role: string;
  action: string;
  resource_type: string;
  resource_id: string;
  status: string;
  ip_address: string;
  details: Record<string, unknown>;
  prev_hash: string;
  event_hash: string;
  created_at: string;
}

export interface HealthResponse {
  status: string;
  service: string;
  environment: string;
  database: string;
  llm_provider: string;
  synthetic_demo_mode: boolean;
  timestamp: string;
}

export interface LabSeriesPoint {
  collected_at: string;
  value_numeric: number;
  abnormal_flag: string;
  source_system: string;
}

export interface LabParameterTrend {
  parameter_code: string;
  parameter_name: string;
  unit: string;
  reference_low: number | null;
  reference_high: number | null;
  latest_value: number;
  previous_value: number | null;
  delta: number | null;
  latest_flag: string;
  latest_collected_at: string;
  points: LabSeriesPoint[];
}

export interface TimelineEventItem {
  id: string;
  event_type: string;
  title: string;
  subtitle: string;
  department: string;
  status: string;
  occurred_at: string;
  details: Record<string, unknown>;
}

export interface Patient360Response {
  patient: PatientSummary;
  lab_trends: LabParameterTrend[];
  timeline: TimelineEventItem[];
  encounters: Array<{
    id: string;
    encounter_type: string;
    department: string;
    clinician_name: string;
    encounter_date: string;
    chief_complaint: string;
    assessment_summary: string;
    plan_summary: string;
    status: string;
  }>;
  observations: Array<{
    id: string;
    category: string;
    observation_key: string;
    value_text: string;
    unit: string;
    severity: string;
    recorded_at: string;
    recorded_by: string;
  }>;
  imaging_reports: Array<{
    id: string;
    modality: string;
    study_title: string;
    study_date: string;
    findings: string;
    impression: string;
    radiologist: string;
    li_rads_category: string | null;
    status: string;
  }>;
  biopsy_reports: Array<{
    id: string;
    accession_number: string;
    biopsy_date: string;
    specimen_site: string;
    fibrosis_stage: string;
    inflammation_grade: string;
    steatosis_grade: string;
    histopathology_summary: string;
    structured_observations: Record<string, unknown>;
    ocr_confidence: number | null;
    pathologist: string;
    status: string;
  }>;
  endoscopy_reports: Array<{
    id: string;
    procedure_code: string;
    procedure_type: string;
    procedure_date: string;
    prep_status: string;
    consent_signed: boolean;
    findings: string;
    interventions: string;
    variceal_grade: string | null;
    endoscopist: string;
    follow_up_recommendation: string;
    status: string;
  }>;
  transplant_evaluations: Array<{
    id: string;
    evaluation_code: string;
    phase: string;
    donor_pathway: string;
    meld_na_at_eval: number;
    mdt_review_status: string;
    investigations_checklist: Array<{ item: string; status: string }>;
    specialist_clearances: Array<{ specialty: string; status: string }>;
    missing_documents: string[];
    notes: string;
  }>;
  appointments: Array<{
    id: string;
    appointment_code: string;
    department: string;
    doctor_name: string;
    scheduled_at: string;
    status: string;
    visit_type: string;
  }>;
  follow_up_tasks: Array<{
    id: string;
    title: string;
    status: string;
    priority: string;
    due_at: string;
    instructions_en: string;
    instructions_hi: string;
    warning_symptoms_reported: string[];
    approved_by_clinician: boolean;
  }>;
  documents: Array<{
    id: string;
    title: string;
    category: string;
    filename: string;
    created_at: string;
  }>;
  synthetic_demo: boolean;
}

export interface DocumentSummary {
  id: string;
  patient_id: string | null;
  title: string;
  filename: string;
  content_type: string;
  file_size_bytes: number;
  sha256_hash: string;
  category: string;
  department: string;
  version: number;
  access_roles: string[];
  is_deidentified: boolean;
  ocr_applied: boolean;
  ingestion_status: string;
  page_count: number;
  summary_text: string;
  created_at: string;
}

export interface DocumentChunkItem {
  id: string;
  chunk_index: number;
  page_number: number;
  section_title: string;
  content: string;
  token_estimate: number;
}

export interface RagCitation {
  document_id: string;
  document_title: string;
  filename: string;
  category: string;
  department: string;
  version: number;
  page_number: number;
  excerpt: string;
  relevance_score: number;
  verified: boolean;
}

export interface RagQueryResponse {
  query: string;
  answer: string;
  insufficient_evidence: boolean;
  citations: RagCitation[];
  retrieval_count: number;
  model_used: string;
}

export interface ToolInvocationItem {
  agent_name: string;
  tool_name: string;
  rbac_authorized: boolean;
  status: string;
  duration_ms: number;
  input_summary: Record<string, unknown>;
  output_summary: Record<string, unknown>;
}

export interface TraceStep {
  step: string;
  agent: string;
  status: string;
  detail: string;
}

export interface StructuredClinicalOutput {
  source_derived_facts: string[];
  generated_summary: string;
  missing_information: string[];
  items_requiring_clinician_review: string[];
  confidence_indicator: string;
  citations: RagCitation[];
  agent_cards: Array<{ agent: string; highlights: string[] }>;
  approval_request_id: string | null;
}

export interface AgentChatResponse {
  conversation_id: string;
  execution_id: string;
  detected_intent: string;
  routed_agents: string[];
  status: string;
  latency_ms: number;
  token_usage: number;
  llm_provider: string;
  answer: string;
  structured_output: StructuredClinicalOutput;
  trace_steps: TraceStep[];
  tool_invocations: ToolInvocationItem[];
}

export interface AgentExecutionSummary {
  id: string;
  conversation_id: string | null;
  patient_id: string | null;
  request_text: string;
  detected_intent: string;
  routed_agents: string[];
  status: string;
  latency_ms: number;
  token_usage: number;
  llm_provider: string;
  output_summary: string;
  trace_steps: TraceStep[];
  tool_invocations: ToolInvocationItem[];
  created_at: string;
}
