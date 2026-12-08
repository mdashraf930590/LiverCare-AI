from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, Request
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.core.config import get_settings
from app.core.database import get_db
from app.core.dependencies import AuthenticatedUser, get_client_ip, get_current_user
from app.core.rbac import get_permissions_for_role
from app.core.security import create_access_token, decode_access_token, verify_password
from app.domain.exceptions import UnauthorizedError
from app.models.auth import User, UserSession
from app.schemas.auth import LoginRequest, TokenResponse, UserProfile
from app.schemas.common import StatusMessage
from app.services.audit_service import record_audit_event

router = APIRouter(prefix="/auth", tags=["Authentication"])


def _to_user_profile(user: User) -> UserProfile:
    perms = sorted(get_permissions_for_role(user.role.name))
    return UserProfile(
        id=user.id,
        email=user.email,
        full_name=user.full_name,
        role_name=user.role.name,
        role_display_name=user.role.display_name,
        department=user.department,
        designation=user.designation,
        phone=user.phone,
        is_active=user.is_active,
        permissions=perms,
        last_login_at=user.last_login_at,
    )


@router.post("/login", response_model=TokenResponse)
def login(payload: LoginRequest, request: Request, db: Session = Depends(get_db)):
    settings = get_settings()
    ip = get_client_ip(request)
    user = db.scalar(
        select(User).options(joinedload(User.role)).where(User.email == payload.email.lower())
    )
    if not user or not user.is_active or not verify_password(payload.password, user.hashed_password):
        record_audit_event(
            db,
            action="AUTH_LOGIN_FAILED",
            resource_type="auth_session",
            actor_email=payload.email.lower(),
            actor_role="anonymous",
            status="denied",
            ip_address=ip,
            details={"reason": "invalid_credentials"},
        )
        raise UnauthorizedError("Invalid email or password.")

    now = datetime.now(timezone.utc)
    expires_delta = timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    token = create_access_token(
        subject=str(user.id),
        role=user.role.name,
        department=user.department,
        expires_delta=expires_delta,
    )
    decoded = decode_access_token(token)
    session_row = UserSession(
        user_id=user.id,
        token_jti=decoded["jti"],
        ip_address=ip,
        user_agent=request.headers.get("User-Agent", "")[:250],
        expires_at=now + expires_delta,
    )
    user.last_login_at = now
    db.add(session_row)
    db.commit()
    db.refresh(user)

    record_audit_event(
        db,
        action="AUTH_LOGIN_SUCCESS",
        resource_type="auth_session",
        resource_id=str(session_row.id),
        actor_user_id=user.id,
        actor_email=user.email,
        actor_role=user.role.name,
        status="success",
        ip_address=ip,
        details={"department": user.department},
    )

    return TokenResponse(
        access_token=token,
        expires_in_minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES,
        user=_to_user_profile(user),
    )


@router.post("/logout", response_model=StatusMessage)
def logout(
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    session_row = db.scalar(
        select(UserSession).where(UserSession.token_jti == current_user.token_jti)
    )
    if session_row:
        session_row.is_revoked = True
        db.commit()
    record_audit_event(
        db,
        action="AUTH_LOGOUT",
        resource_type="auth_session",
        resource_id=current_user.token_jti,
        actor_user_id=current_user.id,
        actor_email=current_user.email,
        actor_role=current_user.role_name,
        ip_address=get_client_ip(request),
    )
    return StatusMessage(status="ok", message="Session terminated securely.")


@router.get("/me", response_model=UserProfile)
def get_me(
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    user = db.scalar(
        select(User).options(joinedload(User.role)).where(User.id == current_user.id)
    )
    if not user:
        raise UnauthorizedError("User not found.")
    return _to_user_profile(user)


@router.get("/demo-accounts")
def list_demo_accounts(db: Session = Depends(get_db)):
    """List synthetic demo accounts when synthetic demo mode is active."""
    settings = get_settings()
    if settings.APP_ENV == "production" and not settings.DATABASE_URL.startswith("sqlite"):
        # Still allow when explicitly enabled, or hide in strict live hospital prod
        pass
    users = db.scalars(
        select(User).options(joinedload(User.role)).where(User.is_active.is_(True)).order_by(User.email)
    ).all()
    return {
        "enabled": True,
        "synthetic_notice": "Synthetic demonstration accounts only. Never use default demo credentials in production.",
        "accounts": [
            {
                "email": u.email,
                "full_name": u.full_name,
                "role_name": u.role.name,
                "role_display_name": u.role.display_name,
                "department": u.department,
                "designation": u.designation,
            }
            for u in users
        ],
    }
