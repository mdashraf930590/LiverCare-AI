from abc import ABC, abstractmethod
from datetime import datetime, timezone
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import (
    Appointment,
    BiopsyReport,
    Document,
    Encounter,
    EndoscopyReport,
    ImagingReport,
    LaboratoryResult,
    Patient,
)

LOINC_CODES = {
    "BILIRUBIN": ("1975-2", "Bilirubin.total [Mass/volume] in Serum or Plasma"),
    "ALT": ("1742-6", "Alanine aminotransferase [Enzymatic activity/volume] in Serum or Plasma"),
    "AST": ("1920-8", "Aspartate aminotransferase [Enzymatic activity/volume] in Serum or Plasma"),
    "ALP": ("6768-6", "Alkaline phosphatase [Enzymatic activity/volume] in Serum or Plasma"),
    "GGT": ("2324-2", "Gamma glutamyl transferase [Enzymatic activity/volume] in Serum or Plasma"),
    "ALBUMIN": ("1751-7", "Albumin [Mass/volume] in Serum or Plasma"),
    "INR": ("6301-6", "INR in Platelet poor plasma by Coagulation assay"),
    "CREATININE": ("2160-0", "Creatinine [Mass/volume] in Serum or Plasma"),
    "HAEMOGLOBIN": ("718-7", "Hemoglobin [Mass/volume] in Blood"),
    "PLATELETS": ("777-3", "Platelets [#/volume] in Blood by Automated count"),
    "SODIUM": ("2951-2", "Sodium [Moles/volume] in Serum or Plasma"),
}


class HospitalSystemAdapter(ABC):
    system_name: str
    standard: str
    mode: str = "synthetic_local_adapter"

    @abstractmethod
    def health_check(self, db: Session) -> dict[str, Any]:
        """Return adapter readiness & record count without claiming external live hospital connection."""


class EHRAdapter(HospitalSystemAdapter):
    system_name = "EHR Clinical Repository Adapter"
    standard = "HL7 FHIR R4 (Patient, Encounter)"

    def health_check(self, db: Session) -> dict[str, Any]:
        pts = len(db.scalars(select(Patient.id)).all())
        encs = len(db.scalars(select(Encounter.id)).all())
        return {"system": self.system_name, "standard": self.standard, "mode": self.mode, "ready": True, "records": {"patients": pts, "encounters": encs}}


class HISAdapter(HospitalSystemAdapter):
    system_name = "Hospital Information System (HIS) Adapter"
    standard = "REST / HL7 ADT Readiness"

    def health_check(self, db: Session) -> dict[str, Any]:
        return {"system": self.system_name, "standard": self.standard, "mode": self.mode, "ready": True}


class LISAdapter(HospitalSystemAdapter):
    system_name = "Laboratory Information System (LIS) Adapter"
    standard = "HL7 v2 ORU^R01 / FHIR Observation (LOINC)"

    def health_check(self, db: Session) -> dict[str, Any]:
        labs = len(db.scalars(select(LaboratoryResult.id)).all())
        return {"system": self.system_name, "standard": self.standard, "mode": self.mode, "ready": True, "records": {"observations": labs}}


class RISAdapter(HospitalSystemAdapter):
    system_name = "Radiology Information System (RIS) Adapter"
    standard = "DICOM SR / FHIR DiagnosticReport"

    def health_check(self, db: Session) -> dict[str, Any]:
        imgs = len(db.scalars(select(ImagingReport.id)).all())
        return {"system": self.system_name, "standard": self.standard, "mode": self.mode, "ready": True, "records": {"reports": imgs}}


class PathologyAdapter(HospitalSystemAdapter):
    system_name = "Hepatopathology & WSI Adapter"
    standard = "DICOM WSI Metadata / FHIR DiagnosticReport"

    def health_check(self, db: Session) -> dict[str, Any]:
        bx = len(db.scalars(select(BiopsyReport.id)).all())
        return {"system": self.system_name, "standard": self.standard, "mode": self.mode, "ready": True, "records": {"biopsies": bx}}


class EndoscopyAdapter(HospitalSystemAdapter):
    system_name = "Endoscopy Suite & Media Adapter"
    standard = "DICOM Video Readiness / FHIR Procedure"

    def health_check(self, db: Session) -> dict[str, Any]:
        en = len(db.scalars(select(EndoscopyReport.id)).all())
        return {"system": self.system_name, "standard": self.standard, "mode": self.mode, "ready": True, "records": {"procedures": en}}


class AppointmentAdapter(HospitalSystemAdapter):
    system_name = "OPD Appointment Management Adapter"
    standard = "HL7 SIU / FHIR Appointment"

    def health_check(self, db: Session) -> dict[str, Any]:
        appts = len(db.scalars(select(Appointment.id)).all())
        return {"system": self.system_name, "standard": self.standard, "mode": self.mode, "ready": True, "records": {"appointments": appts}}


