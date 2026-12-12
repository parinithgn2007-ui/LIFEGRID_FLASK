from flask import Blueprint, jsonify, request
from flask_jwt_extended import jwt_required

from app.services.resource_service import create_relief_gap, list_relief_gaps
from app.utils.authz import require_roles

radar_bp = Blueprint("radar", __name__, url_prefix="/radar")


@radar_bp.get("/gaps")
@jwt_required()
def get_gaps():
    gaps = list_relief_gaps(district=request.args.get("district"))
    return jsonify(gaps), 200


@radar_bp.post("/gaps")
@require_roles("admin")
def add_gap():
    payload = request.get_json(silent=True) or {}
    created = create_relief_gap(payload)
    return jsonify(created), 201
