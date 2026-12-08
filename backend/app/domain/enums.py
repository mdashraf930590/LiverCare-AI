from enum import StrEnum


class RoleName(StrEnum):
    SUPER_ADMIN = "super_admin"
    DOCTOR = "doctor"
    SURGEON = "surgeon"
    TRANSPLANT_COORDINATOR = "transplant_coordinator"
    NURSE = "nurse"
    PATHOLOGY_STAFF = "pathology_staff"
    ENDOSCOPY_STAFF = "endoscopy_staff"
    OPD_STAFF = "opd_staff"
    RESEARCHER = "researcher"


class Department(StrEnum):
    HEPATOLOGY = "hepatology"
    GASTROENTEROLOGY = "gastroenterology"
    LIVER_SURGERY = "liver_surgery"
    ENDOSCOPY = "endoscopy"
    PATHOLOGY = "pathology"
    LIVER_TRANSPLANT = "liver_transplant"
    ICU = "icu"
    POST_TRANSPLANT = "post_transplant"
    OPD = "opd"
    RESEARCH = "research"
    ADMINISTRATION = "administration"


class PermissionCode(StrEnum):
    PATIENTS_READ = "patients:read"
    PATIENTS_READ_DEIDENTIFIED = "patients:read_deidentified"
    PATIENTS_WRITE = "patients:write"
    CLINICAL_READ = "clinical:read"
    CLINICAL_WRITE = "clinical:write"
    LABS_READ = "labs:read"
    LABS_WRITE = "labs:write"
    IMAGING_READ = "imaging:read"
    BIOPSY_READ = "biopsy:read"
    BIOPSY_WRITE = "biopsy:write"
    ENDOSCOPY_READ = "endoscopy:read"
    ENDOSCOPY_WRITE = "endoscopy:write"
    TRANSPLANT_READ = "transplant:read"
    TRANSPLANT_WRITE = "transplant:write"
    OPD_READ = "opd:read"
    OPD_WRITE = "opd:write"
    FOLLOWUP_READ = "followup:read"
    FOLLOWUP_WRITE = "followup:write"
    DOCUMENTS_READ = "documents:read"
    DOCUMENTS_WRITE = "documents:write"
    KNOWLEDGE_READ = "knowledge:read"
    KNOWLEDGE_WRITE = "knowledge:write"
    AGENTS_INVOKE = "agents:invoke"
    APPROVALS_READ = "approvals:read"
    APPROVALS_DECIDE = "approvals:decide"
    AUDIT_READ = "audit:read"
    USERS_MANAGE = "users:manage"
    SETTINGS_MANAGE = "settings:manage"


class EncounterType(StrEnum):
    OPD = "opd"
    IPD = "ipd"
    ICU = "icu"
    EMERGENCY = "emergency"
    POST_TRANSPLANT = "post_transplant"
    DAYCARE_PROCEDURE = "daycare_procedure"


class ApprovalStatus(StrEnum):
    PENDING = "pending"
    APPROVED = "approved"
    REJECTED = "rejected"
    EXECUTED = "executed"


class ApprovalCategory(StrEnum):
    CLINICAL_SUMMARY = "clinical_summary"
    DISCHARGE_INSTRUCTION = "discharge_instruction"
    PATIENT_COMMUNICATION = "patient_communication"
    CLINICAL_RECORD_UPDATE = "clinical_record_update"
    WORKFLOW_TRANSITION = "workflow_transition"


class WorkflowStatus(StrEnum):
    PENDING = "pending"
    IN_PROGRESS = "in_progress"
    COMPLETED = "completed"
    OVERDUE = "overdue"
    ESCALATED = "escalated"
    CANCELLED = "cancelled"


class AgentType(StrEnum):
    ORCHESTRATOR = "orchestrator"
    CLINICAL_ASSISTANT = "clinical_assistant"
    LIVER_TRANSPLANT = "liver_transplant"
    BIOPSY_INTELLIGENCE = "biopsy_intelligence"
    ENDOSCOPY_WORKFLOW = "endoscopy_workflow"
    OPD_SCHEDULING = "opd_scheduling"
    PATIENT_FOLLOWUP = "patient_followup"
