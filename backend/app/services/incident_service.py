import random
from app.extensions import db
from app.models import (
    Incident,
    IncidentTimelineEntry,
    Notification,
    ReliefGapZone,
    SupplyHub,
    User,
    VolunteerProfile,
)
from app.models.user import utcnow
from app.utils.errors import ApiError

ALLOWED_CATEGORIES = {
    "flood_waterlogging",
    "medical_emergency",
    "road_obstruction",
    "power_outage",
    "structural_damage",
    "supply_shortage",
}
ALLOWED_SEVERITIES = {"critical", "high", "moderate", "low"}
ALLOWED_STATUSES = {"reported", "triaged", "dispatched", "in_progress", "resolved"}


def _generate_reference_code() -> str:
    for _ in range(20):
        code = f"INC-2026-KA-{random.randint(1000, 9999)}"
        if not Incident.query.filter_by(reference_code=code).first():
            return code
    return f"INC-2026-KA-{random.randint(10000, 99999)}"


def list_incidents(
    district: str | None = None,
    status: str | None = None,
    verification_status: str | None = None,
    category: str | None = None,
    severity: str | None = None,
) -> list[dict]:
    query = Incident.query
    if district:
        query = query.filter(Incident.district == district.strip())
    if status:
        query = query.filter(Incident.status == status.strip().lower())
    if verification_status:
        query = query.filter(
            Incident.verification_status == verification_status.strip().lower()
        )
    if category:
        query = query.filter(Incident.category == category.strip().lower())
    if severity:
        query = query.filter(Incident.severity == severity.strip().lower())

    rows = query.order_by(Incident.reported_at.desc()).all()
    return [row.to_dict() for row in rows]


def get_incident_by_id(incident_id: str) -> Incident:
    incident = db.session.get(Incident, incident_id)
    if not incident:
        raise ApiError("Incident not found.", 404, "not_found")
    return incident


def create_incident(user: User, payload: dict) -> dict:
    if not isinstance(payload, dict):
        raise ApiError("Request body must be JSON.", 400, "invalid_payload")

    title = (payload.get("title") or "").strip()
    description = (payload.get("description") or "").strip()
    category = (payload.get("category") or "").strip().lower()
    severity = (payload.get("severity") or "").strip().lower()
    district = (payload.get("district") or "").strip()
    ward = (payload.get("ward") or "Central Ward").strip() or "Central Ward"
    address = (payload.get("address") or "").strip()

    if len(title) < 5:
        raise ApiError("Incident title must be at least 5 characters.", 400, "validation_error")
    if len(description) < 10:
        raise ApiError(
            "Incident description must be at least 10 characters.", 400, "validation_error"
        )
    if category not in ALLOWED_CATEGORIES:
        raise ApiError("Invalid incident category.", 400, "validation_error")
    if severity not in ALLOWED_SEVERITIES:
        raise ApiError("Invalid incident severity.", 400, "validation_error")
    if not district:
        raise ApiError("District is required.", 400, "validation_error")
    if not address:
        raise ApiError("Address or landmark is required.", 400, "validation_error")

    try:
        latitude = float(payload["latitude"])
        longitude = float(payload["longitude"])
    except (KeyError, TypeError, ValueError):
        raise ApiError("Valid numeric latitude and longitude are required.", 400, "validation_error")

    if not (-90.0 <= latitude <= 90.0) or not (-180.0 <= longitude <= 180.0):
        raise ApiError("Coordinates out of valid geographic bounds.", 400, "validation_error")

    try:
        affected_people = int(payload.get("affectedPeople", 1))
    except (TypeError, ValueError):
        raise ApiError("affectedPeople must be an integer.", 400, "validation_error")
    if affected_people < 1:
        raise ApiError("affectedPeople must be at least 1.", 400, "validation_error")

    reported_by = (payload.get("reportedBy") or user.full_name).strip()
    reporter_phone = (payload.get("reporterPhone") or user.phone).strip()

    incident = Incident(
        reference_code=_generate_reference_code(),
        title=title,
        description=description,
        kannada_summary=(payload.get("kannadaSummary") or "").strip() or None,
        category=category,
        severity=severity,
        status="reported",
        verification_status="pending",
        district=district,
        ward=ward,
        address=address,
        latitude=latitude,
        longitude=longitude,
        reporter_id=user.id,
        reported_by=reported_by,
        reporter_phone=reporter_phone,
        affected_people=affected_people,
        image_url=payload.get("imageUrl") or None,
    )
    db.session.add(incident)
    db.session.flush()

    db.session.add(
        IncidentTimelineEntry(
            incident_id=incident.id,
            status="reported",
            actor=reported_by,
            note="Emergency incident report submitted.",
        )
    )

    db.session.add(
        Notification(
            target_role="admin",
            title=f"New {severity.upper()} Incident: {incident.reference_code}",
            message=f"{incident.title} reported in {incident.district} ({incident.ward}). Pending admin verification.",
            category="critical_alert" if severity == "critical" else "system",
            linked_incident_id=incident.id,
            target_page="incidents",
        )
    )

    db.session.commit()
    return incident.to_dict()


