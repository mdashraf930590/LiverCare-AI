# LiverCare AI — Security, Privacy & Clinical Governance Architecture

## 1. Authentication, Session & RBAC Controls
- **Passwords**: Salted `bcrypt` hashing (`core/security.py`).
- **Tokens**: Signed HS256 JWTs with unique `jti` tracked in `user_sessions` for immediate server-side revocation on logout.
- **9 Least-Privilege Roles**: `super_admin`, `doctor`, `surgeon`, `transplant_coordinator`, `nurse`, `pathology_staff`, `endoscopy_staff`, `opd_staff`, `researcher`.
- **Researcher De-identification**: Enforced at backend query and serialization layers (`patients`, `patient_360`, `documents`, `rag_service`, `fhir_export`). Only `consent_research=True` and `is_deidentified=True` datasets are accessible.

## 2. AI & Document Security Guards
- **External LLM PHI Guardrail**: `ALLOW_EXTERNAL_LLM_PHI=false` by default; `LLMProvider` blocks sending identifiable patient context to external APIs and falls back to local deterministic synthesis.
- **Prompt Injection Defense**: Both chat requests and extracted PDF/OCR document text are scanned by `scan_for_prompt_injection` before reaching RAG or LangGraph.
- **Upload Validation**: Extension whitelist (`.pdf`, `.png`, `.jpg`, `.jpeg`, `.txt`, `.md`), 20 MB cap, magic-byte signature verification, and SHA-256 deduplication.

## 3. Audit Integrity, Rate Limiting & Data Retention
- **Tamper-Evident Audit Chain**: `audit_events` links every record via `prev_hash` -> `SHA-256(canonical_event)` and strips sensitive keys (`password`, `token`, `secret`) before logging.
- **Rate Limiting**: `RateLimitMiddleware` enforces per-client sliding-window throttling (`429` on excess).
- **Retention & Encryption**: `DATA_RETENTION_DAYS=2555` default config; `encrypt_sensitive_text` / `decrypt_sensitive_text` Fernet helper available for sensitive fields at rest; TLS termination configured at reverse proxy / ingress in production.

## 4. Regulatory Disclaimer
Synthetic demonstration data only. Prior to production clinical deployment, institutions must complete HIPAA/DPDP/DISHA compliance review, clinical validation studies, KMS/Vault secret provisioning, and TLS certificate management.
