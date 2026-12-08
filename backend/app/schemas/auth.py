import uuid
from datetime import datetime

from pydantic import BaseModel, EmailStr, Field


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=6, max_length=128)


class UserProfile(BaseModel):
    id: uuid.UUID
    email: EmailStr
    full_name: str
    role_name: str
    role_display_name: str
    department: str
    designation: str
    phone: str = ""
    is_active: bool
    permissions: list[str]
    last_login_at: datetime | None = None


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in_minutes: int
    user: UserProfile


class UserCreateRequest(BaseModel):
    email: EmailStr
    full_name: str = Field(min_length=2, max_length=160)
    password: str = Field(min_length=8, max_length=128)
    role_name: str
    department: str
    designation: str = ""
    phone: str = ""


class UserUpdateRequest(BaseModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=160)
    role_name: str | None = None
    department: str | None = None
    designation: str | None = None
    phone: str | None = None
    is_active: bool | None = None


class RoleSummary(BaseModel):
    id: uuid.UUID
    name: str
    display_name: str
    description: str
    is_clinical: bool
    permissions: list[str]