def verify_incident(admin_user: User, incident_id: str, payload: dict) -> dict:
    if not isinstance(payload, dict):
        raise ApiError("Request body must be JSON.", 400, "invalid_payload")

    incident = get_incident_by_id(incident_id)
    action = (payload.get("action") or "").strip().lower()
    explicit_status = (payload.get("verificationStatus") or "").strip().lower()

    if action == "verify" or explicit_status == "verified":
        target_verification = "verified"
    elif action == "reject" or explicit_status == "rejected":
        target_verification = "rejected"
    else:
        raise ApiError(
            "Verification action must be 'verify' or 'reject'.", 400, "validation_error"
        )

    note = (payload.get("note") or "").strip()
    if not note:
        note = (
            "Incident verified by SEOC admin coordinator."
            if target_verification == "verified"
            else "Incident marked as rejected/invalid by SEOC admin coordinator."
        )

    if "severity" in payload and payload["severity"]:
        new_sev = str(payload["severity"]).strip().lower()
        if new_sev not in ALLOWED_SEVERITIES:
            raise ApiError("Invalid incident severity.", 400, "validation_error")
        incident.severity = new_sev

    incident.verification_status = target_verification
    incident.verified_by_id = admin_user.id
    incident.verified_at = utcnow()
    incident.verification_note = note

    if target_verification == "verified" and incident.status == "reported":
        incident.status = "triaged"

    db.session.add(
        IncidentTimelineEntry(
            incident_id=incident.id,
            status=incident.status,
            actor=admin_user.full_name,
            note=f"[{target_verification.upper()}] {note}",
        )
    )

    if incident.reporter_id:
        db.session.add(
            Notification(
                user_id=incident.reporter_id,
                title=f"Incident {incident.reference_code} {target_verification.capitalize()}",
                message=note,
                category="dispatch" if target_verification == "verified" else "system",
                linked_incident_id=incident.id,
                target_page="incidents",
            )
        )

    db.session.commit()
    return incident.to_dict()


