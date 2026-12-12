from functools import wraps
from flask_jwt_extended import get_jwt_identity, verify_jwt_in_request

from app.extensions import db
from app.models import User
from app.utils.errors import ApiError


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
            return fn(*args, **kwargs)

        return wrapper

    return decorator
