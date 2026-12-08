from datetime import date, datetime, timedelta, timezone
import hashlib

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.rbac import ROLE_DEFINITIONS
from app.core.security import hash_password
from app.domain.enums import (
    AgentType,
    ApprovalCategory,
    ApprovalStatus,
    Department,
    EncounterType,
    PermissionCode,
    RoleName,
)
from app.models import (
    AgentConversation,
    AgentExecution,
    AgentMessage,
    Appointment,
    ApprovalRequest,
    BiopsyReport,
    ClinicalObservation,
    Document,
    DocumentChunk,
    Encounter,
    EndoscopyReport,
    FollowUpTask,
    ImagingReport,
    LaboratoryResult,
    Notification,
    Patient,
    Permission,
    Procedure,
    Role,
    RolePermission,
    ToolInvocation,
    TransplantEvaluation,
    User,
)
from app.services.audit_service import record_audit_event

LAB_DEFINITIONS = {
    "BILIRUBIN": ("Total Bilirubin", "mg/dL", 0.2, 1.2),
    "ALT": ("Alanine Aminotransferase (ALT)", "U/L", 7.0, 45.0),
    "AST": ("Aspartate Aminotransferase (AST)", "U/L", 8.0, 40.0),
    "ALP": ("Alkaline Phosphatase (ALP)", "U/L", 40.0, 129.0),
    "GGT": ("Gamma-Glutamyl Transferase (GGT)", "U/L", 8.0, 61.0),
    "ALBUMIN": ("Serum Albumin", "g/dL", 3.5, 5.2),
    "INR": ("INR (Prothrombin Ratio)", "ratio", 0.85, 1.15),
    "CREATININE": ("Serum Creatinine", "mg/dL", 0.6, 1.3),
    "HAEMOGLOBIN": ("Haemoglobin", "g/dL", 12.0, 16.5),
    "PLATELETS": ("Platelet Count", "x10^9/L", 150.0, 400.0),
    "SODIUM": ("Serum Sodium", "mmol/L", 136.0, 145.0),
}


def _flag_for(val: float, low: float, high: float) -> str:
    if val < low:
        return "low"
    if val > high:
        return "high"
    return "normal"


