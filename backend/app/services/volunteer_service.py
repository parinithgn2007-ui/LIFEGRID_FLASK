import math

from app.extensions import db
from app.models import Incident, IncidentTimelineEntry, Notification, User, VolunteerProfile
from app.models.user import utcnow
from app.services.auth_service import ALLOWED_AVAILABILITY, _generate_call_sign
from app.services.email_service import (
    send_incident_status_update_email,
    send_volunteer_assignment_email,
)
from app.utils.errors import ApiError


def list_volunteers(
    district: str | None = None,
    availability: str | None = None,
    viewer: User | None = None,
) -> list[dict]:
    query = VolunteerProfile.query
    if district:
        query = query.filter(VolunteerProfile.district == district.strip())
    if availability:
        query = query.filter(VolunteerProfile.availability == availability.strip().lower())
    rows = query.order_by(VolunteerProfile.full_name.asc()).all()
    return [row.to_dict(viewer=viewer) for row in rows]


def get_volunteer_by_user(user: User) -> VolunteerProfile:
    profile = VolunteerProfile.query.filter_by(user_id=user.id).first()
    if not profile:
        raise ApiError("Volunteer profile not found for this user.", 404, "not_found")
    return profile


def upsert_my_volunteer_profile(user: User, payload: dict) -> dict:
    if not isinstance(payload, dict):
        raise ApiError("Request body must be JSON.", 400, "invalid_payload")

    profile = VolunteerProfile.query.filter_by(user_id=user.id).first()
    if not profile:
        call_sign = (payload.get("callSign") or "").strip() or _generate_call_sign(user.district)
        if VolunteerProfile.query.filter_by(call_sign=call_sign).first():
            raise ApiError("Call sign is already in use.", 409, "conflict")
        profile = VolunteerProfile(
            user_id=user.id,
            full_name=user.full_name,
            call_sign=call_sign,
            district=user.district,
            phone=user.phone,
            skills=user.skills or ["Emergency Response"],
            languages=["en", "kn"] if user.preferred_language == "bilingual" else [user.preferred_language],
            availability=user.availability or "available",
        )
        db.session.add(profile)

    if "callSign" in payload and payload["callSign"]:
        call_sign = str(payload["callSign"]).strip()
        existing = VolunteerProfile.query.filter(
            VolunteerProfile.call_sign == call_sign, VolunteerProfile.id != profile.id
        ).first()
        if existing:
            raise ApiError("Call sign is already in use.", 409, "conflict")
        profile.call_sign = call_sign

    if "roleTitle" in payload and payload["roleTitle"]:
        profile.role_title = str(payload["roleTitle"]).strip()

    if "district" in payload and payload["district"]:
        profile.district = str(payload["district"]).strip()
        user.district = profile.district

    if "skills" in payload:
        skills = payload["skills"]
        if not isinstance(skills, list):
            raise ApiError("skills must be a list.", 400, "validation_error")
        clean_skills = [str(s).strip() for s in skills if str(s).strip()]
        profile.skills = clean_skills
        user.skills = clean_skills

    if "languages" in payload:
        languages = payload["languages"]
        if not isinstance(languages, list):
            raise ApiError("languages must be a list.", 400, "validation_error")
        profile.languages = [str(lang).strip() for lang in languages if str(lang).strip()]

    if "availability" in payload and payload["availability"]:
        avail = str(payload["availability"]).strip().lower()
        if avail not in ALLOWED_AVAILABILITY:
            raise ApiError("Invalid availability status.", 400, "validation_error")
        profile.availability = avail
        user.availability = avail

    if "verifiedCredential" in payload and payload["verifiedCredential"]:
        profile.verified_credential = str(payload["verifiedCredential"]).strip()

    if "latitude" in payload and "longitude" in payload:
        try:
            lat = float(payload["latitude"])
            lng = float(payload["longitude"])
        except (TypeError, ValueError):
            raise ApiError("Valid numeric latitude and longitude are required.", 400, "validation_error")
        if not (-90.0 <= lat <= 90.0) or not (-180.0 <= lng <= 180.0):
            raise ApiError("Coordinates out of valid geographic bounds.", 400, "validation_error")
        profile.latitude = lat
        profile.longitude = lng

    db.session.commit()
    return profile.to_dict(viewer=user)


