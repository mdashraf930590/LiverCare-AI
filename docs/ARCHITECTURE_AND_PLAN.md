# LiverCare AI — Architecture Assessment, System Design & Phased Implementation Plan

> **Disclaimer & Clinical Safety Notice:** LiverCare AI is an enterprise clinical workflow automation and clinical intelligence platform built with clearly labelled synthetic demonstration data. All clinical diagnosis, treatment, medication, transplant eligibility, surgical suitability, and emergency decisions remain strictly under qualified clinical supervision.

---

## 1. Repository Assessment (Initial State)

| Component | Current State | Findings & Gaps |
| :--- | :--- | :--- |
| **Root Workspace** | `/Users/mdashraf9431/LiverCareAI` | Only contains an empty `frontend/.vite/deps/` Vite cache stub (`package.json` with `{"type": "module"}`). |
| **Backend** | Missing | No FastAPI app, SQLAlchemy models, Alembic migrations, LangGraph agents, RAG engine, or tests exist yet. |
| **Frontend** | Stub only | No `src/`, `index.html`, `vite.config.ts`, Tailwind CSS, React dependencies, or routes exist yet. |
| **Infrastructure** | Missing | No `docker-compose.yml`, Dockerfiles, `.env.example`, or seed scripts exist yet. |
| **Local Tooling** | Available | Python 3.13, `uv`, Node.js v25.8.1, npm 11.11.0, Tesseract OCR 5.5.2, Docker CLI installed. |

---

## 2. Proposed Repository Folder Structure

```text
LiverCareAI/
├── backend/
│   ├── alembic/                      # Database migration scripts & env.py
│   │   └── versions/
│   ├── app/
│   │   ├── main.py                   # FastAPI entrypoint, lifespan, middleware, exception handlers
│   │   ├── core/                     # Config (pydantic-settings), logging, security, rate limiting, dependencies
│   │   ├── domain/                   # Pure domain enums, clinical constants, value objects, exceptions
│   │   ├── models/                   # Normalised SQLAlchemy 2.0 UUID models
│   │   ├── schemas/                  # Pydantic v2 request/response/structured-agent schemas
│   │   ├── repositories/             # Data access layer (BaseRepository + entity repositories)
│   │   ├── services/                 # Application & business services (auth, patient360, rag, ocr, audit, approval)
│   │   ├── agents/                   # LangGraph orchestrator, state schema, least-privilege tools, 6 specialist agents
│   │   │   ├── orchestrator.py       # Central LangGraph StateGraph with conditional routing & HITL checkpoints
│   │   │   ├── llm_provider.py       # Configurable LLM & embedding provider (mock / local / approved cloud)
│   │   │   ├── tools/                # RBAC-checked, least-privilege domain tools
│   │   │   └── specialists/          # clinical_assistant, transplant, biopsy, endoscopy, opd, followup
│   │   ├── integrations/             # Hospital adapters (EHR, HIS, LIS, RIS, Pathology, Endoscopy, FHIR R4 / HL7)
│   │   ├── api/v1/                   # Versioned REST routers (auth, users, patients, clinical, agents, approvals, audit...)
│   │   └── seeds/                    # Idempotent synthetic de-identified liver hospital seed generator
│   ├── tests/                        # Unit, API, RBAC, approval, RAG, agent-routing, prompt-injection & eval suites
│   ├── alembic.ini
│   ├── pyproject.toml
│   └── Dockerfile
├── frontend/
│   ├── index.html
│   ├── package.json
│   ├── vite.config.ts
│   ├── tsconfig.json
│   ├── src/
│   │   ├── styles/                   # Design tokens CSS, Tailwind v4 config, accessible dialog/table/toast styles
│   │   ├── types/                    # TypeScript domain & API contracts
│   │   ├── api/                      # Typed fetch client, auth interceptor, endpoint modules
│   │   ├── context/                  # AuthContext, ToastContext, Theme/DepartmentContext
│   │   ├── components/
│   │   │   ├── layout/               # AppShell, CollapsibleSidebar, TopNav, NotificationDrawer, GlobalSearch
│   │   │   ├── ui/                   # Card, Badge, Button, Dialog, DataTable, Skeleton, EmptyState, ErrorBanner, Chart
│   │   │   └── clinical/             # Patient360Timeline, LabTrendChart, AgentTraceCard, ApprovalCard, CitationBadge
│   │   ├── pages/                    # 16 dedicated pages matching every clinical & governance module
│   │   └── App.tsx
│   └── Dockerfile
├── docs/
│   ├── ARCHITECTURE_AND_PLAN.md
│   ├── DEVELOPMENT_CHECKLIST.md
│   ├── DATABASE_ER.md
│   ├── API_SPEC.md
│   ├── AGENT_TOOL_CONTRACTS.md
│   ├── SECURITY_AND_COMPLIANCE.md
│   └── DEPLOYMENT_GUIDE.md
├── docker-compose.yml
├── .env.example
└── README.md
```

