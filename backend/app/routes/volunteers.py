from flask import Blueprint, jsonify, request
from flask_jwt_extended import jwt_required

from app.services.volunteer_service import (
    assign_volunteer_to_incident,
    get_volunteer_by_user,
    list_volunteers,
    update_volunteer_availability,
    upsert_my_volunteer_profile,
)
from app.utils.authz import get_current_user, require_roles

volunteers_bp = Blueprint("volunteers", __name__, url_prefix="/volunteers")


@volunteers_bp.get("")
@jwt_required()
def get_volunteers():
    volunteers = list_volunteers(
        district=request.args.get("district"),
        availability=request.args.get("availability"),
    )
    return jsonify(volunteers), 200


@volunteers_bp.get("/me")
@require_roles("volunteer", "admin")
def get_my_volunteer_profile():
    user = get_current_user()
    profile = get_volunteer_by_user(user)
    return jsonify(profile.to_dict()), 200


@volunteers_bp.patch("/me")
@require_roles("volunteer", "admin")
def patch_my_volunteer_profile():
    user = get_current_user()
    payload = request.get_json(silent=True) or {}
    updated = upsert_my_volunteer_profile(user, payload)
    return jsonify(updated), 200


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