class DocumentStorageAdapter(HospitalSystemAdapter):
    system_name = "Encrypted Document Storage Adapter"
    standard = "SHA-256 Content-Addressed / FHIR DocumentReference"

    def health_check(self, db: Session) -> dict[str, Any]:
        docs = len(db.scalars(select(Document.id)).all())
        return {"system": self.system_name, "standard": self.standard, "mode": self.mode, "ready": True, "records": {"documents": docs}}


ALL_ADAPTERS: list[HospitalSystemAdapter] = [
    EHRAdapter(),
    HISAdapter(),
    LISAdapter(),
    RISAdapter(),
    PathologyAdapter(),
    EndoscopyAdapter(),
    AppointmentAdapter(),
    DocumentStorageAdapter(),
]


def build_fhir_r4_patient_bundle(
    patient: Patient,
    labs: list[LaboratoryResult],
    imaging: list[ImagingReport],
    *,
    deidentified: bool,
) -> dict[str, Any]:
    """Generate a standards-compliant HL7 FHIR R4 Bundle for interoperability readiness."""
    patient_resource = {
        "resourceType": "Patient",
        "id": str(patient.id),
        "identifier": [
            {
                "system": "urn:livercare:mrn",
                "value": patient.deidentified_code if deidentified else patient.mrn,
            }
        ],
        "name": [
            {
                "text": f"Subject {patient.deidentified_code}" if deidentified else patient.full_name
            }
        ],
        "gender": patient.gender.lower(),
        "birthDate": f"{patient.date_of_birth.year}-01-01" if deidentified else patient.date_of_birth.isoformat(),
    }

    entries = [{"resource": patient_resource}]
    for lab in labs:
        loinc_code, loinc_display = LOINC_CODES.get(lab.parameter_code, ("0000-0", lab.parameter_name))
        entries.append(
            {
                "resource": {
                    "resourceType": "Observation",
                    "id": str(lab.id),
                    "status": "final",
                    "code": {
                        "coding": [{"system": "http://loinc.org", "code": loinc_code, "display": loinc_display}],
                        "text": lab.parameter_name,
                    },
                    "subject": {"reference": f"Patient/{patient.id}"},
                    "effectiveDateTime": lab.collected_at.isoformat(),
                    "valueQuantity": {"value": lab.value_numeric, "unit": lab.unit},
                }
            }
        )
    for img in imaging:
        entries.append(
            {
                "resource": {
                    "resourceType": "DiagnosticReport",
                    "id": str(img.id),
                    "status": img.status,
                    "code": {"text": f"{img.modality} - {img.study_title}"},
                    "subject": {"reference": f"Patient/{patient.id}"},
                    "effectiveDateTime": img.study_date.isoformat(),
                    "conclusion": img.impression,
                }
            }
        )

    return {
        "resourceType": "Bundle",
        "type": "collection",
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "meta": {"tag": [{"code": "SYNTHETIC_DEMO", "display": "Synthetic De-identified Data"}]},
        "total": len(entries),
        "entry": entries,
    }


def build_hl7_oru_r01(patient: Patient, labs: list[LaboratoryResult], *, deidentified: bool) -> str:
    """Generate an HL7 v2.5.1 ORU^R01 message for laboratory results."""
    ts = datetime.now(timezone.utc).strftime("%Y%m%d%H%M%S")
    pid_id = patient.deidentified_code if deidentified else patient.mrn
    pid_name = f"SUBJECT^{patient.deidentified_code}" if deidentified else patient.full_name.replace(" ", "^")
    dob = f"{patient.date_of_birth.year}0101" if deidentified else patient.date_of_birth.strftime("%Y%m%d")
    segments = [
        f"MSH|^~\\&|LIVERCARE_LIS|LIVERCARE_HOSP|EXTERNAL_EHR|HOSP|{ts}||ORU^R01|{patient.id.hex[:10]}|P|2.5.1",
        f"PID|1||{pid_id}^^^LIVERCARE^MR||{pid_name}||{dob}|{patient.gender[0].upper()}",
        f"OBR|1||{patient.mrn}-LFT|LFT^Comprehensive Liver Panel^LN|||{ts}",
    ]
    for idx, lab in enumerate(labs[:15], start=1):
        loinc_code, _ = LOINC_CODES.get(lab.parameter_code, (lab.parameter_code, lab.parameter_name))
        segments.append(
            f"OBX|{idx}|NM|{loinc_code}^{lab.parameter_code}^LN||{lab.value_numeric}|{lab.unit}|{lab.reference_low or ''}-{lab.reference_high or ''}|{lab.abnormal_flag.upper()}|||F"
        )
    return "\r".join(segments)
