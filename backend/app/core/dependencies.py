import uuid
from dataclasses import dataclass

from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.core.database import get_db
from app.core.rbac import get_permissions_for_role
from app.core.security import decode_access_token
from app.domain.enums import PermissionCode, RoleName
from app.domain.exceptions import ForbiddenError, UnauthorizedError
from app.models.auth import User, UserSession

bearer_scheme = HTTPBearer(auto_error=False)


@dataclass
class AuthenticatedUser:
    id: uuid.UUID
    email: str
    full_name: str
    role_name: str
    role_display_name: str
    department: str
    designation: str
    permissions: set[str]
    token_jti: str


def get_client_ip(request: Request) -> str:
    forwarded = request.headers.get("X-Forwarded-For")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> AuthenticatedUser:
    if not credentials or credentials.scheme.lower() != "bearer":
        raise UnauthorizedError("Missing bearer authentication token.")
    try:
        payload = decode_access_token(credentials.credentials)
    except ValueError as exc:
        raise UnauthorizedError(str(exc)) from exc

    user_id_str = payload.get("sub")
    jti = payload.get("jti", "")
    if not user_id_str:
        raise UnauthorizedError("Invalid token subject.")

    try:
        user_uuid = uuid.UUID(user_id_str)
    except ValueError as exc:
        raise UnauthorizedError("Invalid user identifier in token.") from exc

    # Verify session not revoked
    session_row = db.scalar(select(UserSession).where(UserSession.token_jti == jti))
    if session_row and session_row.is_revoked:
        raise UnauthorizedError("Session has been revoked. Please sign in again.")

    user = db.scalar(
        select(User).options(joinedload(User.role)).where(User.id == user_uuid)
    )
    if not user or not user.is_active or not user.role:
        raise UnauthorizedError("User account is inactive or unavailable.")

    permissions = get_permissions_for_role(user.role.name)
    return AuthenticatedUser(
        id=user.id,
        email=user.email,
        full_name=user.full_name,
        role_name=user.role.name,
        role_display_name=user.role.display_name,
        department=user.department,
        designation=user.designation,
        permissions=permissions,
        token_jti=jti,
    )


def require_permissions(*required: PermissionCode | str):
    """FastAPI dependency enforcing backend least-privilege RBAC."""
    needed = {p.value if isinstance(p, PermissionCode) else p for p in required}

    def _checker(current_user: AuthenticatedUser = Depends(get_current_user)) -> AuthenticatedUser:
        if not needed.issubset(current_user.permissions):
            raise ForbiddenError(
                f"Role '{current_user.role_name}' lacks required permissions: {', '.join(sorted(needed))}."
            )
        return current_user

    return _checker


def require_patient_read(current_user: AuthenticatedUser = Depends(get_current_user)) -> AuthenticatedUser:
    """Allow either identifiable patient access or researcher de-identified access."""
    if (
        PermissionCode.PATIENTS_READ.value in current_user.permissions
        or PermissionCode.PATIENTS_READ_DEIDENTIFIED.value in current_user.permissions
    ):
        return current_user
    raise ForbiddenError("Patient dataset access denied for your role.")


def is_deidentified_only(user: AuthenticatedUser) -> bool:
    return (
        user.role_name == RoleName.RESEARCHER.value
        or PermissionCode.PATIENTS_READ.value not in user.permissions
    )
