# LiverCare AI — Clinical Intelligence & Multi-Agent Hospital Workflow Platform

LiverCare AI is a full-stack, role-based, multi-agent clinical intelligence and workflow automation platform designed for a specialised liver hospital covering **Hepatology, Gastroenterology, Liver Surgery, Endoscopy, Liver Biopsy, Liver Transplantation, ICU Care, and Post-Transplant Services**.

> **Important Notice:** All clinical data, operational KPIs, and demo accounts in this repository are **100% synthetic de-identified demonstration data**. All clinical diagnosis, treatment, transplant eligibility, and emergency decisions remain strictly under qualified clinical supervision.

## Core Architecture
- **Frontend**: React 19, TypeScript, Tailwind CSS v4, Lucide icons, 16 dedicated pages with collapsible role-aware navigation, Patient 360° longitudinal biomarker charts, SSE-streaming AI Command Centre, and native accessible `<dialog>` modals.
- **Backend**: FastAPI, SQLAlchemy 2.0 (normalised UUID schema), Alembic migrations, PostgreSQL (with SQLite local dev/test support), Qdrant vector store, Redis support, PyMuPDF + Tesseract OCR.
- **Multi-Agent Orchestration**: Central **LangGraph `StateGraph`** orchestrator routing across 6 specialised least-privilege agents:
  1. **Clinical Assistant Agent** (Patient 360° & 11-biomarker longitudinal labs + RAG)
  2. **Liver Transplant Agent** (Workup checklists, MDT status, missing docs; no autonomous allocation)
  3. **Biopsy Intelligence Agent** (PDF/OCR histopathology extraction & Metavir staging)
  4. **Endoscopy Workflow Agent** (Scheduling, prep/consent tracking, EVL/ERCP reports)
  5. **OPD Scheduling Agent** (5 specialised OPDs with slot conflict detection)
  6. **Patient Follow-up Agent** (Clinician-approved English/Hindi instructions & symptom escalation)
- **Governance & Interoperability**: Mandatory Human Approval Centre, SHA-256 hash-chained tamper-evident audit logs, 9-role RBAC with researcher de-identification, and HL7 FHIR R4 / HL7 v2 ORU^R01 adapters.

## Documentation
- [Architecture & Phased Plan](docs/ARCHITECTURE_AND_PLAN.md)
- [Development Checklist](docs/DEVELOPMENT_CHECKLIST.md)
- [Database ER Diagram](docs/DATABASE_ER.md)
- [API Specification](docs/API_SPEC.md)
- [Agent Tool Contracts](docs/AGENT_TOOL_CONTRACTS.md)
- [Security & Compliance](docs/SECURITY_AND_COMPLIANCE.md)
- [Deployment Guide](docs/DEPLOYMENT_GUIDE.md)