def assign_volunteer_to_incident(admin_user: User, volunteer_id: str, incident_id: str) -> dict:
    if not incident_id:
        raise ApiError("incidentId is required.", 400, "validation_error")

    volunteer = db.session.get(VolunteerProfile, volunteer_id)
    if not volunteer:
        raise ApiError("Volunteer unit not found.", 404, "not_found")

    incident = db.session.get(Incident, incident_id)
    if not incident:
        raise ApiError("Incident not found.", 404, "not_found")

    if incident.status == "resolved":
        raise ApiError("Cannot assign a volunteer to an already resolved incident.", 400, "invalid_state")

    if incident.verification_status == "rejected":
        raise ApiError("Cannot assign a volunteer to a rejected incident.", 400, "invalid_state")

    if incident.assigned_volunteer_id and incident.assigned_volunteer_id != volunteer.id:
        raise ApiError(
            "This incident is already assigned to another volunteer unit.",
            409,
            "conflict",
        )

    if volunteer.active_incident_id and volunteer.active_incident_id != incident.id:
        active_inc = db.session.get(Incident, volunteer.active_incident_id)
        if active_inc and active_inc.status != "resolved":
            raise ApiError(
                f"Volunteer {volunteer.full_name} is already assigned to active incident {active_inc.reference_code}.",
                409,
                "conflict",
            )

    volunteer.availability = "on_mission"
    volunteer.active_incident_id = incident.id
    if volunteer.user_id:
        vol_user = db.session.get(User, volunteer.user_id)
        if vol_user:
            vol_user.availability = "on_mission"

    incident.assigned_volunteer_id = volunteer.id
    incident.assigned_unit_name = f"{volunteer.full_name} · {volunteer.call_sign}"
    incident.status = "dispatched"

    if incident.verification_status == "pending":
        incident.verification_status = "verified"
        incident.verified_by_id = admin_user.id
        incident.verified_at = utcnow()
        incident.verification_note = "Verified upon coordinator dispatch."

    timeline_entry = IncidentTimelineEntry(
        incident_id=incident.id,
        status="dispatched",
        actor=admin_user.full_name,
        note=f"Assigned responder {volunteer.full_name} ({volunteer.call_sign}).",
    )
    db.session.add(timeline_entry)

    db.session.add(
        Notification(
            user_id=volunteer.user_id,
            target_role=None if volunteer.user_id else "volunteer",
            title=f"Mission Assigned: {incident.reference_code}",
            message=f"Dispatched to {incident.title} in {incident.district} ({incident.address}).",
            category="dispatch",
            linked_incident_id=incident.id,
            target_page="volunteer",
        )
    )

    db.session.commit()

    vol_user = db.session.get(User, volunteer.user_id) if volunteer.user_id else None
    send_volunteer_assignment_email(incident, volunteer, vol_user)
    if incident.reporter_id and incident.reporter_id != admin_user.id:
        reporter = db.session.get(User, incident.reporter_id)
        send_incident_status_update_email(
            incident,
            reporter,
            note=f"Responder {volunteer.full_name} ({volunteer.call_sign}) dispatched.",
            timeline_entry_id=timeline_entry.id,
        )

    return {"volunteer": volunteer.to_dict(viewer=admin_user), "incident": incident.to_dict(viewer=admin_user)}



def _volunteer_call_state(incident: Incident) -> dict | None:
    """Read the latest volunteer call and its acceptances from the existing incident timeline."""
    required_marker = "[LIFEGRID_CALL_REQUIRED="
    accepted_marker = "[LIFEGRID_CALL_ACCEPTED="
    create_index = -1
    required_count = 0

    for index, entry in enumerate(incident.timeline or []):
        note = entry.note or ""
        marker_at = note.find(required_marker)
        if marker_at < 0:
            continue
        value_start = marker_at + len(required_marker)
        value_end = note.find("]", value_start)
        if value_end < 0:
            continue
        try:
            candidate = int(note[value_start:value_end])
        except (TypeError, ValueError):
            continue
        if candidate > 0:
            create_index = index
            required_count = candidate

    if create_index < 0:
        return None

    accepted_call_signs: set[str] = set()
    for entry in (incident.timeline or [])[create_index + 1 :]:
        note = entry.note or ""
        cursor = 0
        while True:
            marker_at = note.find(accepted_marker, cursor)
            if marker_at < 0:
                break
            value_start = marker_at + len(accepted_marker)
            value_end = note.find("]", value_start)
            if value_end < 0:
                break
            call_sign = note[value_start:value_end].strip()
            if call_sign:
                accepted_call_signs.add(call_sign)
            cursor = value_end + 1

    accepted_count = len(accepted_call_signs)
    remaining_count = max(0, required_count - accepted_count)
    return {
        "requiredVolunteers": required_count,
        "acceptedVolunteers": accepted_count,
        "remainingVolunteers": remaining_count,
        "acceptedCallSigns": sorted(accepted_call_signs),
        "isOpen": (
            remaining_count > 0
            and incident.status != "resolved"
            and incident.verification_status != "rejected"
        ),
    }