---

## 3. Normalised PostgreSQL Database Design (UUID-Based)

All primary and foreign keys use UUIDv4 (`sqlalchemy.Uuid(as_uuid=True)` — native `UUID` in PostgreSQL, cleanly testable in SQLite for unit tests).

```mermaid
erDiagram
    roles ||--o{ users : "assigned_to"
    roles ||--o{ role_permissions : "grants"
    permissions ||--o{ role_permissions : "mapped_in"
    users ||--o{ audit_events : "performs"
    users ||--o{ agent_conversations : "initiates"
    users ||--o{ approval_requests : "reviews"

    patients ||--o{ encounters : "has"
    patients ||--o{ clinical_observations : "records"
    patients ||--o{ laboratory_results : "produces"
    patients ||--o{ imaging_reports : "undergoes"
    patients ||--o{ biopsy_reports : "undergoes"
    patients ||--o{ endoscopy_reports : "undergoes"
    patients ||--o{ procedures : "undergoes"
    patients ||--o{ transplant_evaluations : "enrolled_in"
    patients ||--o{ appointments : "schedules"
    patients ||--o{ follow_up_tasks : "assigned"
    patients ||--o{ documents : "owns"
    patients ||--o{ agent_conversations : "context_for"

    agent_conversations ||--o{ agent_executions : "contains"
    agent_executions ||--o{ tool_invocations : "traces"
    agent_executions ||--o{ approval_requests : "proposes"
```

### Core Tables
1. **Identity & RBAC**: `roles`, `permissions`, `role_permissions`, `users` (9 roles: `super_admin`, `doctor`, `surgeon`, `transplant_coordinator`, `nurse`, `pathology_staff`, `endoscopy_staff`, `opd_staff`, `researcher`), `user_sessions`.
2. **Clinical Core**: `patients` (MRN, synthetic flag, de-identified code for researchers, consent flags, blood group, primary diagnosis, Child-Pugh / MELD-Na metadata), `encounters` (OPD/IPD/ICU/Emergency/Post-Transplant), `clinical_observations`, `laboratory_results` (bilirubin, ALT, AST, ALP, GGT, albumin, INR, creatinine, haemoglobin, platelets, sodium + reference ranges & flags), `imaging_reports`, `biopsy_reports` (Metavir/Ishak fibrosis & necroinflammatory scores, OCR status), `endoscopy_reports` (variceal grading, band ligation, prep/consent status), `procedures`.
3. **Workflow Modules**: `transplant_evaluations` (workup checklist, MDT review status, coordinator tasks, missing docs, post-transplant tracking), `appointments` (department-wise OPD scheduling, conflict detection, doctor slots), `follow_up_tasks` (English/Hindi instructions, reminder status, warning symptom escalation), `notifications`.
4. **Documents & Knowledge Base**: `documents` (patient documents & clinical SOPs/guidelines, SHA-256 deduplication hash, version, access-control tags, ingestion/OCR status, Qdrant collection sync state).
5. **Agentic AI & Governance**: `agent_conversations`, `agent_messages`, `agent_executions` (LangGraph run ID, intent, routed agents, token/latency metrics, status), `tool_invocations` (tool name, RBAC check result, sanitised args/output, duration), `approval_requests` (original request, generated payload, clinician edits, approver ID, decision, resulting DB mutation), `audit_events` (append-only hash-chained `prev_hash` + `event_hash`, actor, resource, action, privacy-aware metadata).

---

## 4. Frontend Design System (Enterprise Clinical SaaS)

