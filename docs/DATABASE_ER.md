# LiverCare AI — Normalised Database ER Diagram & Schema Guide

All tables use UUIDv4 primary and foreign keys (`sqlalchemy.Uuid(as_uuid=True)`), UTC timezone-aware timestamps, and foreign-key constraints.

```mermaid
erDiagram
    roles ||--o{ users : "role_id"
    roles ||--o{ role_permissions : "role_id"
    permissions ||--o{ role_permissions : "permission_id"
    users ||--o{ user_sessions : "user_id"
    users ||--o{ audit_events : "actor_user_id"
    users ||--o{ agent_conversations : "user_id"

    patients ||--o{ encounters : "patient_id"
    patients ||--o{ clinical_observations : "patient_id"
    patients ||--o{ laboratory_results : "patient_id"
    patients ||--o{ imaging_reports : "patient_id"
    patients ||--o{ biopsy_reports : "patient_id"
    patients ||--o{ endoscopy_reports : "patient_id"
    patients ||--o{ procedures : "patient_id"
    patients ||--o{ transplant_evaluations : "patient_id"
    patients ||--o{ appointments : "patient_id"
    patients ||--o{ follow_up_tasks : "patient_id"
    patients ||--o{ documents : "patient_id"

    documents ||--o{ document_chunks : "document_id"
    agent_conversations ||--o{ agent_messages : "conversation_id"
    agent_conversations ||--o{ agent_executions : "conversation_id"
    agent_executions ||--o{ tool_invocations : "execution_id"
    agent_executions ||--o{ approval_requests : "execution_id"
```

## Key Schema Guarantees
- **De-identification Support**: `patients.deidentified_code` (`DEID-*`) and `patients.consent_research` allow backend queries to mask `full_name`, `phone`, and `date_of_birth` automatically for `researcher` role.
- **11 Tracked Biomarkers**: `laboratory_results.parameter_code` indexes `BILIRUBIN`, `ALT`, `AST`, `ALP`, `GGT`, `ALBUMIN`, `INR`, `CREATININE`, `HAEMOGLOBIN`, `PLATELETS`, `SODIUM` with `(patient_id, parameter_code, collected_at)` composite index.
- **Tamper-Evident Audit Chain**: `audit_events` maintains monotonic `sequence_number`, `prev_hash`, and `event_hash` (SHA-256).
