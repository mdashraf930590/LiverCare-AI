import uuid

from fastapi import APIRouter, Depends, Request
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.core.database import get_db
from app.core.dependencies import AuthenticatedUser, get_client_ip, get_current_user, require_permissions
from app.core.rbac import get_permissions_for_role
from app.core.security import hash_password
from app.domain.enums import PermissionCode
from app.domain.exceptions import ConflictError, NotFoundError, ValidationError
from app.models.auth import Role, User
from app.schemas.auth import RoleSummary, UserCreateRequest, UserProfile, UserUpdateRequest
from app.services.audit_service import record_audit_event

router = APIRouter(tags=["Users & RBAC"])


def _serialize_user(user: User) -> UserProfile:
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
        permissions=sorted(get_permissions_for_role(user.role.name)),
        last_login_at=user.last_login_at,
    )


@router.get("/roles", response_model=list[RoleSummary])
def list_roles(
    _current_user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    roles = db.scalars(select(Role).order_by(Role.display_name)).all()
    return [
        RoleSummary(
            id=r.id,
            name=r.name,
            display_name=r.display_name,
            description=r.description,
            is_clinical=r.is_clinical,
            permissions=sorted(get_permissions_for_role(r.name)),
        )
        for r in roles
    ]


@router.get("/users", response_model=list[UserProfile])
def list_users(
    _current_user: AuthenticatedUser = Depends(require_permissions(PermissionCode.USERS_MANAGE)),
    db: Session = Depends(get_db),
):
    users = db.scalars(
        select(User).options(joinedload(User.role)).order_by(User.full_name)
    ).all()
    return [_serialize_user(u) for u in users]


@router.post("/users", response_model=UserProfile, status_code=201)
def create_user(
    payload: UserCreateRequest,
    request: Request,
    current_user: AuthenticatedUser = Depends(require_permissions(PermissionCode.USERS_MANAGE)),
    db: Session = Depends(get_db),
):
    existing = db.scalar(select(User).where(User.email == payload.email.lower()))
    if existing:
        raise ConflictError("A user with this email already exists.")
    role = db.scalar(select(Role).where(Role.name == payload.role_name))
    if not role:
        raise ValidationError(f"Unknown role '{payload.role_name}'.")
    user = User(
        email=payload.email.lower(),
        full_name=payload.full_name,
        hashed_password=hash_password(payload.password),
        role_id=role.id,
        department=payload.department,
        designation=payload.designation,
        phone=payload.phone,
        is_active=True,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    user = db.scalar(select(User).options(joinedload(User.role)).where(User.id == user.id))
    record_audit_event(
        db,
        action="USER_CREATED",
        resource_type="user",
        resource_id=str(user.id),
        actor_user_id=current_user.id,
        actor_email=current_user.email,
        actor_role=current_user.role_name,
        ip_address=get_client_ip(request),
        details={"created_email": user.email, "role": role.name, "department": user.department},
    )
    return _serialize_user(user)


@router.patch("/users/{user_id}", response_model=UserProfile)
def update_user(
    user_id: uuid.UUID,
    payload: UserUpdateRequest,
    request: Request,
    current_user: AuthenticatedUser = Depends(require_permissions(PermissionCode.USERS_MANAGE)),
    db: Session = Depends(get_db),
):
    user = db.scalar(select(User).options(joinedload(User.role)).where(User.id == user_id))
    if not user:
        raise NotFoundError("User not found.")

    changes: dict = {}
    if payload.full_name is not None:
        user.full_name = payload.full_name
        changes["full_name"] = payload.full_name
    if payload.department is not None:
        user.department = payload.department
        changes["department"] = payload.department
    if payload.designation is not None:
        user.designation = payload.designation
        changes["designation"] = payload.designation
    if payload.phone is not None:
        user.phone = payload.phone
    if payload.is_active is not None:
        user.is_active = payload.is_active
        changes["is_active"] = payload.is_active
    if payload.role_name is not None:
        role = db.scalar(select(Role).where(Role.name == payload.role_name))
        if not role:
            raise ValidationError(f"Unknown role '{payload.role_name}'.")
        user.role_id = role.id
        changes["role_name"] = payload.role_name

    db.commit()
    user = db.scalar(select(User).options(joinedload(User.role)).where(User.id == user.id))
    record_audit_event(
        db,
        action="USER_UPDATED",
        resource_type="user",
        resource_id=str(user.id),
        actor_user_id=current_user.id,
        actor_email=current_user.email,
        actor_role=current_user.role_name,
        ip_address=get_client_ip(request),
        details=changes,
    )
    return _serialize_user(user)
