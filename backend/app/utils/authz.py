from functools import wraps
from flask import current_app
from flask_jwt_extended import get_jwt_identity, verify_jwt_in_request

from app.extensions import db
from app.models import User
from app.utils.errors import ApiError


def get_authorized_admin_emails() -> set[str]:
    """Return normalized lowercase email addresses explicitly allowed admin access."""
    configured = current_app.config.get("AUTHORIZED_ADMIN_EMAILS") or []
    return {
        str(email).strip().lower()
        for email in configured
        if str(email).strip() and "@" in str(email)
    }


def is_authorized_admin_email(email: str | None) -> bool:
    """Verify whether an email is explicitly listed as an authorized administrator."""
    normalized = (email or "").strip().lower()
    if not normalized:
        return False
    return normalized in get_authorized_admin_emails()


def is_authorized_admin(user: User | None) -> bool:
    """Verify an active user holds the admin role and is on the admin allowlist."""
    role = (getattr(user, "role", None) or "").strip().lower()
    return bool(
        user
        and getattr(user, "is_active", False)
        and role == "admin"
        and is_authorized_admin_email(getattr(user, "email", None))
    )


def get_current_user() -> User:
    """Resolve the active User for the current JWT identity."""
    user_id = get_jwt_identity()
    if not user_id:
        raise ApiError("Authentication required.", 401, "unauthorized")

    user = db.session.get(User, user_id)
    if not user or not user.is_active:
        raise ApiError("User account is inactive or no longer exists.", 401, "unauthorized")
    return user


def require_roles(*allowed_roles: str):
    """Require a valid JWT and ensure the authenticated user holds one of allowed_roles."""

    def decorator(fn):
        @wraps(fn)
        def wrapper(*args, **kwargs):
            verify_jwt_in_request()
            user = get_current_user()
            if allowed_roles and user.role not in allowed_roles:
                raise ApiError(
                    "You do not have permission to perform this action.",
                    403,
                    "forbidden",
                )
            if (
                "admin" in allowed_roles
                and user.role == "admin"
                and not is_authorized_admin_email(user.email)
            ):
                raise ApiError(
                    "This administrator account is not in the authorized administrator allowlist.",
                    403,
                    "forbidden",
                )
            return fn(*args, **kwargs)

        return wrapper

    return decorator
