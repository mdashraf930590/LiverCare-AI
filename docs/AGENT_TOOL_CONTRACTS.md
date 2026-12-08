# LiverCare AI — LangGraph Orchestrator & Least-Privilege Agent Tool Contracts

## Architecture
The central `StateGraph` (`backend/app/agents/orchestrator.py`) enforces:
1. **Input Safety Gate**: `scan_for_prompt_injection` blocks instruction-override, XSS, and SQL injection attempts.
2. **Supervisor Router**: Classifies single-agent or multi-agent intent across the 6 specialists.
3. **Bounded Specialist Loop**: `max_steps = 8` prevents infinite agent loops.
4. **Least-Privilege Tool Runner**: Every tool invocation validates `user_permissions` before querying SQL or Qdrant and logs `ToolInvocation(rbac_authorized=...)`.
5. **Structured Output Contract**: Every response separates:
   - `source_derived_facts`
   - `generated_summary`
   - `missing_information`
   - `items_requiring_clinician_review`
   - `citations` (page-verified)
6. **Mandatory HITL Checkpoint**: Drafted summaries, discharge instructions, and bilingual communications automatically enqueue an `ApprovalRequest` for clinician review.

## Tool Permission Contracts
| Tool Name | Agent(s) | Required Permission (any) |
| :--- | :--- | :--- |
| `get_patient_overview` | Clinical Assistant | `patients:read`, `patients:read_deidentified` |
| `get_longitudinal_labs` | Clinical Assistant | `labs:read` |
| `search_medical_knowledge` | Clinical Assistant | `knowledge:read` |
| `get_transplant_evaluations` | Liver Transplant | `transplant:read` |
| `get_biopsy_reports` | Biopsy Intelligence | `biopsy:read` |
| `get_endoscopy_workflows` | Endoscopy Workflow | `endoscopy:read` |
| `get_opd_appointments` | OPD Scheduling | `opd:read` |
| `get_followup_tasks` | Patient Follow-up | `followup:read` |

## Clinical Safety Boundaries
- **Liver Transplant Agent**: Tracks checklists, clearances, and missing documents; **never** determines transplant eligibility or organ allocation.
- **Patient Follow-up Agent**: Drafts bilingual EN/HI instructions for clinician approval and escalates warning symptoms; **never** diagnoses, prescribes, or modifies treatment.
