from flask import Blueprint, jsonify, request
from flask_jwt_extended import jwt_required

from app.services.location_service import (
    get_india_administrative_units,
    reverse_geocode_coordinates,
)
from app.utils.authz import get_current_user
from app.utils.errors import ApiError

location_bp = Blueprint("location", __name__, url_prefix="/location")


@location_bp.get("/admin-units")
@jwt_required()
def india_admin_units():
    get_current_user()
    return jsonify(get_india_administrative_units()), 200


@location_bp.get("/reverse-geocode")
@jwt_required()
def reverse_geocode():
    get_current_user()
    try:
        lat = float(request.args.get("lat", ""))
        lng = float(request.args.get("lng", ""))
    except (TypeError, ValueError):
        raise ApiError("Query parameters lat and lng must be valid numbers.", 400, "validation_error")

    result = reverse_geocode_coordinates(lat, lng)
    return jsonify(result), 200
