
from datetime import datetime, timezone
import math
import random

from app.extensions import db
from app.models import (
    Incident,
    IncidentTimelineEntry,
    MediaAsset,
    Notification,
    ReliefGapZone,
    SupplyHub,
    User,
    VolunteerProfile,
)
from app.models.user import utcnow
from app.services.email_service import (
    send_incident_resolved_email,
    send_incident_status_update_email,
    send_incident_submitted_citizen_email,
    send_incident_verification_email,
    send_new_incident_admin_emails,
    send_volunteer_assignment_email,
    send_volunteer_completion_email,
    send_volunteer_dispatch_update_email,
    send_volunteer_progress_admin_email,
)
from app.services.recognition_service import award_verified_points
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
ALLOWED_LOCATION_SOURCES = {"gps", "map_pin", "manual", "district_centroid"}

DISTRICT_CENTROIDS: dict[str, tuple[float, float]] = {
    "Bengaluru Urban": (12.9716, 77.5946),
    "Kodagu": (12.4244, 75.7382),
    "Dakshina Kannada": (12.9141, 74.8560),
    "Mysuru": (12.2958, 76.6394),
    "Hassan": (13.0033, 76.1004),
    "Udupi": (13.3409, 74.7421),
    "Belagavi": (15.8497, 74.4977),
    "Mumbai Suburban": (19.1136, 72.8697),
    "Chennai": (13.0827, 80.2707),
}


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
    viewer: User | None = None,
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
    return [row.to_dict(viewer=viewer) for row in rows]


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
    country = (payload.get("country") or "India").strip() or "India"
    state = (payload.get("state") or user.state or "India").strip() or "India"
    district = (payload.get("district") or "").strip()
    city_or_town = (payload.get("cityOrTown") or "").strip() or None

    ward_value = (payload.get("ward") or "").strip()
    ward = "" if ward_value.lower() == "locality not specified" else ward_value

    address = (payload.get("address") or "").strip()
    postcode = (payload.get("postcode") or "").strip() or None
    detected_address = (payload.get("detectedAddress") or "").strip() or None

    if len(title) < 5:
        raise ApiError(
            "Incident title must be at least 5 characters.", 400, "validation_error"
        )
    if len(description) < 10:
        raise ApiError(
            "Incident description must be at least 10 characters.",
            400,
            "validation_error",
        )
    if category not in ALLOWED_CATEGORIES:
        raise ApiError("Invalid incident category.", 400, "validation_error")
    if severity not in ALLOWED_SEVERITIES:
        raise ApiError("Invalid incident severity.", 400, "validation_error")
    if not district:
        raise ApiError("District is required.", 400, "validation_error")
    if not address:
        raise ApiError("Address or landmark is required.", 400, "validation_error")

    raw_lat = payload.get("latitude")
    raw_lng = payload.get("longitude")
    has_lat = raw_lat is not None and str(raw_lat).strip() != ""
    has_lng = raw_lng is not None and str(raw_lng).strip() != ""

    if has_lat != has_lng:
        raise ApiError(
            "Both latitude and longitude are required when specifying coordinates.",
            400,
            "validation_error",
        )

    raw_source = (payload.get("locationSource") or "").strip().lower() or None
    if raw_source and raw_source not in ALLOWED_LOCATION_SOURCES:
        raise ApiError(
            f"locationSource must be one of: {', '.join(sorted(ALLOWED_LOCATION_SOURCES))}.",
            400,
            "validation_error",
        )

    if has_lat and has_lng:
        try:
            latitude = float(raw_lat)
            longitude = float(raw_lng)
        except (TypeError, ValueError):
            raise ApiError(
                "Valid numeric latitude and longitude are required.",
                400,
                "validation_error",
            )

        if not (math.isfinite(latitude) and math.isfinite(longitude)):
            raise ApiError(
                "Coordinates must be finite numbers.", 400, "validation_error"
            )
        if not (-90.0 <= latitude <= 90.0) or not (
            -180.0 <= longitude <= 180.0
        ):
            raise ApiError(
                "Coordinates out of valid geographic bounds.",
                400,
                "validation_error",
            )
        location_source = raw_source or "manual"
    else:
        latitude, longitude = DISTRICT_CENTROIDS.get(
            district, (20.5937, 78.9629)
        )
        location_source = "district_centroid"

    raw_gps_lat = payload.get("gpsLatitude")
    raw_gps_lng = payload.get("gpsLongitude")
    gps_latitude: float | None = None
    gps_longitude: float | None = None

    if (
        raw_gps_lat is not None
        and str(raw_gps_lat).strip() != ""
        and raw_gps_lng is not None
        and str(raw_gps_lng).strip() != ""
    ):
        try:
            gps_latitude = float(raw_gps_lat)
            gps_longitude = float(raw_gps_lng)
        except (TypeError, ValueError):
            raise ApiError(
                "gpsLatitude and gpsLongitude must be numeric.",
                400,
                "validation_error",
            )

        if not (
            math.isfinite(gps_latitude)
            and math.isfinite(gps_longitude)
            and -90.0 <= gps_latitude <= 90.0
            and -180.0 <= gps_longitude <= 180.0
        ):
            raise ApiError(
                "GPS coordinates out of valid geographic bounds.",
                400,
                "validation_error",
            )

    raw_accuracy = payload.get("locationAccuracyMeters")
    location_accuracy_meters: float | None = None

    if raw_accuracy is not None and str(raw_accuracy).strip() != "":
        try:
            location_accuracy_meters = float(raw_accuracy)
        except (TypeError, ValueError):
            raise ApiError(
                "locationAccuracyMeters must be numeric.",
                400,
                "validation_error",
            )

        if (
            not math.isfinite(location_accuracy_meters)
            or location_accuracy_meters < 0
            or location_accuracy_meters > 100000
        ):
            raise ApiError(
                "locationAccuracyMeters must be between 0 and 100000.",
                400,
                "validation_error",
            )

    if location_source == "district_centroid":
        location_accuracy_meters = None
        location_captured_at = None
    else:
        raw_captured_at = (payload.get("locationCapturedAt") or "").strip()
        if raw_captured_at:
            try:
                location_captured_at = datetime.fromisoformat(
                    raw_captured_at.replace("Z", "+00:00")
                )
            except ValueError:
                raise ApiError(
                    "locationCapturedAt must be a valid ISO-8601 timestamp.",
                    400,
                    "validation_error",
                )
        else:
            location_captured_at = utcnow()

    try:
        affected_people = int(payload.get("affectedPeople", 1))
    except (TypeError, ValueError):
        raise ApiError(
            "affectedPeople must be an integer.", 400, "validation_error"
        )

    if affected_people < 1:
        raise ApiError(
            "affectedPeople must be at least 1.", 400, "validation_error"
        )

    reported_by = (payload.get("reportedBy") or user.full_name).strip()
    reporter_phone = (payload.get("reporterPhone") or user.phone).strip()

    image_asset_id = (payload.get("imageAssetId") or "").strip() or None
    raw_image_url = (payload.get("imageUrl") or "").strip() or None
    is_sensitive_media = bool(payload.get("isSensitiveMedia", False))
    linked_asset: MediaAsset | None = None

    if image_asset_id:
        linked_asset = db.session.get(MediaAsset, image_asset_id)
        if not linked_asset:
            raise ApiError("Referenced media asset not found.", 404, "not_found")
        if user.role != "admin" and linked_asset.owner_id != user.id:
            raise ApiError(
                "You cannot attach another user's media asset.", 403, "forbidden"
            )
        raw_image_url = linked_asset.secure_url
        if "isSensitiveMedia" not in payload:
            is_sensitive_media = linked_asset.is_sensitive
    elif raw_image_url:
        matched_asset = MediaAsset.query.filter_by(
            secure_url=raw_image_url
        ).first()
        if matched_asset:
            if user.role != "admin" and matched_asset.owner_id != user.id:
                raise ApiError(
                    "You cannot attach another user's media asset.",
                    403,
                    "forbidden",
                )
            linked_asset = matched_asset
            image_asset_id = matched_asset.id
            if "isSensitiveMedia" not in payload:
                is_sensitive_media = matched_asset.is_sensitive
        elif not (
            raw_image_url.startswith("/src/assets/")
            or raw_image_url.startswith("assets/")
        ):
            raise ApiError(
                "Arbitrary external image URLs are not permitted. Upload photos through /api/v1/media/upload.",
                400,
                "validation_error",
            )

    incident = Incident(
        reference_code=_generate_reference_code(),
        title=title,
        description=description,
        kannada_summary=(payload.get("kannadaSummary") or "").strip() or None,
        category=category,
        severity=severity,
        status="reported",
        verification_status="pending",
        country=country,
        state=state,
        district=district,
        city_or_town=city_or_town,
        ward=ward,
        address=address,
        postcode=postcode,
        detected_address=detected_address,
        latitude=latitude,
        longitude=longitude,
        gps_latitude=gps_latitude,
        gps_longitude=gps_longitude,
        location_accuracy_meters=location_accuracy_meters,
        location_source=location_source,
        location_captured_at=location_captured_at,
        reporter_id=user.id,
        reported_by=reported_by,
        reporter_phone=reporter_phone,
        affected_people=affected_people,
        image_url=raw_image_url,
        image_asset_id=image_asset_id,
        is_sensitive_media=is_sensitive_media,
    )

    db.session.add(incident)
    db.session.flush()

    if linked_asset:
        linked_asset.entity_type = "incident"
        linked_asset.entity_id = incident.id
        linked_asset.is_sensitive = is_sensitive_media

    db.session.add(
        IncidentTimelineEntry(
            incident_id=incident.id,
            status="reported",
            actor=reported_by,
            note="Emergency incident report submitted.",
        )
    )

    ward_text = f" ({incident.ward})" if incident.ward else ""
    db.session.add(
        Notification(
            target_role="admin",
            title=f"New {severity.upper()} Incident: {incident.reference_code}",
            message=(
                f"{incident.title} reported in {incident.district}"
                f"{ward_text}. Pending admin verification."
            ),
            category="critical_alert" if severity == "critical" else "system",
            linked_incident_id=incident.id,
            target_page="incidents",
        )
    )

    db.session.commit()

    admins = User.query.filter_by(role="admin", is_active=True).all()
    send_incident_submitted_citizen_email(incident, user)
    send_new_incident_admin_emails(incident, admins)

    return incident.to_dict(viewer=user)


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
            "Verification action must be 'verify' or 'reject'.",
            400,
            "validation_error",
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

    if target_verification == "verified" and incident.status == "reported":
        incident.status = "triaged"

    incident.verification_note = note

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

    if incident.reporter_id:
        reporter = db.session.get(User, incident.reporter_id)
        send_incident_verification_email(incident, reporter)

    return incident.to_dict(viewer=admin_user)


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

    assigned_profile_in_call = None
    assigned_vol_user_in_call = None

    if user.role == "volunteer":
        if assigned_volunteer_id:
            raise ApiError(
                "Only administrators can assign volunteers to incidents.",
                403,
                "forbidden",
            )

        volunteer_profile = VolunteerProfile.query.filter_by(
            user_id=user.id
        ).first()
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
            if (
                volunteer_profile.active_incident_id
                and volunteer_profile.active_incident_id != incident.id
            ):
                raise ApiError(
                    "You already have an active mission assigned. Complete or release it before accepting another.",
                    409,
                    "conflict",
                )

            incident.assigned_volunteer_id = volunteer_profile.id
            incident.assigned_unit_name = (
                f"{volunteer_profile.full_name} · {volunteer_profile.call_sign}"
            )
            volunteer_profile.availability = "on_mission"
            volunteer_profile.active_incident_id = incident.id
            user.availability = "on_mission"
            assigned_profile_in_call = volunteer_profile
            assigned_vol_user_in_call = user

    elif user.role == "admin":
        if assigned_volunteer_id:
            volunteer_profile = db.session.get(
                VolunteerProfile, assigned_volunteer_id
            )
            if not volunteer_profile:
                raise ApiError(
                    "Assigned volunteer profile not found.", 404, "not_found"
                )

            if (
                incident.assigned_volunteer_id
                and incident.assigned_volunteer_id != volunteer_profile.id
            ):
                raise ApiError(
                    "Incident is already assigned to another volunteer unit.",
                    409,
                    "conflict",
                )

            if (
                volunteer_profile.active_incident_id
                and volunteer_profile.active_incident_id != incident.id
            ):
                raise ApiError(
                    "Selected volunteer is already committed to another active mission.",
                    409,
                    "conflict",
                )

            incident.assigned_volunteer_id = volunteer_profile.id
            incident.assigned_unit_name = (
                f"{volunteer_profile.full_name} · {volunteer_profile.call_sign}"
            )
            volunteer_profile.availability = "on_mission"
            volunteer_profile.active_incident_id = incident.id
            assigned_profile_in_call = volunteer_profile

            if volunteer_profile.user_id:
                vol_user = db.session.get(User, volunteer_profile.user_id)
                if vol_user:
                    vol_user.availability = "on_mission"
                    assigned_vol_user_in_call = vol_user
    else:
        raise ApiError(
            "Only volunteers and administrators can update incident status.",
            403,
            "forbidden",
        )

    completion_asset_id = (
        (payload.get("completionImageAssetId") or "").strip() or None
    )

    if completion_asset_id:
        comp_asset = db.session.get(MediaAsset, completion_asset_id)
        if not comp_asset:
            raise ApiError(
                "Completion media asset not found.", 404, "not_found"
            )
        if user.role != "admin" and comp_asset.owner_id != user.id:
            raise ApiError(
                "You cannot attach another user's completion media.",
                403,
                "forbidden",
            )
        comp_asset.entity_type = "incident"
        comp_asset.entity_id = incident.id
        incident.image_asset_id = comp_asset.id
        incident.image_url = comp_asset.secure_url

    was_resolved = incident.status == "resolved"
    incident.status = new_status

    assigned_vol_for_email = None
    assigned_vol_user_for_email = None

    if (
        new_status == "resolved"
        and not was_resolved
        and incident.assigned_volunteer_id
    ):
        vol = db.session.get(
            VolunteerProfile, incident.assigned_volunteer_id
        )
        if vol:
            assigned_vol_for_email = vol
            vol.completed_missions += 1

            if vol.active_incident_id == incident.id:
                vol.active_incident_id = None
                vol.availability = "available"
                vol.stop_live_sharing()

                if vol.user_id:
                    vol_user = db.session.get(User, vol.user_id)
                    if vol_user:
                        vol_user.availability = "available"
                        assigned_vol_user_for_email = vol_user

    timeline_entry = IncidentTimelineEntry(
        incident_id=incident.id,
        status=new_status,
        actor=user.full_name,
        note=note,
    )
    db.session.add(timeline_entry)

    if incident.reporter_id and incident.reporter_id != user.id:
        db.session.add(
            Notification(
                user_id=incident.reporter_id,
                title=f"{incident.reference_code} updated to {new_status.replace('_', ' ').title()}",
                message=note,
                category=(
                    "dispatch"
                    if new_status in {"dispatched", "in_progress"}
                    else "system"
                ),
                linked_incident_id=incident.id,
                target_page="incidents",
            )
        )

    if user.role == "volunteer":
        db.session.add(
            Notification(
                target_role="admin",
                title=f"Responder Update: {incident.reference_code} ({new_status.replace('_', ' ').title()})",
                message=f"{user.full_name}: {note}",
                category="dispatch",
                linked_incident_id=incident.id,
                target_page="incidents",
            )
        )

    if (
        user.role == "admin"
        and incident.assigned_volunteer_id
        and not assigned_vol_user_in_call
        and not (new_status == "resolved" and not was_resolved)
    ):
        assigned_vol = db.session.get(VolunteerProfile, incident.assigned_volunteer_id)
        if assigned_vol and assigned_vol.user_id:
            vol_user = db.session.get(User, assigned_vol.user_id)
            if vol_user and vol_user.is_active and vol_user.id != user.id:
                db.session.add(
                    Notification(
                        user_id=vol_user.id,
                        title=f"Dispatch Update: {incident.reference_code} ({new_status.replace('_', ' ').title()})",
                        message=note,
                        category="dispatch",
                        linked_incident_id=incident.id,
                        target_page="volunteer",
                    )
                )

    db.session.commit()

    if assigned_profile_in_call and assigned_vol_user_in_call:
        send_volunteer_assignment_email(
            incident, assigned_profile_in_call, assigned_vol_user_in_call
        )
    elif (
        user.role == "admin"
        and incident.assigned_volunteer_id
        and not (new_status == "resolved" and not was_resolved)
    ):
        assigned_vol = db.session.get(VolunteerProfile, incident.assigned_volunteer_id)
        if assigned_vol and assigned_vol.user_id:
            vol_user = db.session.get(User, assigned_vol.user_id)
            if vol_user and vol_user.id != user.id:
                send_volunteer_dispatch_update_email(
                    incident,
                    assigned_vol,
                    vol_user,
                    note=note,
                    timeline_entry_id=timeline_entry.id,
                )

    if user.role == "volunteer":
        vol_profile = VolunteerProfile.query.filter_by(
            user_id=user.id
        ).first()
        admins = User.query.filter_by(role="admin", is_active=True).all()
        send_volunteer_progress_admin_email(
            incident,
            vol_profile,
            admins,
            note=note,
            timeline_entry_id=timeline_entry.id,
        )

    if (
        new_status == "resolved"
        and not was_resolved
        and assigned_vol_for_email
        and assigned_vol_user_for_email
    ):
        send_volunteer_completion_email(
            incident, assigned_vol_for_email, assigned_vol_user_for_email
        )
        award_verified_points(
            user_id=assigned_vol_user_for_email.id,
            volunteer_id=assigned_vol_for_email.id,
            source_type="incident_resolved",
            source_id=incident.id,
            points_delta=50,
            reason=f"Resolved incident {incident.reference_code}",
        )

        if completion_asset_id:
            award_verified_points(
                user_id=assigned_vol_user_for_email.id,
                volunteer_id=assigned_vol_for_email.id,
                source_type="completion_evidence",
                source_id=incident.id,
                points_delta=20,
                reason=f"Submitted verified completion photo for {incident.reference_code}",
            )

    if incident.reporter_id and incident.reporter_id != user.id:
        reporter = db.session.get(User, incident.reporter_id)
        if new_status == "resolved" and not was_resolved:
            send_incident_resolved_email(incident, reporter, note=note)
        else:
            send_incident_status_update_email(
                incident,
                reporter,
                note=note,
                timeline_entry_id=timeline_entry.id,
            )

    return incident.to_dict(viewer=user)


def get_incident_timeline(incident_id: str) -> list[dict]:
    incident = get_incident_by_id(incident_id)
    return [entry.to_dict() for entry in incident.timeline]


def get_incident_map_data(
    district: str | None = None,
    status: str | None = None,
    viewer: User | None = None,
) -> dict:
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
        "incidents": [
            i.to_dict(viewer=viewer)
            for i in inc_query.order_by(Incident.reported_at.desc()).all()
        ],
        "volunteers": [v.to_dict(viewer=viewer) for v in vol_query.all()],
        "supplyHubs": [h.to_dict() for h in hub_query.all()],
        "reliefGaps": [g.to_dict() for g in gap_query.all()],
    }