def update_incident_status(user: User, incident_id: str, payload: dict) -> dict:
    if not isinstance(payload, dict):
        raise ApiError("Request body must be JSON.", 400, "invalid_payload")

    incident = get_incident_by_id(incident_id)
    new_status = (payload.get("status") or "").strip().lower()
    note = (payload.get("note") or "").strip()
    assigned_volunteer_id = payload.get("assignedVolunteerId")

    if new_status not in ALLOWED_STATUSES:
        raise ApiError(
            f"Status must be one of: {', '.join(sorted(ALLOWED_STATUSES))}.",
            400,
            "validation_error",
        )
    if not note:
        raise ApiError("Status update note is required.", 400, "validation_error")

    if user.role == "volunteer":
        if assigned_volunteer_id:
            raise ApiError(
                "Only administrators can assign volunteers to incidents.", 403, "forbidden"
            )
        volunteer_profile = VolunteerProfile.query.filter_by(user_id=user.id).first()
        if not volunteer_profile:
            raise ApiError("Linked volunteer profile not found.", 403, "forbidden")

        is_assigned_to_me = incident.assigned_volunteer_id == volunteer_profile.id
        is_open_district_triaged = (
            incident.assigned_volunteer_id is None
            and incident.status == "triaged"
            and incident.district == volunteer_profile.district
        )
        if not (is_assigned_to_me or is_open_district_triaged):
            raise ApiError(
                "You can only update incidents assigned to you or triaged in your district.",
                403,
                "forbidden",
            )

        if is_open_district_triaged and new_status in {"dispatched", "in_progress"}:
            incident.assigned_volunteer_id = volunteer_profile.id
            incident.assigned_unit_name = (
                f"{volunteer_profile.full_name} · {volunteer_profile.call_sign}"
            )
            volunteer_profile.availability = "on_mission"
            volunteer_profile.active_incident_id = incident.id
            user.availability = "on_mission"

    elif user.role == "admin":
        if assigned_volunteer_id:
            volunteer_profile = db.session.get(VolunteerProfile, assigned_volunteer_id)
            if not volunteer_profile:
                raise ApiError("Assigned volunteer profile not found.", 404, "not_found")
            incident.assigned_volunteer_id = volunteer_profile.id
            incident.assigned_unit_name = (
                f"{volunteer_profile.full_name} · {volunteer_profile.call_sign}"
            )
            volunteer_profile.availability = "on_mission"
            volunteer_profile.active_incident_id = incident.id
            if volunteer_profile.user_id:
                vol_user = db.session.get(User, volunteer_profile.user_id)
                if vol_user:
                    vol_user.availability = "on_mission"
    else:
        raise ApiError("Only volunteers and administrators can update incident status.", 403, "forbidden")

    was_resolved = incident.status == "resolved"
    incident.status = new_status

    if new_status == "resolved" and not was_resolved and incident.assigned_volunteer_id:
        vol = db.session.get(VolunteerProfile, incident.assigned_volunteer_id)
        if vol:
            vol.completed_missions += 1
            if vol.active_incident_id == incident.id:
                vol.active_incident_id = None
                vol.availability = "available"
                if vol.user_id:
                    vol_user = db.session.get(User, vol.user_id)
                    if vol_user:
                        vol_user.availability = "available"

    db.session.add(
        IncidentTimelineEntry(
            incident_id=incident.id,
            status=new_status,
            actor=user.full_name,
            note=note,
        )
    )

    if incident.reporter_id and incident.reporter_id != user.id:
        db.session.add(
            Notification(
                user_id=incident.reporter_id,
                title=f"{incident.reference_code} updated to {new_status.replace('_', ' ').title()}",
                message=note,
                category="dispatch" if new_status in {"dispatched", "in_progress"} else "system",
                linked_incident_id=incident.id,
                target_page="incidents",
            )
        )

    db.session.commit()
    return incident.to_dict()


def get_incident_timeline(incident_id: str) -> list[dict]:
    incident = get_incident_by_id(incident_id)
    return [entry.to_dict() for entry in incident.timeline]


def get_incident_map_data(district: str | None = None, status: str | None = None) -> dict:
    inc_query = Incident.query
    vol_query = VolunteerProfile.query
    hub_query = SupplyHub.query
    gap_query = ReliefGapZone.query

    if district:
        clean_district = district.strip()
        inc_query = inc_query.filter(Incident.district == clean_district)
        vol_query = vol_query.filter(VolunteerProfile.district == clean_district)
        hub_query = hub_query.filter(SupplyHub.district == clean_district)
        gap_query = gap_query.filter(ReliefGapZone.district == clean_district)

    if status:
        inc_query = inc_query.filter(Incident.status == status.strip().lower())

    return {
        "incidents": [i.to_dict() for i in inc_query.order_by(Incident.reported_at.desc()).all()],
        "volunteers": [v.to_dict() for v in vol_query.all()],
        "supplyHubs": [h.to_dict() for h in hub_query.all()],
        "reliefGaps": [g.to_dict() for g in gap_query.all()],
    }
