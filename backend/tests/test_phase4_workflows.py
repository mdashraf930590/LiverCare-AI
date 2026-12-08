from datetime import datetime, timedelta, timezone
import fitz


def _login(client, email: str) -> str:
    resp = client.post("/api/v1/auth/login", json={"email": email, "password": "LiverCare@2026"})
    assert resp.status_code == 200, resp.text
    return resp.json()["access_token"]


def test_transplant_and_biopsy_workflows(client):
    tx_token = _login(client, "transplant@livercare.demo")
    path_token = _login(client, "pathology@livercare.demo")

    tx_list = client.get(
        "/api/v1/transplant/evaluations", headers={"Authorization": f"Bearer {tx_token}"}
    )
    assert tx_list.status_code == 200
    assert "Organ allocation" in tx_list.json()["guardrail_notice"]
    eval_id = tx_list.json()["items"][0]["id"]

    upd = client.patch(
        f"/api/v1/transplant/evaluations/{eval_id}",
        headers={"Authorization": f"Bearer {tx_token}"},
        json={"notes": "Updated MDT prep note in synthetic test."},
    )
    assert upd.status_code == 200

    # Biopsy PDF extraction
    patients = client.get(
        "/api/v1/patients", headers={"Authorization": f"Bearer {path_token}"}
    ).json()["items"]
    doc = fitz.open()
    page = doc.new_page()
    page.insert_text((72, 72), "Liver core biopsy shows 14 portal tracts, Metavir F3 fibrosis, A2 activity, S1 steatosis.")
    pdf_bytes = doc.tobytes()
    doc.close()

    ing = client.post(
        "/api/v1/biopsy/ingest",
        headers={"Authorization": f"Bearer {path_token}"},
        data={"patient_id": patients[0]["id"], "specimen_site": "Right Lobe"},
        files={"file": ("biopsy_test.pdf", pdf_bytes, "application/pdf")},
    )
    assert ing.status_code == 201
    bx = ing.json()
    assert "F3" in bx["fibrosis_stage"]

    fin = client.patch(
        f"/api/v1/biopsy/reports/{bx['id']}",
        headers={"Authorization": f"Bearer {path_token}"},
        json={"status": "final"},
    )
    assert fin.status_code == 200


def test_endoscopy_opd_conflict_and_followup_escalation(client):
    endo_token = _login(client, "endoscopy@livercare.demo")
    opd_token = _login(client, "opd@livercare.demo")
    nurse_token = _login(client, "nurse@livercare.demo")

    patients = client.get(
        "/api/v1/patients", headers={"Authorization": f"Bearer {opd_token}"}
    ).json()["items"]
    pid = patients[0]["id"]

    # Endoscopy schedule & consent
    future = (datetime.now(timezone.utc) + timedelta(days=3)).replace(microsecond=0)
    en_res = client.post(
        "/api/v1/endoscopy/procedures",
        headers={"Authorization": f"Bearer {endo_token}"},
        json={"patient_id": pid, "procedure_type": "Surveillance OGD", "procedure_date": future.isoformat()},
    )
    assert en_res.status_code == 201
    eid = en_res.json()["id"]
    en_upd = client.patch(
        f"/api/v1/endoscopy/procedures/{eid}",
        headers={"Authorization": f"Bearer {endo_token}"},
        json={"consent_signed": True, "status": "completed"},
    )
    assert en_upd.status_code == 200

    # OPD conflict detection
    slot_time = (datetime.now(timezone.utc) + timedelta(days=5, hours=2)).replace(microsecond=0)
    b1 = client.post(
        "/api/v1/opd/appointments",
        headers={"Authorization": f"Bearer {opd_token}"},
        json={
            "patient_id": pid,
            "department": "hepatology",
            "doctor_name": "Dr. Kavita Rao",
            "scheduled_at": slot_time.isoformat(),
            "duration_minutes": 30,
        },
    )
    assert b1.status_code == 201

    b_conflict = client.post(
        "/api/v1/opd/appointments",
        headers={"Authorization": f"Bearer {opd_token}"},
        json={
            "patient_id": patients[1]["id"],
            "department": "hepatology",
            "doctor_name": "Dr. Kavita Rao",
            "scheduled_at": (slot_time + timedelta(minutes=10)).isoformat(),
            "duration_minutes": 20,
        },
    )
    assert b_conflict.status_code == 409

    # Follow-up bilingual + escalation
    fu = client.post(
        "/api/v1/followups/tasks",
        headers={"Authorization": f"Bearer {nurse_token}"},
        json={
            "patient_id": pid,
            "title": "Post-Paracentesis Monitoring",
            "due_at": future.isoformat(),
            "instructions_en": "Monitor puncture site and report fever.",
            "instructions_hi": "टांके की जगह देखें और बुखार आने पर सूचित करें।",
        },
    )
    assert fu.status_code == 201
    assert fu.json()["approval_request_id"] is not None

    esc = client.post(
        f"/api/v1/followups/tasks/{fu.json()['id']}/escalate",
        headers={"Authorization": f"Bearer {nurse_token}"},
        json={"warning_symptoms": ["Fever 101.4 F"], "escalate_to": "Dr. Kavita Rao"},
    )
    assert esc.status_code == 200
    assert esc.json()["status"] == "escalated"
