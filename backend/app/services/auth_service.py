import re
import uuid
from flask_jwt_extended import create_access_token

from app.extensions import db
from app.models import User, VolunteerProfile
from app.services.email_service import (
    send_account_security_email,
    send_registration_welcome_email,
)
from app.utils.authz import is_authorized_admin_email
from app.utils.errors import ApiError

ALLOWED_ROLES = {"citizen", "volunteer", "admin"}
PUBLIC_REGISTRATION_ROLES = {"citizen", "volunteer"}
ALLOWED_LANGUAGES = {"en", "kn", "bilingual"}
ALLOWED_AVAILABILITY = {"available", "on_mission", "off_duty"}

EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def _validate_phone(phone: str) -> str:
    cleaned = (phone or "").strip()
    digits = re.sub(r"\D", "", cleaned)
    if len(digits) < 10:
        raise ApiError("Enter a valid phone number with at least 10 digits.", 400, "validation_error")
    return cleaned


def _generate_call_sign(district: str) -> str:
    prefix = re.sub(r"[^A-Z]", "", district.upper())[:3] or "KA"
    suffix = uuid.uuid4().hex[:5].upper()
    return f"LG-{prefix}-{suffix}"


def register_user(payload: dict) -> dict:
    """Register a citizen or volunteer user and issue a JWT access token."""
    if not isinstance(payload, dict):
        raise ApiError("Request body must be JSON.", 400, "invalid_payload")

    full_name = (payload.get("fullName") or "").strip()
    email = (payload.get("email") or "").strip().lower()
    password = payload.get("password") or ""
    role = (payload.get("role") or "citizen").strip().lower()
    district = (payload.get("district") or "").strip()
    state = (payload.get("state") or "Karnataka").strip() or "Karnataka"
    preferred_language = (payload.get("preferredLanguage") or "bilingual").strip().lower()

    if len(full_name) < 2:
        raise ApiError("Full name must be at least 2 characters.", 400, "validation_error")
    if not EMAIL_RE.match(email):
        raise ApiError("Enter a valid email address.", 400, "validation_error")
    phone = _validate_phone(payload.get("phone") or "")
    if not isinstance(password, str) or len(password) < 6:
        raise ApiError("Password must be at least 6 characters.", 400, "validation_error")
    if role == "admin":
        raise ApiError(
            "Administrator accounts cannot be created through public registration.",
            403,
            "forbidden",
        )
    if role not in PUBLIC_REGISTRATION_ROLES:
        raise ApiError(
            f"Role must be one of: {', '.join(sorted(PUBLIC_REGISTRATION_ROLES))}.",
            400,
            "validation_error",
        )
    if not district:
        raise ApiError("District is required.", 400, "validation_error")
    if preferred_language not in ALLOWED_LANGUAGES:
        raise ApiError(
            f"Preferred language must be one of: {', '.join(sorted(ALLOWED_LANGUAGES))}.",
            400,
            "validation_error",
        )

    existing = User.query.filter_by(email=email).first()
    if existing:
        raise ApiError("An account with this email already exists.", 409, "email_exists")

    skills = payload.get("skills")
    if skills is not None and not isinstance(skills, list):
        raise ApiError("Skills must be a list of strings.", 400, "validation_error")

    availability = payload.get("availability")
    if role == "volunteer":
        availability = (availability or "available").strip().lower()
        if availability not in ALLOWED_AVAILABILITY:
            raise ApiError("Invalid volunteer availability status.", 400, "validation_error")
    elif availability is not None and availability not in ALLOWED_AVAILABILITY:
        raise ApiError("Invalid availability status.", 400, "validation_error")

    user = User(
        full_name=full_name,
        email=email,
        phone=phone,
        role=role,
        district=district,
        state=state,
        preferred_language=preferred_language,
        badge_number=(payload.get("badgeNumber") or "").strip() or None,
        skills=[str(s).strip() for s in skills if str(s).strip()] if skills else None,
        availability=availability,
    )
    user.set_password(password)
    db.session.add(user)
    db.session.flush()

    if role == "volunteer":
        call_sign = (payload.get("callSign") or "").strip() or _generate_call_sign(district)
        while VolunteerProfile.query.filter_by(call_sign=call_sign).first():
            call_sign = _generate_call_sign(district)

        languages = ["en", "kn"] if preferred_language == "bilingual" else [preferred_language]
        volunteer_profile = VolunteerProfile(
            user_id=user.id,
            full_name=full_name,
            call_sign=call_sign,
            role_title=(payload.get("roleTitle") or "Field Responder").strip(),
            district=district,
            skills=user.skills or ["Emergency Response"],
            languages=languages,
            availability=availability or "available",
            phone=phone,
            verified_credential=user.badge_number or "Verified Community Responder",
        )
        db.session.add(volunteer_profile)

    db.session.commit()

    send_registration_welcome_email(user)

    token = create_access_token(identity=user.id, additional_claims={"role": user.role})
    return {"access_token": token, "user": user.to_dict()}


def authenticate_user(payload: dict) -> dict:
    """Validate user credentials and issue a JWT access token."""
    if not isinstance(payload, dict):
        raise ApiError("Request body must be JSON.", 400, "invalid_payload")

    email = (payload.get("email") or "").strip().lower()
    password = payload.get("password") or ""

    if not email or not password:
        raise ApiError("Email and password are required.", 400, "validation_error")

    user = User.query.filter_by(email=email).first()
    if not user or not user.check_password(password):
        raise ApiError("Invalid email or password.", 401, "invalid_credentials")

    if not user.is_active:
        raise ApiError("User account is disabled.", 403, "account_disabled")

    if user.role == "admin" and not is_authorized_admin_email(user.email):
        raise ApiError(
            "This administrator account is not in the authorized administrator allowlist.",
            403,
            "forbidden",
        )

    token = create_access_token(identity=user.id, additional_claims={"role": user.role})
    return {"access_token": token, "user": user.to_dict()}


