from flask import Blueprint, jsonify, request
from flask_jwt_extended import jwt_required

from app.services.volunteer_service import (
    accept_volunteer_call,
    assign_volunteer_to_incident,
    create_volunteer_call,
    get_volunteer_by_user,
    list_volunteers,
    start_live_location_sharing,
    stop_live_location_sharing,
    update_live_location,
    update_volunteer_availability,
    upsert_my_volunteer_profile,
)
from app.utils.authz import get_current_user, require_roles

volunteers_bp = Blueprint("volunteers", __name__, url_prefix="/volunteers")


@volunteers_bp.get("")
@jwt_required()
def get_volunteers():
    viewer = get_current_user()
    volunteers = list_volunteers(
        district=request.args.get("district"),
        availability=request.args.get("availability"),
        viewer=viewer,
    )
    return jsonify(volunteers), 200


@volunteers_bp.get("/me")
@require_roles("volunteer", "admin")
def get_my_volunteer_profile():
    user = get_current_user()
    profile = get_volunteer_by_user(user)
    return jsonify(profile.to_dict(viewer=user)), 200


@volunteers_bp.patch("/me")
@require_roles("volunteer", "admin")
def patch_my_volunteer_profile():
    user = get_current_user()
    payload = request.get_json(silent=True) or {}
    updated = upsert_my_volunteer_profile(user, payload)
    return jsonify(updated), 200


@volunteers_bp.post("/me/live-location/start")
@require_roles("volunteer", "admin")
def start_my_live_location():
    user = get_current_user()
    payload = request.get_json(silent=True) or {}
    updated = start_live_location_sharing(user, payload)
    return jsonify(updated), 200


@volunteers_bp.patch("/me/live-location")
@require_roles("volunteer", "admin")
def update_my_live_location():
    user = get_current_user()
    payload = request.get_json(silent=True) or {}
    updated = update_live_location(user, payload)
    return jsonify(updated), 200


@volunteers_bp.post("/me/live-location/stop")
@require_roles("volunteer", "admin")
def stop_my_live_location():
    user = get_current_user()
    updated = stop_live_location_sharing(user)
    return jsonify(updated), 200


@volunteers_bp.post("/incidents/<incident_id>/call")
@require_roles("admin")
def open_incident_volunteer_call(incident_id: str):
    admin_user = get_current_user()
    payload = request.get_json(silent=True) or {}
    result = create_volunteer_call(
        admin_user, incident_id, payload.get("requiredVolunteers")
    )
    return jsonify(result), 201


@volunteers_bp.post("/me/incidents/<incident_id>/accept")
@require_roles("volunteer")
def accept_incident_volunteer_call(incident_id: str):
    volunteer_user = get_current_user()
    result = accept_volunteer_call(volunteer_user, incident_id)
    return jsonify(result), 200


@volunteers_bp.post("/<volunteer_id>/assign")
@require_roles("admin")
def assign_volunteer(volunteer_id: str):
    admin_user = get_current_user()
    payload = request.get_json(silent=True) or {}
    result = assign_volunteer_to_incident(
        admin_user, volunteer_id, (payload.get("incidentId") or "").strip()
    )
    return jsonify(result), 200


@volunteers_bp.patch("/<volunteer_id>/availability")
@require_roles("volunteer", "admin")
def patch_availability(volunteer_id: str):
    user = get_current_user()
    payload = request.get_json(silent=True) or {}
    updated = update_volunteer_availability(
        user, volunteer_id, (payload.get("availability") or "").strip()
    )
    return jsonify(updated), 200
