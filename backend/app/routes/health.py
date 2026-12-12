from flask import Blueprint, jsonify

from app.services.health_service import get_health_status

health_bp = Blueprint("health", __name__)


@health_bp.get("/health")
def health_check():
    payload, status_code = get_health_status()
    return jsonify(payload), status_code
