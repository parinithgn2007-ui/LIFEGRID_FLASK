from flask import Blueprint, jsonify, request
from flask_jwt_extended import jwt_required

from app.services.auth_service import (
    admin_update_user,
    authenticate_user,
    list_users_for_admin,
    register_user,
    update_user_profile,
)
from app.utils.authz import get_current_user, require_roles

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


@auth_bp.get("/users")
@require_roles("admin")
def admin_list_users():
    get_current_user()
    users = list_users_for_admin(role_filter=request.args.get("role"))
    return jsonify(users), 200


@auth_bp.patch("/users/<user_id>")
@require_roles("admin")
def admin_patch_user(user_id: str):
    admin_user = get_current_user()
    payload = request.get_json(silent=True) or {}
    updated = admin_update_user(admin_user, user_id, payload)
    return jsonify(updated), 200
