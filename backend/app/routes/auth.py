from flask import Blueprint, jsonify, request
from flask_jwt_extended import jwt_required

from app.services.auth_service import authenticate_user, register_user, update_user_profile
from app.utils.authz import get_current_user

auth_bp = Blueprint("auth", __name__, url_prefix="/auth")


@auth_bp.post("/register")
def register():
    payload = request.get_json(silent=True) or {}
    result = register_user(payload)
    return jsonify(result), 201


@auth_bp.post("/login")
def login():
    payload = request.get_json(silent=True) or {}
    result = authenticate_user(payload)
    return jsonify(result), 200


@auth_bp.get("/me")
@jwt_required()
def get_me():
    user = get_current_user()
    return jsonify(user.to_dict()), 200


@auth_bp.patch("/me")
@jwt_required()
def patch_me():
    user = get_current_user()
    payload = request.get_json(silent=True) or {}
    updated = update_user_profile(user, payload)
    return jsonify(updated), 200