def create_volunteer_call(
    admin_user: User, incident_id: str, required_volunteers: object
) -> dict:
    if isinstance(required_volunteers, bool):
        raise ApiError("requiredVolunteers must be a whole number.", 400, "validation_error")
    try:
        required_count = int(required_volunteers)
    except (TypeError, ValueError):
        raise ApiError("requiredVolunteers must be a whole number.", 400, "validation_error")
    if required_count < 1 or required_count > 100:
        raise ApiError("requiredVolunteers must be between 1 and 100.", 400, "validation_error")

    incident = db.session.get(Incident, incident_id)
    if not incident:
        raise ApiError("Incident not found.", 404, "not_found")
    if incident.status == "resolved" or incident.verification_status == "rejected":
        raise ApiError("A volunteer call cannot be opened for a closed or rejected incident.", 400, "invalid_state")
    if incident.verification_status != "verified":
        raise ApiError("Verify the incident before opening a volunteer call.", 400, "invalid_state")
    if _volunteer_call_state(incident):
        raise ApiError("A volunteer call already exists for this incident.", 409, "conflict")

    db.session.add(
        IncidentTimelineEntry(
            incident_id=incident.id,
            status=incident.status,
            actor=admin_user.full_name,
            note=(
                f"Volunteer call opened: {required_count} responders requested. "
                f"[LIFEGRID_CALL_REQUIRED={required_count}]"
            ),
        )
    )
    db.session.commit()
    db.session.expire(incident, ["timeline"])
    return _volunteer_call_state(incident) or {}


def accept_volunteer_call(user: User, incident_id: str) -> dict:
    volunteer = get_volunteer_by_user(user)
    incident = db.session.get(Incident, incident_id)
    if not incident:
        raise ApiError("Incident not found.", 404, "not_found")
    if incident.status == "resolved" or incident.verification_status == "rejected":
        raise ApiError("This incident is no longer accepting volunteers.", 400, "invalid_state")
    if incident.verification_status != "verified":
        raise ApiError("This incident has not been verified yet.", 400, "invalid_state")
    if volunteer.district.strip().lower() != incident.district.strip().lower():
        raise ApiError("You can only accept volunteer calls in your district.", 403, "forbidden")
    if volunteer.availability != "available":
        raise ApiError("Your duty status must be Available to accept a volunteer call.", 409, "conflict")

    call_state = _volunteer_call_state(incident)
    if not call_state:
        raise ApiError("No volunteer call is open for this incident.", 404, "not_found")
    if volunteer.call_sign in call_state["acceptedCallSigns"]:
        raise ApiError("You have already accepted this volunteer call.", 409, "conflict")
    if call_state["remainingVolunteers"] <= 0:
        raise ApiError("The volunteer call is already full.", 409, "conflict")

    db.session.add(
        IncidentTimelineEntry(
            incident_id=incident.id,
            status=incident.status,
            actor=volunteer.full_name,
            note=(
                f"{volunteer.full_name} ({volunteer.call_sign}) accepted the volunteer call. "
                f"[LIFEGRID_CALL_ACCEPTED={volunteer.call_sign}]"
            ),
        )
    )
    db.session.commit()
    db.session.expire(incident, ["timeline"])
    return _volunteer_call_state(incident) or {}

