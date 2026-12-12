from flask import Blueprint, jsonify, request
from flask_jwt_extended import jwt_required

from app.services.incident_service import (
    create_incident,
    get_incident_by_id,
    get_incident_map_data,
    get_incident_timeline,
    list_incidents,
    update_incident_status,
    verify_incident,
)
from app.utils.authz import get_current_user, require_roles

incidents_bp = Blueprint("incidents", __name__, url_prefix="/incidents")


@incidents_bp.get("")
@jwt_required()
def list_all_incidents():
    viewer = get_current_user()
    incidents = list_incidents(
        district=request.args.get("district"),
        status=request.args.get("status"),
        verification_status=request.args.get("verificationStatus"),
        category=request.args.get("category"),
        severity=request.args.get("severity"),
        viewer=viewer,
    )
    return jsonify(incidents), 200


@incidents_bp.get("/map")
@jwt_required()
def get_map_layers():
    viewer = get_current_user()
    data = get_incident_map_data(
        district=request.args.get("district"),
        status=request.args.get("status"),
        viewer=viewer,
    )
    return jsonify(data), 200


@incidents_bp.get("/<incident_id>")
@jwt_required()
def get_single_incident(incident_id: str):
    viewer = get_current_user()
    incident = get_incident_by_id(incident_id)
    return jsonify(incident.to_dict(viewer=viewer)), 200


@incidents_bp.post("")
@jwt_required()
def submit_incident():
    user = get_current_user()
    payload = request.get_json(silent=True) or {}
    created = create_incident(user, payload)
    return jsonify(created), 201


@incidents_bp.patch("/<incident_id>/verify")
@require_roles("admin")
def admin_verify_incident(incident_id: str):
    admin_user = get_current_user()
    payload = request.get_json(silent=True) or {}
    updated = verify_incident(admin_user, incident_id, payload)
    return jsonify(updated), 200


@incidents_bp.patch("/<incident_id>/status")
@require_roles("volunteer", "admin")
def change_incident_status(incident_id: str):
    user = get_current_user()
    payload = request.get_json(silent=True) or {}
    updated = update_incident_status(user, incident_id, payload)
    return jsonify(updated), 200


@incidents_bp.get("/<incident_id>/timeline")
@jwt_required()
def incident_timeline(incident_id: str):
    entries = get_incident_timeline(incident_id)
    return jsonify(entries), 200