def update_user_profile(user: User, payload: dict) -> dict:
    """Update allowed self-service profile fields without allowing role escalation."""
    if not isinstance(payload, dict):
        raise ApiError("Request body must be JSON.", 400, "invalid_payload")

    if "fullName" in payload:
        name = (payload["fullName"] or "").strip()
        if len(name) < 2:
            raise ApiError("Full name must be at least 2 characters.", 400, "validation_error")
        user.full_name = name

    if "phone" in payload:
        user.phone = _validate_phone(payload["phone"])

    if "district" in payload:
        district = (payload["district"] or "").strip()
        if not district:
            raise ApiError("District cannot be empty.", 400, "validation_error")
        user.district = district

    if "state" in payload:
        state = (payload["state"] or "").strip()
        if state:
            user.state = state

    if "preferredLanguage" in payload:
        lang = (payload["preferredLanguage"] or "").strip().lower()
        if lang not in ALLOWED_LANGUAGES:
            raise ApiError("Invalid preferred language.", 400, "validation_error")
        user.preferred_language = lang

    if "badgeNumber" in payload:
        badge = (payload["badgeNumber"] or "").strip()
        user.badge_number = badge or None

    if "skills" in payload:
        skills = payload["skills"]
        if skills is not None and not isinstance(skills, list):
            raise ApiError("Skills must be a list of strings.", 400, "validation_error")
        user.skills = [str(s).strip() for s in skills if str(s).strip()] if skills else []

    if "availability" in payload:
        avail = (payload["availability"] or "").strip().lower()
        if avail not in ALLOWED_AVAILABILITY:
            raise ApiError("Invalid availability status.", 400, "validation_error")
        user.availability = avail

    # Keep linked volunteer profile synchronized when present
    linked_volunteer = VolunteerProfile.query.filter_by(user_id=user.id).first()
    if linked_volunteer:
        linked_volunteer.full_name = user.full_name
        linked_volunteer.phone = user.phone
        linked_volunteer.district = user.district
        if user.skills is not None:
            linked_volunteer.skills = user.skills
        if user.availability:
            linked_volunteer.availability = user.availability

    db.session.commit()

    changed_security_fields = [
        key for key in ("phone", "district", "badgeNumber") if key in payload
    ]
    if changed_security_fields:
        send_account_security_email(
            user,
            event_note=f"Profile fields updated: {', '.join(changed_security_fields)}.",
            dedup_suffix=f"profile_{user.updated_at.isoformat() if user.updated_at else uuid.uuid4().hex[:8]}",
        )

    return user.to_dict()


def list_users_for_admin(role_filter: str | None = None) -> list[dict]:
    query = User.query
    if role_filter and role_filter.strip().lower() in ALLOWED_ROLES:
        query = query.filter(User.role == role_filter.strip().lower())
    rows = query.order_by(User.created_at.desc()).all()
    return [row.to_dict() for row in rows]


def admin_update_user(admin_user: User, target_user_id: str, payload: dict) -> dict:
    if not isinstance(payload, dict):
        raise ApiError("Request body must be JSON.", 400, "invalid_payload")

    target = db.session.get(User, target_user_id)
    if not target:
        raise ApiError("User account not found.", 404, "not_found")

    changes: list[str] = []

    if "isActive" in payload:
        next_active = bool(payload["isActive"])
        if target.id == admin_user.id and not next_active:
            raise ApiError("You cannot deactivate your own admin account.", 400, "invalid_state")
        if target.is_active != next_active:
            target.is_active = next_active
            changes.append("account activated" if next_active else "account deactivated")

    if "role" in payload and payload["role"]:
        next_role = str(payload["role"]).strip().lower()
        if next_role not in ALLOWED_ROLES:
            raise ApiError("Invalid role.", 400, "validation_error")
        if target.id == admin_user.id and next_role != "admin":
            raise ApiError("You cannot change your own admin role.", 400, "invalid_state")
        if next_role == "admin" and not is_authorized_admin_email(target.email):
            raise ApiError(
                "Only explicitly authorized administrator emails configured in AUTHORIZED_ADMIN_EMAILS may hold the admin role.",
                403,
                "forbidden",
            )
        if target.role != next_role:
            target.role = next_role
            changes.append(f"role changed to {next_role}")
            if next_role == "volunteer" and not VolunteerProfile.query.filter_by(user_id=target.id).first():
                call_sign = _generate_call_sign(target.district)
                while VolunteerProfile.query.filter_by(call_sign=call_sign).first():
                    call_sign = _generate_call_sign(target.district)
                db.session.add(
                    VolunteerProfile(
                        user_id=target.id,
                        full_name=target.full_name,
                        call_sign=call_sign,
                        district=target.district,
                        phone=target.phone,
                        skills=target.skills or ["Emergency Response"],
                        languages=["en", "kn"]
                        if target.preferred_language == "bilingual"
                        else [target.preferred_language],
                        availability=target.availability or "available",
                    )
                )

    if "district" in payload and payload["district"]:
        clean_dist = str(payload["district"]).strip()
        if target.district != clean_dist:
            target.district = clean_dist
            changes.append(f"district updated to {clean_dist}")

    db.session.commit()

    if changes:
        send_account_security_email(
            target,
            event_note=f"Administrator update by {admin_user.full_name}: {', '.join(changes)}.",
            dedup_suffix=f"admin_{uuid.uuid4().hex[:10]}",
        )

    return target.to_dict()