- **Palette**:
  - Canvas Background: `#F8FAFC` (Soft Clinical Slate)
  - Elevated Surface / Cards: `#FFFFFF` with subtle `1px solid #E2E8F0` borders
  - Soft-Blue Accents & Clinical Highlights: `#EFF6FF` (tint), `#DBEAFE` (hover/pill), `#1D4ED8` / `#2563EB` (primary interactive blue), `#0EA5E9` (diagnostic telemetry accent)
  - Deep Navy Typography: `#0F172A` (headings), `#1E293B` (primary body), `#475569` (secondary metadata), `#64748B` (captions)
  - Semantic Status Tokens: Normal/Approved `#059669` (`#ECFDF5`), Warning/Pending `#D97706` (`#FFFBEB`), Critical/Escalation `#DC2626` (`#FEF2F2`), Info/Synthetic `#0284C7` (`#F0F9FF`)
- **Typography**: `Inter` / system geometric sans for clinical readability, `JetBrains Mono` / tabular numerals (`font-variant-numeric: tabular-nums`) for lab values, MRNs, MELD scores, and timestamps.
- **Layout & Accessibility**:
  - Collapsible 260px -> 72px role-aware sidebar + sticky 64px top bar (Global Search, Department Selector, Notification Centre, User Profile & Role Badge).
  - Native `<dialog>` (`showModal()`) for confirmations/forms, `popover="manual"` + live region for persistent stackable toasts, semantic `<table >` with sticky headers & container-query responsiveness, visible `:focus-visible` rings, 44px+ hit targets.

---

## 5. Phased Implementation Plan

1. **Phase 1 — Foundation, RBAC, Synthetic Data, Application Shell & Operational Overview**:
   - Backend clean architecture, JWT auth + RBAC (9 roles), UUID schema + Alembic migrations, idempotent synthetic liver hospital dataset, Dashboard/Patients/Users/Audit/Notifications APIs, tamper-evident hash-chained audit logs, rate limiting.
   - Frontend design system, AppShell, Login (with clearly labelled demo accounts), Overview Dashboard (synthetic demo banner + charts + operational metrics), User Management, Audit Logs, Settings, and structured route views for all 16 pages.
   - Full Phase 1 verification (pytest, build, live backend + frontend inspection).
2. **Phase 2 — Patient 360°, Clinical Records, Document Management & Qdrant RAG Platform**:
   - Patient 360° unified chronological API & interactive UI with longitudinal lab biomarker trend charts (all 11 liver parameters), consultations, imaging, biopsy, endoscopy, transplant & follow-up tabs.
   - PyMuPDF + Tesseract OCR ingestion, prompt-injection/file-type security scanner, SHA-256 deduplication, chunking, Sentence Transformers / configurable embeddings, Qdrant vector indexing, hybrid search, page-level citations, Medical Knowledge Base & Document Management UI.
3. **Phase 3 — LangGraph Multi-Agent Orchestrator, Configurable LLM & AI Command Centre**:
   - LangGraph StateGraph orchestrator, bounded execution, conditional routing, least-privilege tool registry, configurable LLM provider (`mock` deterministic clinical engine + `openai_compatible` / `ollama` with PII guardrails), SSE streaming.
   - Clinical Assistant Agent + AI Command Centre (patient-context picker, doc upload, streaming trace, agent-routing pills, tool-call timeline, structured result cards, source citations, approval CTA) + Agent Activity Monitor.
4. **Phase 4 — Five Specialised Clinical Workflow Agents & Dedicated Modules**:
   - Liver Transplant Agent + Transplant Management UI (MDT status, workup checklist, coordinator tasks, safety guardrails).
   - Biopsy Intelligence Agent + Biopsy UI (PDF/OCR extraction, serial fibrosis comparison, digital pathology readiness).
   - Endoscopy Workflow Agent + Endoscopy UI (scheduling, prep/consent tracking, variceal/ERCP extraction).
   - OPD Scheduling Agent + OPD UI (conflict detection, doctor availability, booking/reschedule/cancel across 5 OPDs).
   - Patient Follow-up Agent + Follow-up UI (English/Hindi clinician-approved discharge instructions, warning-symptom escalation).
5. **Phase 5 — Human Approval Centre, HL7/FHIR Hospital Adapters, Evaluation Harness, Docker & Docs**:
   - Mandatory Approval Centre (review/edit/approve/reject with atomic execution + audit trail).
   - Configurable Hospital Integration Adapters (EHR, HIS, LIS, RIS, Pathology, Endoscopy, Appointments, Storage + FHIR R4 / HL7 v2 mappers).
   - Comprehensive test & evaluation suite (RBAC, prompt injection, retrieval precision/recall, routing accuracy, citation correctness, approval compliance) + Docker Compose + complete technical documentation.
