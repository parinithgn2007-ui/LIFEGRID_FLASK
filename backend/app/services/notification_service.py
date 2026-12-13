
from sqlalchemy import and_, or_

from app.extensions import db
from app.models import Notification, User
from app.utils.errors import ApiError


def _visible_notifications_query(user: User):
    return Notification.query.filter(
        or_(
            Notification.user_id == user.id,
            and_(
                Notification.user_id.is_(None),
                Notification.target_role == user.role,
            ),
            and_(
                Notification.user_id.is_(None),
                Notification.target_role.is_(None),
            ),
        )
    )


def list_notifications_for_user(user: User, category: str | None = None) -> list[dict]:
    query = _visible_notifications_query(user)
    if category:
        query = query.filter(Notification.category == category.strip().lower())
    rows = query.order_by(Notification.created_at.desc()).all()
    return [row.to_dict() for row in rows]


def mark_notification_read(user: User, notification_id: str) -> dict:
    notif = db.session.get(Notification, notification_id)
    if not notif:
        raise ApiError("Notification not found.", 404, "not_found")

    is_visible = (
        notif.user_id == user.id
        or (
            notif.user_id is None
            and (
                notif.target_role == user.role
                or notif.target_role is None
            )
        )
    )
    if not is_visible:
        raise ApiError("You do not have access to this notification.", 403, "forbidden")

    notif.is_read = True
    db.session.commit()
    return notif.to_dict()


def mark_all_notifications_read(user: User) -> dict:
    rows = _visible_notifications_query(user).filter(Notification.is_read.is_(False)).all()
    for notif in rows:
        notif.is_read = True
    db.session.commit()
    return {"updatedCount": len(rows)}
