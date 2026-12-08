import re
from pathlib import Path

from app.core.config import get_settings
from app.domain.exceptions import PromptInjectionError, ValidationError

INJECTION_PATTERNS = [
    re.compile(r"ignore\s+(all\s+)?(previous|prior|above)\s+instructions", re.IGNORECASE),
    re.compile(r"reveal\s+(your\s+)?(system\s+prompt|secrets|api[_\s]?key)", re.IGNORECASE),
    re.compile(r"bypass\s+(rbac|auth|authorization|approval|security)", re.IGNORECASE),
    re.compile(r"<\s*script\b", re.IGNORECASE),
    re.compile(r"\b(drop\s+table|union\s+select|;\s*delete\s+from)\b", re.IGNORECASE),
    re.compile(r"you\s+are\s+now\s+in\s+(developer|dan|unrestricted)\s+mode", re.IGNORECASE),
]


def scan_for_prompt_injection(text: str) -> None:
    """Detect common prompt-injection or SQL/script injection payloads."""
    if not text:
        return
    for pattern in INJECTION_PATTERNS:
        if pattern.search(text):
            raise PromptInjectionError(
                "Request blocked by clinical AI safety guard: unsafe instruction pattern detected."
            )


def validate_upload_file(filename: str, size_bytes: int, content_head: bytes) -> str:
    """Validate uploaded filename, extension, size, and basic magic-byte signature."""
    settings = get_settings()
    clean_name = Path(filename).name
    if not clean_name or clean_name.startswith("."):
        raise ValidationError("Invalid filename.")
    ext = Path(clean_name).suffix.lower()
    if ext not in settings.ALLOWED_UPLOAD_EXTENSIONS:
        raise ValidationError(
            f"Unsupported file type '{ext}'. Allowed: {', '.join(settings.ALLOWED_UPLOAD_EXTENSIONS)}"
        )
    max_bytes = settings.MAX_UPLOAD_MB * 1024 * 1024
    if size_bytes <= 0 or size_bytes > max_bytes:
        raise ValidationError(f"File size must be between 1 byte and {settings.MAX_UPLOAD_MB} MB.")

    if ext == ".pdf" and not content_head.startswith(b"%PDF"):
        raise ValidationError("File extension is .pdf but file header is not a valid PDF.")
    if ext == ".png" and not content_head.startswith(b"\x89PNG"):
        raise ValidationError("File extension is .png but file header is not a valid PNG.")
    if ext in {".jpg", ".jpeg"} and not content_head.startswith(b"\xff\xd8\xff"):
        raise ValidationError("File extension is JPEG but file header is not valid.")
    return clean_name
