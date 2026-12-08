# LiverCare AI — Live Development Checklist

## Phase 1: Foundation, Auth, RBAC, Synthetic DB, App Shell & Overview Dashboard
- [x] Workspace inspection & architecture documentation (`docs/ARCHITECTURE_AND_PLAN.md`)
- [x] Backend Python environment (`uv`) with FastAPI, SQLAlchemy 2.0, Alembic, Pydantic v2, Passlib/BCrypt, Python-JOSE, Pytest
- [x] Normalised UUID database schema & initial Alembic migration (all core clinical, workflow, agent, approval & audit tables)
- [x] Role-based access control (9 roles) & least-privilege permission enforcement + researcher de-identification enforcement
- [x] Tamper-evident hash-chained audit logging service & centralised exception/privacy-aware error handling
- [x] Idempotent synthetic liver hospital seed data (cirrhosis, CLD, HCC, transplant eval, post-transplant, biopsy, endoscopy, OPD, follow-up, approvals, audit logs)
- [x] Phase 1 REST APIs (Auth, Users/Roles, Dashboard Metrics, Patients Summary, Notifications, Audit Logs, Health)
- [x] Frontend Vite + React + TypeScript + Tailwind CSS setup & clinical design system tokens
- [x] Collapsible role-aware AppShell (Sidebar, TopNav, Global Search, Department Selector, Notification Centre, Profile)
- [x] Login page + Operational Overview Dashboard (synthetic data badge, KPI cards, interactive charts, quick clinical queues) + User Management + Audit Logs + Settings
- [x] Phase 1 Verification: Backend pytest suite (6/6 passed), Alembic migration, Frontend TypeScript & Vite build, live backend/frontend server startup (Chrome DevTools remote debugging not active on host)

## Phase 2: Patient 360°, Clinical Records, Document Management & Qdrant RAG Platform
- [x] Patient 360° unified timeline API & 11-biomarker longitudinal lab analytics
- [x] Clinical Records & Patient 360° interactive UI (timeline, lab charts, filters, pagination)
- [x] Secure document ingestion (PyMuPDF + Tesseract OCR + malware/prompt-injection guard + SHA-256 deduplication)
- [x] Qdrant vector indexing, configurable embeddings, hybrid retrieval & page-level citation verification
- [x] Medical Knowledge Base & Document Management UI

## Phase 3: LangGraph Orchestrator, Configurable LLM & AI Command Centre
- [x] Configurable LLM & embedding provider abstraction (mock + local/approved cloud + PII guard)
- [x] LangGraph StateGraph orchestrator, explicit state schema, conditional routing, bounded execution & trace persistence
- [x] Clinical Assistant Agent & least-privilege clinical tools
- [x] AI Command Centre UI (SSE streaming, patient context, doc upload, routing & tool-call timeline, citations, approval hooks)
- [x] Agent Activity Monitor UI

## Phase 4: Five Specialised Clinical Workflow Agents & Modules
- [x] Liver Transplant Agent + Liver Transplant Management UI
- [x] Biopsy Intelligence Agent + Biopsy Intelligence UI
- [x] Endoscopy Workflow Agent + Endoscopy Management UI
- [x] OPD Scheduling Agent + OPD Scheduling UI
- [x] Patient Follow-up Agent (English/Hindi + symptom escalation) + Patient Follow-up UI

## Phase 5: Approval Governance, Hospital Integration Adapters, Evaluation, Docker & Docs
- [x] Human Approval & Governance Centre (edit/approve/reject + atomic state execution + audit trail)
- [x] Hospital Data Integration Layer (EHR, HIS, LIS, RIS, Pathology, Endoscopy, Appointments, Doc Storage + HL7/FHIR readiness)
- [x] Comprehensive tests & quantitative evaluation harness (routing, RAG precision/recall, citations, RBAC, prompt injection)
- [x] Docker Compose (`postgres`, `qdrant`, `redis`, `backend`, `frontend`) & complete technical documentation