def update_volunteer_availability(user: User, volunteer_id: str, availability: str) -> dict:
    volunteer = db.session.get(VolunteerProfile, volunteer_id)
    if not volunteer:
        raise ApiError("Volunteer unit not found.", 404, "not_found")

    if user.role == "volunteer" and volunteer.user_id != user.id:
        raise ApiError(
            "Volunteers can only update their own availability.", 403, "forbidden"
        )
    if user.role not in {"volunteer", "admin"}:
        raise ApiError("Insufficient permissions to update availability.", 403, "forbidden")

    clean_avail = (availability or "").strip().lower()
    if clean_avail not in ALLOWED_AVAILABILITY:
        raise ApiError(
            f"Availability must be one of: {', '.join(sorted(ALLOWED_AVAILABILITY))}.",
            400,
            "validation_error",
        )

    volunteer.availability = clean_avail
    if clean_avail != "on_mission":
        volunteer.active_incident_id = None
        volunteer.stop_live_sharing()

    if volunteer.user_id:
        vol_user = db.session.get(User, volunteer.user_id)
        if vol_user:
            vol_user.availability = clean_avail

    db.session.commit()
    return volunteer.to_dict(viewer=user)


def _validate_live_coords(payload: dict) -> tuple[float, float, float | None]:
    if not isinstance(payload, dict):
        raise ApiError("Request body must be JSON.", 400, "invalid_payload")
    try:
        lat = float(payload["latitude"])
        lng = float(payload["longitude"])
    except (KeyError, TypeError, ValueError):
        raise ApiError("Valid numeric latitude and longitude are required.", 400, "validation_error")

    if not (math.isfinite(lat) and math.isfinite(lng)) or not (-90.0 <= lat <= 90.0) or not (-180.0 <= lng <= 180.0):
        raise ApiError("Coordinates out of valid geographic bounds.", 400, "validation_error")

    raw_acc = payload.get("accuracyMeters")
    acc: float | None = None
    if raw_acc is not None and str(raw_acc).strip() != "":
        try:
            acc = float(raw_acc)
        except (TypeError, ValueError):
            raise ApiError("accuracyMeters must be numeric.", 400, "validation_error")
        if not math.isfinite(acc) or acc < 0 or acc > 100000:
            raise ApiError("accuracyMeters must be between 0 and 100000.", 400, "validation_error")
    return lat, lng, acc


def start_live_location_sharing(user: User, payload: dict) -> dict:
    volunteer = get_volunteer_by_user(user)
    if volunteer.availability != "on_mission" or not volunteer.active_incident_id:
        raise ApiError(
            "Live location sharing is only permitted during an active mission assignment.",
            400,
            "invalid_state",
        )
    active_inc = db.session.get(Incident, volunteer.active_incident_id)
    if not active_inc or active_inc.status == "resolved":
        volunteer.stop_live_sharing()
        db.session.commit()
        raise ApiError(
            "Cannot start live sharing after incident resolution.",
            400,
            "invalid_state",
        )

    lat, lng, acc = _validate_live_coords(payload)
    volunteer.is_sharing_location = True
    volunteer.sharing_incident_id = active_inc.id
    volunteer.live_latitude = lat
    volunteer.live_longitude = lng
    volunteer.live_accuracy_meters = acc
    volunteer.live_location_updated_at = utcnow()
    volunteer.latitude = lat
    volunteer.longitude = lng
    db.session.commit()
    return volunteer.to_dict(viewer=user)


def update_live_location(user: User, payload: dict) -> dict:
    volunteer = get_volunteer_by_user(user)
    if not volunteer.is_sharing_location:
        raise ApiError(
            "Live location sharing is not active. Explicitly start sharing first.",
            400,
            "invalid_state",
        )
    if volunteer.availability != "on_mission" or not volunteer.active_incident_id:
        volunteer.stop_live_sharing()
        db.session.commit()
        raise ApiError(
            "Assignment ended; live location sharing was automatically stopped.",
            400,
            "invalid_state",
        )
    active_inc = db.session.get(Incident, volunteer.active_incident_id)
    if not active_inc or active_inc.status == "resolved":
        volunteer.stop_live_sharing()
        db.session.commit()
        raise ApiError(
            "Incident is resolved; live location sharing automatically stopped.",
            400,
            "invalid_state",
        )

    lat, lng, acc = _validate_live_coords(payload)
    volunteer.live_latitude = lat
    volunteer.live_longitude = lng
    volunteer.live_accuracy_meters = acc
    volunteer.live_location_updated_at = utcnow()
    volunteer.latitude = lat
    volunteer.longitude = lng
    db.session.commit()
    return volunteer.to_dict(viewer=user)


def stop_live_location_sharing(user: User) -> dict:
    volunteer = get_volunteer_by_user(user)
    volunteer.stop_live_sharing()
    db.session.commit()
    return volunteer.to_dict(viewer=user)
