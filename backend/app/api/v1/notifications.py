import uuid

from fastapi import APIRouter, Depends
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.dependencies import AuthenticatedUser, get_current_user
from app.domain.exceptions import NotFoundError
from app.models.workflow import Notification
from app.schemas.common import StatusMessage
from app.schemas.dashboard import NotificationItem

router = APIRouter(prefix="/notifications", tags=["Notifications"])


@router.get("", response_model=list[NotificationItem])
def list_notifications(
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = db.scalars(
        select(Notification)
        .where(
            or_(
                Notification.target_user_id == current_user.id,
                Notification.target_role == current_user.role_name,
                Notification.target_role.is_(None),
            )
        )
        .order_by(Notification.created_at.desc())
        .limit(30)
    ).all()
    return [
        NotificationItem(
            id=n.id,
            title=n.title,
            message=n.message,
            severity=n.severity,
            category=n.category,
            link_path=n.link_path,
            is_read=n.is_read,
            created_at=n.created_at,
        )
        for n in rows
    ]


@router.post("/{notification_id}/read", response_model=StatusMessage)
def mark_notification_read(
    notification_id: uuid.UUID,
    _current_user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    notif = db.scalar(select(Notification).where(Notification.id == notification_id))
    if not notif:
        raise NotFoundError("Notification not found.")
    notif.is_read = True
    db.commit()
    return StatusMessage(status="ok", message="Notification marked as read.")


@router.post("/read-all", response_model=StatusMessage)
def mark_all_read(
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = db.scalars(
        select(Notification).where(
            or_(
                Notification.target_user_id == current_user.id,
                Notification.target_role == current_user.role_name,
            ),
            Notification.is_read.is_(False),
        )
    ).all()
    for n in rows:
        n.is_read = True
    db.commit()
    return StatusMessage(status="ok", message=f"Marked {len(rows)} notifications as read.")
