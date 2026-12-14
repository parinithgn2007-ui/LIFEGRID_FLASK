
from sqlalchemy import and_, or_

from app.extensions import db
from app.models import Notification, User
from app.utils.authz import is_authorized_admin
from app.utils.errors import ApiError


ALLOWED_NOTIFICATION_ROLES = {"citizen", "volunteer", "admin"}


def _require_active_user(user: User | None) -> User:
    if user is None or not getattr(user, "is_active", False):
        raise ApiError("Authentication required.", 401, "unauthorized")
    return user


def _effective_target_role(user: User) -> str | None:
    role = (getattr(user, "role", None) or "").strip().lower()
    if role == "admin":
        return "admin" if is_authorized_admin(user) else None
    return role if role in ALLOWED_NOTIFICATION_ROLES else None


def _is_notification_visible(user: User, notif: Notification) -> bool:
    effective_target_role = _effective_target_role(user)
    if notif.user_id == user.id:
        return True
    if notif.user_id is None:
        if notif.target_role is None:
            return True
        if effective_target_role is not None and notif.target_role == effective_target_role:
            return True
    return False


def _visible_notifications_query(user: User):
    _require_active_user(user)
    effective_target_role = _effective_target_role(user)

    role_match = (
        and_(
            Notification.user_id.is_(None),
            Notification.target_role == effective_target_role,
        )
        if effective_target_role
        else Notification.id.is_(None)
    )

    return Notification.query.filter(
        or_(
            Notification.user_id == user.id,
            role_match,
            and_(
                Notification.user_id.is_(None),
                Notification.target_role.is_(None),
            ),
        )
    )


def list_notifications_for_user(
    user: User, category: str | None = None
) -> list[dict]:
    query = _visible_notifications_query(user)

    if category:
        query = query.filter(
            Notification.category == category.strip().lower()
        )

    rows = query.order_by(Notification.created_at.desc()).all()
    return [row.to_dict() for row in rows]


def mark_notification_read(user: User, notification_id: str) -> dict:
    _require_active_user(user)
    notif = db.session.get(Notification, notification_id)

    if not notif:
        raise ApiError("Notification not found.", 404, "not_found")

    if not _is_notification_visible(user, notif):
        raise ApiError(
            "You do not have access to this notification.",
            403,
            "forbidden",
        )

    notif.is_read = True
    db.session.commit()

    return notif.to_dict()


def mark_all_notifications_read(user: User) -> dict:
    rows = (
        _visible_notifications_query(user)
        .filter(Notification.is_read.is_(False))
        .all()
    )

    for notif in rows:
        notif.is_read = True

    db.session.commit()

    return {"updatedCount": len(rows)}
