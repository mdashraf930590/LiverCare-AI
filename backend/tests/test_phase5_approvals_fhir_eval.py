from datetime import datetime, timedelta, timezone

from app.agents.orchestrator import classify_intent_and_agents


def _login(client, email: str) -> str:
    resp = client.post("/api/v1/auth/login", json={"email": email, "password": "LiverCare@2026"})
    assert resp.status_code == 200, resp.text
    return resp.json()["access_token"]


def test_human_approval_workflow_edit_approve_and_rbac(client):
    nurse_token = _login(client, "nurse@livercare.demo")
    doc_token = _login(client, "doctor@livercare.demo")

    patients = client.get(
        "/api/v1/patients", headers={"Authorization": f"Bearer {doc_token}"}
    ).json()["items"]
    pid = patients[0]["id"]

    # Nurse creates a follow-up task -> queues approval
    fu_resp = client.post(
        "/api/v1/followups/tasks",
        headers={"Authorization": f"Bearer {nurse_token}"},
        json={
            "patient_id": pid,
            "title": "Post-Discharge Lactulose & Encephalopathy Check",
            "due_at": (datetime.now(timezone.utc) + timedelta(days=2)).isoformat(),
            "instructions_en": "Monitor alertness and bowel frequency.",
        },
    )
    assert fu_resp.status_code == 201
    task_id = fu_resp.json()["id"]
    approval_id = fu_resp.json()["approval_request_id"]

    # Nurse CANNOT decide approvals (403)
    denied = client.post(
        f"/api/v1/approvals/{approval_id}/decide",
        headers={"Authorization": f"Bearer {nurse_token}"},
        json={"decision": "approve"},
    )
    assert denied.status_code == 403

    # Doctor edits instructions and approves -> FollowUpTask becomes approved_by_clinician=True
    decided = client.post(
        f"/api/v1/approvals/{approval_id}/decide",
        headers={"Authorization": f"Bearer {doc_token}"},
        json={
            "decision": "approve",
            "modified_output": {
                "follow_up_task_id": task_id,
                "instructions_en": "Monitor alertness daily; report drowsiness immediately.",
                "instructions_hi": "प्रतिदिन सतर्कता पर ध्यान दें; अधिक नींद आने पर तुरंत सूचित करें।",
            },
            "reviewer_notes": "Reviewed and refined bilingual phrasing.",
        },
    )
    assert decided.status_code == 200
    assert decided.json()["status"] == "executed"
    assert decided.json()["resulting_changes"]["approved_by_clinician"] is True

    # Confirm FollowUpTask reflects clinician approval & edit
    tasks = client.get(
        "/api/v1/followups/tasks", headers={"Authorization": f"Bearer {doc_token}"}
    ).json()["items"]
    updated_task = next(t for t in tasks if t["id"] == task_id)
    assert updated_task["approved_by_clinician"] is True
    assert "drowsiness" in updated_task["instructions_en"]


def test_fhir_r4_bundle_and_hl7_oru_adapters(client):
    doc_token = _login(client, "doctor@livercare.demo")
    res_token = _login(client, "researcher@livercare.demo")

    adapters = client.get(
        "/api/v1/integrations/adapters", headers={"Authorization": f"Bearer {doc_token}"}
    )
    assert adapters.status_code == 200
    assert len(adapters.json()["adapters"]) == 8

    patients = client.get(
        "/api/v1/patients", headers={"Authorization": f"Bearer {doc_token}"}
    ).json()["items"]
    p1 = next(p for p in patients if p["mrn"] == "LC-SYN-1001")

    fhir = client.get(
        f"/api/v1/integrations/fhir/Patient/{p1['id']}",
        headers={"Authorization": f"Bearer {doc_token}"},
    )
    assert fhir.status_code == 200
    bundle = fhir.json()
    assert bundle["resourceType"] == "Bundle"
    assert bundle["total"] >= 10
    assert bundle["entry"][0]["resource"]["resourceType"] == "Patient"

    # Researcher FHIR export must remain de-identified
    fhir_res = client.get(
        f"/api/v1/integrations/fhir/Patient/{p1['id']}",
        headers={"Authorization": f"Bearer {res_token}"},
    )
    assert fhir_res.status_code == 200
    assert fhir_res.json()["entry"][0]["resource"]["name"][0]["text"].startswith("Subject DEID-")

    hl7 = client.get(
        f"/api/v1/integrations/hl7/oru/{p1['id']}",
        headers={"Authorization": f"Bearer {doc_token}"},
    )
    assert hl7.status_code == 200
    assert "ORU^R01" in hl7.text
    assert "OBX|" in hl7.text


def test_agent_routing_and_rag_evaluation_benchmark(client):
    """Quantitative routing & retrieval benchmark over synthetic clinical test cases."""
    routing_cases = [
        ("Compare longitudinal bilirubin, ALT, and INR trends", {"clinical_assistant"}),
        ("Check missing transplant MDT workup clearance documents", {"liver_transplant"}),
        ("Extract Metavir fibrosis stage from liver biopsy report", {"biopsy_intelligence"}),
        ("Check EVL endoscopy prep and consent status", {"endoscopy_workflow"}),
        ("Book a Hepatology OPD appointment slot", {"opd_scheduling"}),
        ("Draft Hindi discharge follow-up instructions for warning symptoms", {"patient_followup"}),
    ]
    correct = 0
    for prompt, expected in routing_cases:
        _, routed = classify_intent_and_agents(prompt)
        if expected.issubset(set(routed)):
            correct += 1
    routing_accuracy = correct / len(routing_cases)
    assert routing_accuracy == 1.0

    # RAG Precision/Recall check on seeded SOPs
    doc_token = _login(client, "doctor@livercare.demo")
    rag_cases = [
        ("pre-liver transplant MDT workup checklist", "sop_liver_transplant_mdt_v2_4.md"),
        ("variceal bleeding post-EVL follow-up red-flag escalation", "protocol_variceal_evl_v3_1.md"),
        ("Metavir fibrosis portal tract adequacy criteria", "guide_biopsy_metavir_v1_8.md"),
    ]
    hits = 0
    for q, expected_file in rag_cases:
        resp = client.post(
            "/api/v1/knowledge/query",
            headers={"Authorization": f"Bearer {doc_token}"},
            json={"query": q, "top_k": 3},
        )
        assert resp.status_code == 200
        files = {c["filename"] for c in resp.json()["citations"]}
        if expected_file in files:
            hits += 1
    recall_at_3 = hits / len(rag_cases)
    assert recall_at_3 == 1.0
