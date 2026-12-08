# LiverCare AI — REST API Specification

Base URL: `/api/v1` (Interactive OpenAPI docs available at `/docs`).

## Authentication & RBAC
- `POST /auth/login` — Email/password login returning signed JWT + user permissions.
- `POST /auth/logout` — Revokes active session JTI in `user_sessions`.
- `GET /auth/me` — Current authenticated user profile.
- `GET /auth/demo-accounts` — Lists synthetic demo accounts (disabled in `production`).
- `GET /roles`, `GET /users`, `POST /users`, `PATCH /users/{user_id}` — RBAC administration (`users:manage`).

## Clinical Records & Patient 360°
- `GET /dashboard/overview?department=...` — Operational KPIs, department load, agent telemetry.
- `GET /patients`, `POST /patients`, `GET /patients/{patient_id}` — Paginated registry with researcher de-identification.
- `GET /patients/{patient_id}/360` — Unified chronological timeline + 11 longitudinal lab trends + consults/imaging/biopsy/endoscopy/transplant/follow-up.
- `POST /patients/{patient_id}/labs` — Record lab biomarker (`labs:write`).

## Documents & Qdrant RAG
- `GET /documents`, `POST /documents/upload`, `GET /documents/{document_id}/chunks` — PyMuPDF + Tesseract OCR ingestion with SHA-256 deduplication and prompt-injection blocking.
- `POST /knowledge/query`, `POST /knowledge/reindex` — Access-controlled hybrid retrieval with page-level citations and explicit abstention when evidence is insufficient.

## LangGraph Multi-Agent Orchestrator
- `POST /agents/chat` — Synchronous multi-agent execution returning structured clinical output + trace.
- `POST /agents/chat/stream` — SSE stream (`trace`, `tool`, `final` events).
- `GET /agents/executions`, `GET /agents/conversations` — Execution & conversation history.

## Specialised Clinical Workflows
- `GET /transplant/evaluations`, `PATCH /transplant/evaluations/{eval_id}`
- `GET /biopsy/reports`, `POST /biopsy/ingest`, `PATCH /biopsy/reports/{report_id}`
- `GET /endoscopy/procedures`, `POST /endoscopy/procedures`, `PATCH /endoscopy/procedures/{proc_id}`
- `GET /opd/appointments`, `POST /opd/appointments`, `PATCH /opd/appointments/{appt_id}` (409 on doctor slot overlap)
- `GET /followups/tasks`, `POST /followups/tasks`, `POST /followups/tasks/{task_id}/escalate`

## Approvals, Audit & Hospital Integrations
- `GET /approvals`, `POST /approvals/{approval_id}/decide` — Mandatory HITL sign-off (`approvals:decide`).
- `GET /audit/events`, `GET /audit/verify` — Tamper-evident audit log & SHA-256 chain verification (`audit:read`).
- `GET /integrations/adapters`, `GET /integrations/fhir/Patient/{patient_id}`, `GET /integrations/hl7/oru/{patient_id}` — FHIR R4 Bundle & HL7 v2.5.1 ORU^R01 export.