def seed_database(db: Session) -> dict[str, int]:
    """Idempotently populate roles, permissions, demo staff, and synthetic clinical records."""
    now = datetime.now(timezone.utc)
    today_start = now.replace(hour=9, minute=30, second=0, microsecond=0)

    # 1. Permissions & Roles
    perm_map: dict[str, Permission] = {}
    for p in PermissionCode:
        existing = db.scalar(select(Permission).where(Permission.code == p.value))
        if not existing:
            existing = Permission(
                code=p.value,
                category=p.value.split(":")[0],
                description=f"Permission for {p.value}",
            )
            db.add(existing)
            db.flush()
        perm_map[p.value] = existing

    role_map: dict[str, Role] = {}
    for r_enum, meta in ROLE_DEFINITIONS.items():
        role_obj = db.scalar(select(Role).where(Role.name == r_enum.value))
        if not role_obj:
            role_obj = Role(
                name=r_enum.value,
                display_name=meta["display_name"],
                description=meta["description"],
                is_clinical=meta["is_clinical"],
            )
            db.add(role_obj)
            db.flush()
            for p_enum in meta["permissions"]:
                db.add(RolePermission(role_id=role_obj.id, permission_id=perm_map[p_enum.value].id))
        role_map[r_enum.value] = role_obj
    db.flush()

    # 2. Demo Users across all 9 roles
    demo_users = [
        ("admin@livercare.demo", "Arjun Mehta", RoleName.SUPER_ADMIN, Department.ADMINISTRATION, "Chief Medical Information Officer"),
        ("doctor@livercare.demo", "Dr. Kavita Rao", RoleName.DOCTOR, Department.HEPATOLOGY, "Senior Consultant Hepatologist"),
        ("surgeon@livercare.demo", "Dr. Vikram Deshmukh", RoleName.SURGEON, Department.LIVER_SURGERY, "Lead HPB & Liver Transplant Surgeon"),
        ("transplant@livercare.demo", "Ananya Sharma", RoleName.TRANSPLANT_COORDINATOR, Department.LIVER_TRANSPLANT, "Senior Transplant Coordinator"),
        ("nurse@livercare.demo", "Priya Nair", RoleName.NURSE, Department.ICU, "Liver ICU Charge Nurse"),
        ("pathology@livercare.demo", "Dr. Rohan Kulkarni", RoleName.PATHOLOGY_STAFF, Department.PATHOLOGY, "Consultant Hepatopathologist"),
        ("endoscopy@livercare.demo", "Meera Iyer", RoleName.ENDOSCOPY_STAFF, Department.ENDOSCOPY, "Senior Endoscopy Technologist"),
        ("opd@livercare.demo", "Suresh Verma", RoleName.OPD_STAFF, Department.OPD, "OPD Scheduling Supervisor"),
        ("researcher@livercare.demo", "Dr. Neha Kapoor", RoleName.RESEARCHER, Department.RESEARCH, "Clinical Hepatology Data Scientist"),
    ]
    default_hash = hash_password("LiverCare@2026")
    user_map: dict[str, User] = {}
    for email, full_name, role_enum, dept_enum, designation in demo_users:
        u = db.scalar(select(User).where(User.email == email))
        if not u:
            u = User(
                email=email,
                full_name=full_name,
                hashed_password=default_hash,
                role_id=role_map[role_enum.value].id,
                department=dept_enum.value,
                designation=designation,
                phone="+91-98000-00001",
                is_active=True,
            )
            db.add(u)
            db.flush()
        user_map[role_enum.value] = u

    # Check if synthetic patients already seeded
    existing_patients = db.scalars(select(Patient)).all()
    if existing_patients:
        db.commit()
        return {"patients": len(existing_patients), "users": len(user_map)}

    # 3. Synthetic De-identified Liver Hospital Patients (8 clinical archetypes)
    patient_specs = [
        {
            "mrn": "LC-SYN-1001",
            "deidentified_code": "DEID-HEP-001",
            "full_name": "Rameshwar Prasad (Synthetic)",
            "dob": date(1969, 4, 18),
            "gender": "Male",
            "blood_group": "O+",
            "preferred_language": "hi",
            "primary_department": Department.LIVER_TRANSPLANT.value,
            "primary_diagnosis": "Decompensated Alcohol-Related Cirrhosis with Refractory Ascites",
            "etiology": "Alcohol-Related Liver Disease (ALD)",
            "meld_na_score": 24,
            "child_pugh_class": "C",
            "care_status": "transplant_evaluation",
            "attending_physician": "Dr. Kavita Rao",
            "consent_research": True,
            "allergies": ["Penicillin"],
            "comorbidities": ["Portal Hypertension", "Grade II Esophageal Varices", "Type 2 Diabetes"],
            "labs_series": [
                (-60, {"BILIRUBIN": 3.4, "ALT": 48, "AST": 76, "ALP": 142, "GGT": 188, "ALBUMIN": 2.9, "INR": 1.62, "CREATININE": 1.1, "HAEMOGLOBIN": 10.6, "PLATELETS": 84, "SODIUM": 133}),
                (-20, {"BILIRUBIN": 4.2, "ALT": 44, "AST": 81, "ALP": 150, "GGT": 176, "ALBUMIN": 2.7, "INR": 1.78, "CREATININE": 1.3, "HAEMOGLOBIN": 10.1, "PLATELETS": 76, "SODIUM": 131}),
                (-2,  {"BILIRUBIN": 4.9, "ALT": 41, "AST": 79, "ALP": 156, "GGT": 169, "ALBUMIN": 2.5, "INR": 1.89, "CREATININE": 1.45, "HAEMOGLOBIN": 9.8, "PLATELETS": 71, "SODIUM": 129}),
            ],
        },
        {
            "mrn": "LC-SYN-1002",
            "deidentified_code": "DEID-SUR-002",
            "full_name": "Sunita Devi (Synthetic)",
            "dob": date(1963, 11, 5),
            "gender": "Female",
            "blood_group": "B+",
            "preferred_language": "hi",
            "primary_department": Department.LIVER_SURGERY.value,
            "primary_diagnosis": "Hepatocellular Carcinoma (BCLC Stage B) on MASLD Cirrhosis",
            "etiology": "MASLD / MASH",
            "meld_na_score": 14,
            "child_pugh_class": "A",
            "care_status": "surgical_workup",
            "attending_physician": "Dr. Vikram Deshmukh",
            "consent_research": True,
            "allergies": ["Sulfa drugs"],
            "comorbidities": ["Hypertension", "Compensated Cirrhosis", "Obesity"],
            "labs_series": [
                (-45, {"BILIRUBIN": 1.3, "ALT": 62, "AST": 69, "ALP": 168, "GGT": 134, "ALBUMIN": 3.6, "INR": 1.18, "CREATININE": 0.9, "HAEMOGLOBIN": 11.8, "PLATELETS": 128, "SODIUM": 138}),
                (-5,  {"BILIRUBIN": 1.6, "ALT": 58, "AST": 66, "ALP": 182, "GGT": 145, "ALBUMIN": 3.4, "INR": 1.24, "CREATININE": 0.95, "HAEMOGLOBIN": 11.4, "PLATELETS": 119, "SODIUM": 137}),
            ],
        },
        {
            "mrn": "LC-SYN-1003",
            "deidentified_code": "DEID-HEP-003",
            "full_name": "Arvind Krishnan (Synthetic)",
            "dob": date(1978, 7, 22),
            "gender": "Male",
            "blood_group": "A+",
            "preferred_language": "en",
            "primary_department": Department.HEPATOLOGY.value,
            "primary_diagnosis": "Chronic Hepatitis B with F3 Bridging Fibrosis",
            "etiology": "Chronic HBV Infection",
            "meld_na_score": 9,
            "child_pugh_class": "A",
            "care_status": "outpatient",
            "attending_physician": "Dr. Kavita Rao",
            "consent_research": True,
            "allergies": [],
            "comorbidities": ["Dyslipidemia"],
            "labs_series": [
                (-90, {"BILIRUBIN": 1.1, "ALT": 118, "AST": 92, "ALP": 108, "GGT": 82, "ALBUMIN": 4.0, "INR": 1.06, "CREATININE": 0.9, "HAEMOGLOBIN": 14.2, "PLATELETS": 172, "SODIUM": 140}),
                (-7,  {"BILIRUBIN": 0.9, "ALT": 54, "AST": 48, "ALP": 102, "GGT": 68, "ALBUMIN": 4.2, "INR": 1.02, "CREATININE": 0.88, "HAEMOGLOBIN": 14.4, "PLATELETS": 180, "SODIUM": 141}),
            ],
        },
        {
            "mrn": "LC-SYN-1004",
            "deidentified_code": "DEID-PTX-004",
            "full_name": "Meenakshi Joshi (Synthetic)",
            "dob": date(1974, 2, 14),
            "gender": "Female",
            "blood_group": "AB+",
            "preferred_language": "hi",
            "primary_department": Department.POST_TRANSPLANT.value,
            "primary_diagnosis": "Post-Living Donor Liver Transplant (Day +45) — Stable Graft",
            "etiology": "Cryptogenic Cirrhosis (Post-LDLT)",
            "meld_na_score": 8,
            "child_pugh_class": None,
            "care_status": "post_transplant",
            "attending_physician": "Dr. Vikram Deshmukh",
            "consent_research": True,
            "allergies": ["Latex"],
            "comorbidities": ["Post-LDLT Immunosuppression (Tacrolimus)", "Steroid-induced Hyperglycemia"],
            "labs_series": [
                (-30, {"BILIRUBIN": 2.4, "ALT": 96, "AST": 84, "ALP": 174, "GGT": 142, "ALBUMIN": 3.3, "INR": 1.19, "CREATININE": 1.15, "HAEMOGLOBIN": 10.8, "PLATELETS": 142, "SODIUM": 137}),
                (-10, {"BILIRUBIN": 1.3, "ALT": 42, "AST": 36, "ALP": 138, "GGT": 96, "ALBUMIN": 3.8, "INR": 1.04, "CREATININE": 1.05, "HAEMOGLOBIN": 11.6, "PLATELETS": 195, "SODIUM": 139}),
                (-1,  {"BILIRUBIN": 0.9, "ALT": 31, "AST": 28, "ALP": 118, "GGT": 64, "ALBUMIN": 4.0, "INR": 1.01, "CREATININE": 1.02, "HAEMOGLOBIN": 12.1, "PLATELETS": 212, "SODIUM": 140}),
            ],
        },
        {
            "mrn": "LC-SYN-1005",
            "deidentified_code": "DEID-END-005",
            "full_name": "Harpreet Singh (Synthetic)",
            "dob": date(1966, 9, 30),
            "gender": "Male",
            "blood_group": "O-",
            "preferred_language": "en",
            "primary_department": Department.ENDOSCOPY.value,
            "primary_diagnosis": "MASH Cirrhosis with High-Risk Esophageal Varices (Post-EVL)",
            "etiology": "MASH Cirrhosis",
            "meld_na_score": 17,
            "child_pugh_class": "B",
            "care_status": "outpatient",
            "attending_physician": "Dr. Kavita Rao",
            "consent_research": False,
            "allergies": [],
            "comorbidities": ["Portal Hypertensive Gastropathy", "Splenomegaly"],
            "labs_series": [
                (-14, {"BILIRUBIN": 2.1, "ALT": 51, "AST": 64, "ALP": 132, "GGT": 115, "ALBUMIN": 3.1, "INR": 1.41, "CREATININE": 1.0, "HAEMOGLOBIN": 9.4, "PLATELETS": 68, "SODIUM": 135}),
            ],
        },
        {
            "mrn": "LC-SYN-1006",
            "deidentified_code": "DEID-GAS-006",
            "full_name": "Farhana Begum (Synthetic)",
            "dob": date(1983, 6, 11),
            "gender": "Female",
            "blood_group": "B-",
            "preferred_language": "hi",
            "primary_department": Department.GASTROENTEROLOGY.value,
            "primary_diagnosis": "Primary Sclerosing Cholangitis (PSC) with Dominant Biliary Stricture",
            "etiology": "Autoimmune / Cholestatic (PSC)",
            "meld_na_score": 16,
            "child_pugh_class": "B",
            "care_status": "daycare_procedure",
            "attending_physician": "Dr. Kavita Rao",
            "consent_research": True,
            "allergies": ["Contrast media (mild)"],
            "comorbidities": ["Ulcerative Colitis (Quiescent)"],
            "labs_series": [
                (-21, {"BILIRUBIN": 5.6, "ALT": 78, "AST": 71, "ALP": 486, "GGT": 412, "ALBUMIN": 3.4, "INR": 1.22, "CREATININE": 0.85, "HAEMOGLOBIN": 11.2, "PLATELETS": 224, "SODIUM": 138}),
                (-3,  {"BILIRUBIN": 4.1, "ALT": 66, "AST": 59, "ALP": 392, "GGT": 328, "ALBUMIN": 3.5, "INR": 1.18, "CREATININE": 0.84, "HAEMOGLOBIN": 11.5, "PLATELETS": 230, "SODIUM": 139}),
            ],
        },
        {
            "mrn": "LC-SYN-1007",
            "deidentified_code": "DEID-ICU-007",
            "full_name": "Mahesh Babu Nair (Synthetic)",
            "dob": date(1971, 1, 27),
            "gender": "Male",
            "blood_group": "A-",
            "preferred_language": "en",
            "primary_department": Department.ICU.value,
            "primary_diagnosis": "Acute-on-Chronic Liver Failure (ACLF Grade 2) with Hepatic Encephalopathy",
            "etiology": "ALD + Acute Bacterial Trigger",
            "meld_na_score": 31,
            "child_pugh_class": "C",
            "care_status": "icu_inpatient",
            "attending_physician": "Dr. Kavita Rao",
            "consent_research": False,
            "allergies": [],
            "comorbidities": ["AKI Stage 1", "Grade II Hepatic Encephalopathy", "Coagulopathy"],
            "labs_series": [
                (-4, {"BILIRUBIN": 9.8, "ALT": 112, "AST": 154, "ALP": 164, "GGT": 210, "ALBUMIN": 2.3, "INR": 2.28, "CREATININE": 1.85, "HAEMOGLOBIN": 8.9, "PLATELETS": 52, "SODIUM": 127}),
                (-1, {"BILIRUBIN": 8.7, "ALT": 94, "AST": 132, "ALP": 158, "GGT": 195, "ALBUMIN": 2.5, "INR": 2.08, "CREATININE": 1.62, "HAEMOGLOBIN": 9.3, "PLATELETS": 58, "SODIUM": 130}),
            ],
        },
        {
            "mrn": "LC-SYN-1008",
            "deidentified_code": "DEID-PAT-008",
            "full_name": "Anjali Deshpande (Synthetic)",
            "dob": date(1989, 12, 3),
            "gender": "Female",
            "blood_group": "O+",
            "preferred_language": "en",
            "primary_department": Department.HEPATOLOGY.value,
            "primary_diagnosis": "Autoimmune Hepatitis (AIH) — Biochemical Remission Monitoring",
            "etiology": "Autoimmune Hepatitis Type 1",
            "meld_na_score": 10,
            "child_pugh_class": "A",
            "care_status": "outpatient",
            "attending_physician": "Dr. Kavita Rao",
            "consent_research": True,
            "allergies": ["Azathioprine intolerance (historical)"],
            "comorbidities": ["Hypothyroidism"],
            "labs_series": [
                (-120, {"BILIRUBIN": 2.6, "ALT": 342, "AST": 298, "ALP": 144, "GGT": 112, "ALBUMIN": 3.4, "INR": 1.28, "CREATININE": 0.78, "HAEMOGLOBIN": 12.2, "PLATELETS": 198, "SODIUM": 139}),
                (-15,  {"BILIRUBIN": 0.8, "ALT": 34, "AST": 31, "ALP": 96, "GGT": 44, "ALBUMIN": 4.1, "INR": 1.03, "CREATININE": 0.76, "HAEMOGLOBIN": 12.7, "PLATELETS": 225, "SODIUM": 140}),
            ],
        },
    ]

    patients: list[Patient] = []
    for spec in patient_specs:
        p = Patient(
            mrn=spec["mrn"],
            deidentified_code=spec["deidentified_code"],
            full_name=spec["full_name"],
            date_of_birth=spec["dob"],
            gender=spec["gender"],
            blood_group=spec["blood_group"],
            phone="+91-90000-11223",
            preferred_language=spec["preferred_language"],
            primary_department=spec["primary_department"],
            primary_diagnosis=spec["primary_diagnosis"],
            etiology=spec["etiology"],
            meld_na_score=spec["meld_na_score"],
            child_pugh_class=spec["child_pugh_class"],
            care_status=spec["care_status"],
            attending_physician=spec["attending_physician"],
            consent_clinical_ai=True,
            consent_research=spec["consent_research"],
            is_synthetic_demo=True,
            allergies=spec["allergies"],
            comorbidities=spec["comorbidities"],
        )
        db.add(p)
        db.flush()
        patients.append(p)

        # Labs
        for days_offset, values in spec["labs_series"]:
            collected = now + timedelta(days=days_offset)
            for code, val in values.items():
                name, unit, low, high = LAB_DEFINITIONS[code]
                db.add(
                    LaboratoryResult(
                        patient_id=p.id,
                        parameter_code=code,
                        parameter_name=name,
                        value_numeric=float(val),
                        unit=unit,
                        reference_low=low,
                        reference_high=high,
                        abnormal_flag=_flag_for(float(val), low, high),
                        collected_at=collected,
                    )
                )

        # Encounters & Observations
        enc = Encounter(
            patient_id=p.id,
            encounter_type=EncounterType.ICU.value if p.care_status == "icu_inpatient" else EncounterType.OPD.value,
            department=p.primary_department,
            clinician_name=p.attending_physician,
            encounter_date=now - timedelta(days=3),
            chief_complaint=f"Scheduled review for {p.primary_diagnosis}",
            assessment_summary=f"Synthetic clinical review: Child-Pugh {p.child_pugh_class or 'N/A'}, MELD-Na {p.meld_na_score}.",
            plan_summary="Continue longitudinal LFT/renal surveillance, protocol imaging, and multidisciplinary review.",
        )
        db.add(enc)
        db.flush()
        db.add(
            ClinicalObservation(
                patient_id=p.id,
                encounter_id=enc.id,
                category="vitals",
                observation_key="Blood Pressure / MAP",
                value_text="114/72 mmHg (MAP 86)",
                unit="mmHg",
                severity="normal",
                recorded_at=now - timedelta(days=3),
                recorded_by="Priya Nair",
            )
        )

    # 4. Imaging Reports
    db.add_all([
        ImagingReport(
            patient_id=patients[0].id,
            modality="Triphasic CT Abdomen",
            study_title="CT Liver Triphasic + Portal Venous Doppler",
            study_date=now - timedelta(days=8),
            findings="Shrunken nodular liver with caudate hypertrophy, moderate-to-gross ascites, patent main portal vein with hepatofugal flow, splenomegaly (15.4 cm). No arterial hyperenhancing focal lesion.",
            impression="Decompensated cirrhosis with portal hypertension and ascites. Negative for HCC.",
            radiologist="Dr. S. Raghavan",
            li_rads_category="LR-1",
        ),
        ImagingReport(
            patient_id=patients[1].id,
            modality="MRI Liver EOB-Primovist",
            study_title="Dynamic Contrast MRI Abdomen",
            study_date=now - timedelta(days=6),
            findings="Two arterial-phase hyperenhancing lesions in Segment VI (3.4 cm) and Segment VII (2.2 cm) demonstrating portal venous washout and capsule appearance.",
            impression="Two LR-5 lesions consistent with multifocal HCC (BCLC Stage B). No main portal vein tumour thrombus.",
            radiologist="Dr. S. Raghavan",
            li_rads_category="LR-5",
        ),
    ])

    # 5. Biopsy Reports (including pending reports for Dashboard KPI)
    db.add_all([
        BiopsyReport(
            patient_id=patients[2].id,
            accession_number="BX-2026-0412",
            biopsy_date=now - timedelta(days=80),
            specimen_site="Right Lobe Liver (Core Needle, 18G)",
            fibrosis_stage="F3 (Bridging Fibrosis, Metavir)",
            inflammation_grade="A2 (Moderate Interface Hepatitis)",
            steatosis_grade="S1 (Mild <10%)",
            histopathology_summary="11 portal tracts; portal lymphocytic infiltrate with focal piecemeal necrosis and porto-portal bridging fibrosis.",
            structured_observations={"portal_tracts": 11, "metavir_fibrosis": "F3", "metavir_activity": "A2", "bile_duct_injury": "absent"},
            ocr_confidence=0.96,
            wsi_ready_metadata={"scanner_compatible": True, "dicom_wsi_status": "not_linked"},
            pathologist="Dr. Rohan Kulkarni",
            status="final",
        ),
        BiopsyReport(
            patient_id=patients[7].id,
            accession_number="BX-2026-0518",
            biopsy_date=now - timedelta(days=115),
            specimen_site="Liver Parenchyma",
            fibrosis_stage="F2 (Periportal Fibrosis)",
            inflammation_grade="A3 (Severe Interface Hepatitis)",
            steatosis_grade="S0",
            histopathology_summary="Dense lymphoplasmacytic portal and periportal infiltrate with hepatocyte rosetting and emperipolesis consistent with active AIH.",
            structured_observations={"plasma_cells": "prominent", "rosetting": True, "metavir_fibrosis": "F2"},
            ocr_confidence=0.94,
            wsi_ready_metadata={"scanner_compatible": True, "dicom_wsi_status": "not_linked"},
            pathologist="Dr. Rohan Kulkarni",
            status="final",
        ),
        BiopsyReport(
            patient_id=patients[1].id,
            accession_number="BX-2026-0602",
            biopsy_date=now - timedelta(days=2),
            specimen_site="Targeted Liver Lesion Segment VI + Background Parenchyma",
            fibrosis_stage="Pending",
            inflammation_grade="Pending",
            steatosis_grade="Pending",
            histopathology_summary="Specimen received in Hepatopathology; H&E and reticulin/Glypican-3 IHC stains under processing.",
            structured_observations={"ihc_panel": ["Glypican-3", "HSP70", "GS"]},
            pathologist="Dr. Rohan Kulkarni",
            status="pending",
        ),
        BiopsyReport(
            patient_id=patients[7].id,
            accession_number="BX-2026-0609",
            biopsy_date=now - timedelta(days=1),
            specimen_site="Follow-up Liver Core Biopsy",
            fibrosis_stage="Pending",
            inflammation_grade="Pending",
            steatosis_grade="Pending",
            histopathology_summary="Scanned histopathology sheet uploaded; awaiting structured OCR verification and pathologist sign-off.",
            structured_observations={"follow_up_pair": "BX-2026-0518"},
            pathologist="Dr. Rohan Kulkarni",
            status="pending",
        ),
    ])

    # 6. Endoscopy Reports
    db.add_all([
        EndoscopyReport(
            patient_id=patients[4].id,
            procedure_code="ENDO-2026-0811",
            procedure_type="Upper GI Endoscopy + EVL (Band Ligation)",
            procedure_date=now - timedelta(days=10),
            prep_status="completed",
            consent_signed=True,
            findings="Three columns of Grade III esophageal varices with red wale signs in distal esophagus; mild portal hypertensive gastropathy.",
            interventions="4 multiband ligators applied successfully with satisfactory hemostasis.",
            variceal_grade="Grade III with red signs",
            endoscopist="Dr. Kavita Rao",
            follow_up_recommendation="Repeat surveillance OGD + EVL in 3 weeks; continue non-selective beta-blocker per physician.",
            status="completed",
        ),
        EndoscopyReport(
            patient_id=patients[0].id,
            procedure_code="ENDO-2026-0892",
            procedure_type="Surveillance Upper GI Endoscopy",
            procedure_date=today_start + timedelta(hours=3),
            prep_status="npo_verified",
            consent_signed=True,
            findings="Procedure scheduled in Endoscopy Suite 2.",
            interventions="Pending procedure execution",
            variceal_grade="Historical Grade II",
            endoscopist="Dr. Kavita Rao",
            follow_up_recommendation="Post-procedure observation 2 hours.",
            status="scheduled",
        ),
        EndoscopyReport(
            patient_id=patients[5].id,
            procedure_code="ENDO-2026-0895",
            procedure_type="ERCP + SpyGlass Cholangioscopy & Stent Exchange",
            procedure_date=now + timedelta(days=1),
            prep_status="prep_instructions_sent",
            consent_signed=False,
            findings="Scheduled for dominant common hepatic duct stricture evaluation.",
            interventions="Pending consent verification & anesthesia clearance",
            endoscopist="Dr. Vikram Deshmukh",
            follow_up_recommendation="Monitor post-ERCP amylase/lipase and bilirubin at 24h.",
            status="scheduled",
        ),
    ])

    # 7. Procedures
    db.add(
        Procedure(
            patient_id=patients[3].id,
            procedure_name="Living Donor Right Lobe Liver Transplantation",
            department=Department.LIVER_TRANSPLANT.value,
            performed_at=now - timedelta(days=45),
            surgeon_or_lead="Dr. Vikram Deshmukh",
            outcome_notes="Uneventful biliary and vascular anastomosis; extubated POD-1; graft Doppler patent.",
            status="completed",
        )
    )

    # 8. Transplant Evaluations
    db.add_all([
        TransplantEvaluation(
            patient_id=patients[0].id,
            evaluation_code="TX-EVAL-2026-011",
            phase="mdt_review",
            donor_pathway="living_related",
            meld_na_at_eval=24,
            mdt_review_status="scheduled_for_mdt",
            coordinator_name="Ananya Sharma",
            investigations_checklist=[
                {"item": "Triphasic CT Liver & Volumetry", "status": "completed"},
                {"item": "Dobutamine Stress Echo", "status": "completed"},
                {"item": "Pulmonary Function & ABG", "status": "completed"},
                {"item": "Dental & ENT Sepsis Clearance", "status": "pending"},
                {"item": "Donor Crossmatch & HLA", "status": "in_progress"},
            ],
            specialist_clearances=[
                {"specialty": "Cardiology", "status": "cleared"},
                {"specialty": "Pulmonology", "status": "cleared"},
                {"specialty": "Psychiatry / Abstinence Verification", "status": "pending"},
            ],
            missing_documents=["6-Month Abstinence & Psychosocial Clearance Certificate", "Dental Clearance Form"],
            coordinator_tasks=[
                {"task": "Collect signed psychiatry clearance", "owner": "Ananya Sharma", "due": "2026-12-12", "done": False},
                {"task": "Schedule MDT Thursday Liver Board", "owner": "Ananya Sharma", "due": "2026-12-11", "done": True},
            ],
            notes="Note: Eligibility and organ allocation decisions remain strictly with the Liver Transplant MDT Board.",
            next_review_at=now + timedelta(days=2),
        ),
        TransplantEvaluation(
            patient_id=patients[6].id,
            evaluation_code="TX-EVAL-2026-019",
            phase="workup",
            donor_pathway="cadaveric_and_living",
            meld_na_at_eval=31,
            mdt_review_status="urgent_expedited_workup",
            coordinator_name="Ananya Sharma",
            investigations_checklist=[
                {"item": "ICU Blood & Ascitic Cultures", "status": "completed"},
                {"item": "Echocardiogram", "status": "completed"},
                {"item": "CT Chest / Brain", "status": "pending"},
            ],
            specialist_clearances=[
                {"specialty": "Critical Care", "status": "active_management"},
                {"specialty": "Nephrology", "status": "active_management"},
            ],
            missing_documents=["Family Donor Screening Consent", "CT Chest Infection Screen"],
            coordinator_tasks=[
                {"task": "Coordinate expedited nephrology & critical care review", "owner": "Ananya Sharma", "due": "2026-12-09", "done": False},
            ],
            notes="ACLF Grade 2 in Liver ICU; daily MELD-Na and infection surveillance.",
            next_review_at=now + timedelta(hours=18),
        ),
        TransplantEvaluation(
            patient_id=patients[3].id,
            evaluation_code="TX-EVAL-2025-094",
            phase="post_transplant",
            donor_pathway="living_related",
            meld_na_at_eval=22,
            mdt_review_status="completed",
            coordinator_name="Ananya Sharma",
            investigations_checklist=[
                {"item": "POD-45 Tacrolimus Trough Level", "status": "completed"},
                {"item": "Graft Doppler Ultrasound", "status": "completed"},
            ],
            specialist_clearances=[{"specialty": "Transplant Surgery", "status": "stable_post_op"}],
            missing_documents=[],
            coordinator_tasks=[
                {"task": "Verify Day +60 outpatient protocol labs", "owner": "Ananya Sharma", "due": "2026-12-24", "done": False},
            ],
            notes="Post-LDLT Day +45 stable graft trajectory.",
            next_review_at=now + timedelta(days=14),
        ),
    ])

    # 9. OPD Appointments (including Today's appointments)
    db.add_all([
        Appointment(
            patient_id=patients[2].id,
            appointment_code="OPD-2026-301",
            department=Department.HEPATOLOGY.value,
            doctor_name="Dr. Kavita Rao",
            scheduled_at=today_start,
            duration_minutes=20,
            visit_type="follow_up",
            slot_room="HEP-OPD-1",
            status="scheduled",
            notes="Review HBV DNA viral load & ALT normalisation.",
        ),
        Appointment(
            patient_id=patients[3].id,
            appointment_code="OPD-2026-302",
            department=Department.POST_TRANSPLANT.value,
            doctor_name="Dr. Vikram Deshmukh",
            scheduled_at=today_start + timedelta(minutes=30),
            duration_minutes=30,
            visit_type="post_transplant_clinic",
            slot_room="PTX-OPD-2",
            status="checked_in",
            notes="Day +45 immunosuppression & wound review.",
        ),
        Appointment(
            patient_id=patients[1].id,
            appointment_code="OPD-2026-303",
            department=Department.LIVER_SURGERY.value,
            doctor_name="Dr. Vikram Deshmukh",
            scheduled_at=today_start + timedelta(hours=2),
            duration_minutes=30,
            visit_type="surgical_consult",
            slot_room="SUR-OPD-1",
            status="scheduled",
            notes="Discuss locoregional vs resection options post-MRI.",
        ),
        Appointment(
            patient_id=patients[0].id,
            appointment_code="OPD-2026-304",
            department=Department.LIVER_TRANSPLANT.value,
            doctor_name="Dr. Kavita Rao",
            scheduled_at=today_start + timedelta(hours=4),
            duration_minutes=30,
            visit_type="transplant_clinic",
            slot_room="TX-OPD-1",
            status="scheduled",
            notes="Pre-MDT review with family.",
        ),
    ])

    # 10. Follow-up Tasks (overdue + warning symptom escalation + English/Hindi)
    db.add_all([
        FollowUpTask(
            patient_id=patients[4].id,
            title="Post-EVL Variceal Banding 14-Day Symptom & Hb Check",
            due_at=now - timedelta(days=2),
            status="overdue",
            priority="high",
            preferred_language="en",
            instructions_en="Maintain soft bland diet, continue prescribed beta-blocker if pulse >55 bpm, and report immediately if dark stools or dizziness occur.",
            instructions_hi="मुलायम सादा आहार लें, निर्धारित दवाएं जारी रखें, और यदि काला मल या चक्कर आए तो तुरंत अस्पताल से संपर्क करें।",
            pending_investigations=["Repeat CBC & Ferritin"],
            warning_symptoms_reported=["Mild fatigue reported on phone triage"],
            escalated_to="Dr. Kavita Rao",
            approved_by_clinician=True,
        ),
        FollowUpTask(
            patient_id=patients[3].id,
            title="Post-LDLT Day +45 Tacrolimus & Infection Precaution Check",
            due_at=now + timedelta(days=1),
            status="pending",
            priority="high",
            preferred_language="hi",
            instructions_en="Take morning immunosuppressants ONLY after blood trough draw; avoid raw salads/unboiled water; call immediately for fever >100.4°F or jaundice.",
            instructions_hi="सुबह की दवाइयां खून की जांच (टैक्रोलिमस लेवल) के बाद ही लें; उबला पानी और पका हुआ भोजन लें; 100.4°F से अधिक बुखार या पीलिया होने पर तुरंत संपर्क करें।",
            pending_investigations=["Tacrolimus C0 trough", "CMV PCR"],
            warning_symptoms_reported=[],
            approved_by_clinician=True,
        ),
        FollowUpTask(
            patient_id=patients[0].id,
            title="Ascites Weight & Sodium Intake Monitoring",
            due_at=now - timedelta(days=1),
            status="escalated",
            priority="urgent",
            preferred_language="hi",
            instructions_en="Measure morning weight daily, restrict dietary sodium (<2 g/day), monitor urine output and abdominal girth.",
            instructions_hi="प्रतिदिन सुबह वजन मापें, नमक कम लें (<2 ग्राम/दिन), और पेशाब की मात्रा व पेट की सूजन पर ध्यान दें।",
            pending_investigations=["Serum Electrolytes & Creatinine"],
            warning_symptoms_reported=["2 kg weight gain over 48 hours", "Increasing pedal edema"],
            escalated_to="Dr. Kavita Rao",
            approved_by_clinician=False,
        ),
    ])

    # 11. Sample Approved Clinical SOP Documents
    sop_docs = [
        (
            "Hospital SOP: Pre-Liver Transplant MDT Workup Protocol (v2.4)",
            "sop_liver_transplant_mdt_v2_4.md",
            "sop",
            Department.LIVER_TRANSPLANT.value,
            "Standard institutional checklist for recipient evaluation, cardiopulmonary clearance, infectious screening, psychosocial documentation, and MDT presentation. AI systems must never independently assign transplant eligibility or organ allocation.",
        ),
        (
            "Clinical Protocol: Acute Variceal Bleeding & Post-EVL Care (v3.1)",
            "protocol_variceal_evl_v3_1.md",
            "guideline",
            Department.ENDOSCOPY.value,
            "Endoscopy preparation, NPO confirmation, coagulation thresholds, band ligation follow-up schedule, and red-flag symptom escalation (hematemesis, melena, syncope).",
        ),
        (
            "Hepatopathology Guide: Liver Biopsy Processing & Metavir Scoring (v1.8)",
            "guide_biopsy_metavir_v1_8.md",
            "guideline",
            Department.PATHOLOGY.value,
            "Minimum portal tract adequacy criteria (>=11 portal tracts or >=20 mm core length), Metavir fibrosis (F0-F4) and activity (A0-A3) grading, and serial fibrosis comparison rules.",
        ),
        (
            "Patient Education (EN/HI): Post-Liver Transplant Discharge Guide",
            "education_post_transplant_en_hi.md",
            "education",
            Department.POST_TRANSPLANT.value,
            "Bilingual discharge guidance covering tacrolimus timing, hand hygiene, food safety, clinic schedule, and urgent escalation signs.",
        ),
    ]
    for title, fname, cat, dept, summary in sop_docs:
        digest = hashlib.sha256(f"{fname}:{summary}".encode("utf-8")).hexdigest()
        doc = Document(
            title=title,
            filename=fname,
            content_type="text/markdown",
            file_size_bytes=len(summary.encode("utf-8")),
            sha256_hash=digest,
            storage_path=f"./storage/sop/{fname}",
            category=cat,
            department=dept,
            version=1,
            access_roles=[r.value for r in RoleName],
            is_deidentified=True,
            ocr_applied=False,
            ingestion_status="indexed",
            page_count=1,
            summary_text=summary,
        )
        db.add(doc)
        db.flush()
        db.add(
            DocumentChunk(
                document_id=doc.id,
                chunk_index=0,
                page_number=1,
                section_title=title,
                content=summary,
                token_estimate=len(summary.split()),
            )
        )

    # 12. Sample Agent Conversation, Execution, Tool Invocation & Pending Approval
    doctor_user = user_map[RoleName.DOCTOR.value]
    conv = AgentConversation(
        user_id=doctor_user.id,
        patient_id=patients[0].id,
        title="Pre-MDT Clinical & Transplant Readiness Summary — LC-SYN-1001",
        department=Department.LIVER_TRANSPLANT.value,
    )
    db.add(conv)
    db.flush()

    exec_row = AgentExecution(
        conversation_id=conv.id,
        user_id=doctor_user.id,
        patient_id=patients[0].id,
        request_text="Summarise longitudinal LFT/renal trend and missing transplant MDT documents for LC-SYN-1001.",
        detected_intent="multi_agent_clinical_and_transplant",
        routed_agents=[AgentType.CLINICAL_ASSISTANT.value, AgentType.LIVER_TRANSPLANT.value],
        status="completed",
        latency_ms=412.5,
        token_usage=640,
        llm_provider="mock",
        output_summary="Bilirubin rose from 3.4 to 4.9 mg/dL, INR 1.62 to 1.89, Na fell to 129 mmol/L; 2 MDT documents remain pending.",
        structured_output={
            "source_derived_facts": [
                "Total Bilirubin trend: 3.4 -> 4.2 -> 4.9 mg/dL",
                "INR trend: 1.62 -> 1.78 -> 1.89",
                "Serum Sodium trend: 133 -> 131 -> 129 mmol/L",
            ],
            "missing_information": [
                "6-Month Abstinence & Psychosocial Clearance Certificate",
                "Dental Clearance Form",
            ],
            "clinician_review_required": True,
        },
        trace_steps=[
            {"step": "intent_classification", "agent": "orchestrator", "status": "completed"},
            {"step": "fetch_patient_labs", "agent": "clinical_assistant", "status": "completed"},
            {"step": "fetch_transplant_checklist", "agent": "liver_transplant", "status": "completed"},
            {"step": "consolidate_response", "agent": "orchestrator", "status": "completed"},
        ],
    )
    db.add(exec_row)
    db.flush()

    db.add_all([
        ToolInvocation(
            execution_id=exec_row.id,
            agent_name=AgentType.CLINICAL_ASSISTANT.value,
            tool_name="get_longitudinal_labs",
            rbac_authorized=True,
            input_summary={"patient_id": str(patients[0].id)},
            output_summary={"records": 33, "parameters": 11},
            status="success",
            duration_ms=28.4,
        ),
        ToolInvocation(
            execution_id=exec_row.id,
            agent_name=AgentType.LIVER_TRANSPLANT.value,
            tool_name="get_transplant_evaluation_status",
            rbac_authorized=True,
            input_summary={"patient_id": str(patients[0].id)},
            output_summary={"missing_documents_count": 2},
            status="success",
            duration_ms=19.1,
        ),
    ])

    db.add(
        AgentMessage(
            conversation_id=conv.id,
            role="user",
            content="Summarise longitudinal LFT/renal trend and missing transplant MDT documents for LC-SYN-1001.",
        )
    )
    db.add(
        AgentMessage(
            conversation_id=conv.id,
            role="assistant",
            content="Longitudinal clinical summary prepared for clinician review. Bilirubin increased from 3.4 to 4.9 mg/dL and INR from 1.62 to 1.89 while Sodium declined to 129 mmol/L. Two transplant MDT clearance documents remain pending.",
            structured_payload=exec_row.structured_output,
            citations=[{"source": "SYNTHETIC_LIS", "detail": "Serial LFT & Coagulation Panels"}, {"source": "TX-EVAL-2026-011", "detail": "MDT Checklist"}],
        )
    )

    # 13. Pending Approval Requests
    db.add_all([
        ApprovalRequest(
            execution_id=exec_row.id,
            patient_id=patients[0].id,
            requested_by_id=doctor_user.id,
            agent_name=AgentType.PATIENT_FOLLOWUP.value,
            category=ApprovalCategory.PATIENT_COMMUNICATION.value,
            title="Approve Bilingual (EN/HI) Ascites Warning & Weight Monitoring Instructions",
            original_request="Generate clinician-approved ascites follow-up guidance for LC-SYN-1001 after 2 kg weight gain report.",
            generated_output={
                "instructions_en": "Please report to Hepatology OPD today for ascites & electrolyte check following your 2 kg weight gain. Continue fluid/sodium restriction as prescribed.",
                "instructions_hi": "पिछले 48 घंटों में 2 किलो वजन बढ़ने के कारण कृपया आज ही हेपेटोलॉजी ओपीडी में जांच के लिए आएं। निर्धारित नमक व पानी की सीमा का पालन करें।",
                "escalation_note": "Clinician review mandatory before dispatching to patient.",
            },
            target_action="publish_followup_instructions",
            status=ApprovalStatus.PENDING.value,
        ),
        ApprovalRequest(
            patient_id=patients[3].id,
            requested_by_id=user_map[RoleName.SURGEON.value].id,
            agent_name=AgentType.CLINICAL_ASSISTANT.value,
            category=ApprovalCategory.DISCHARGE_INSTRUCTION.value,
            title="Approve Post-LDLT Day +45 Outpatient Summary Note",
            original_request="Draft structured Day +45 post-transplant follow-up summary for LC-SYN-1004.",
            generated_output={
                "summary": "Post-LDLT Day +45 stable graft function (Bilirubin 0.9 mg/dL, ALT 31 U/L, Creatinine 1.02 mg/dL). Continue scheduled Day +60 protocol labs.",
                "requires_clinician_signoff": True,
            },
            target_action="save_clinical_summary",
            status=ApprovalStatus.PENDING.value,
        ),
    ])

    # 14. Notifications
    db.add_all([
        Notification(
            target_role=RoleName.DOCTOR.value,
            title="Overdue Follow-up Escalation (LC-SYN-1001)",
            message="Patient reported 2 kg weight gain over 48 hours and increasing pedal edema. Review required.",
            severity="critical",
            category="escalation",
            link_path="/follow-up",
        ),
        Notification(
            target_role=RoleName.DOCTOR.value,
            title="2 Pending AI Clinical Approvals",
            message="Bilingual follow-up instructions and Post-LDLT summary await clinician sign-off.",
            severity="warning",
            category="approval",
            link_path="/approvals",
        ),
        Notification(
            target_role=RoleName.PATHOLOGY_STAFF.value,
            title="2 Liver Biopsy Reports Pending Processing",
            message="BX-2026-0602 and BX-2026-0609 await histopathology extraction and pathologist verification.",
            severity="info",
            category="biopsy",
            link_path="/biopsy",
        ),
    ])

    db.flush()

    # 15. Initial Tamper-Evident Audit Event
    record_audit_event(
        db,
        action="SYSTEM_SYNTHETIC_SEED_INITIALIZED",
        resource_type="database",
        resource_id="livercare_synthetic_demo",
        actor_email="system@livercare.demo",
        actor_role="system",
        status="success",
        ip_address="127.0.0.1",
        details={
            "patients_seeded": len(patients),
            "roles_seeded": len(role_map),
            "synthetic_demo_only": True,
        },
        commit=True,
    )

    return {"patients": len(patients), "users": len(user_map)}
