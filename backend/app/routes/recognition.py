from flask import Blueprint, jsonify, request
from flask_jwt_extended import jwt_required

from app.services.recognition_service import (
    admin_manual_award,
    admin_moderate_appreciation,
    admin_moderate_badge,
    admin_revoke_transaction,
    get_eligible_appreciation_targets,
    get_recognition_leaderboard,
    get_recognition_summary,
    list_all_recognition_for_admin,
    submit_appreciation,
)
from app.utils.authz import get_current_user, require_roles

recognition_bp = Blueprint("recognition", __name__, url_prefix="/recognition")


@recognition_bp.get("/summary")
@jwt_required()
def recognition_summary():
    user = get_current_user()
    return jsonify(get_recognition_summary(user)), 200


@recognition_bp.get("/leaderboard")
@jwt_required()
def recognition_leaderboard():
    get_current_user()
    return jsonify(get_recognition_leaderboard()), 200


@recognition_bp.get("/eligible-targets")
@jwt_required()
def recognition_eligible_targets():
    user = get_current_user()
    return jsonify(get_eligible_appreciation_targets(user)), 200


@recognition_bp.post("/appreciate")
@jwt_required()
def appreciate_volunteer():
    user = get_current_user()
    payload = request.get_json(silent=True) or {}
    created = submit_appreciation(user, payload)
    return jsonify(created), 201


@recognition_bp.get("/admin/audit")
@require_roles("admin")
def admin_recognition_audit():
    get_current_user()
    return jsonify(list_all_recognition_for_admin()), 200


@recognition_bp.post("/admin/award")
@require_roles("admin")
def admin_award():
    admin_user = get_current_user()
    payload = request.get_json(silent=True) or {}
    tx = admin_manual_award(admin_user, payload)
    return jsonify(tx), 201


@recognition_bp.patch("/admin/ledger/<tx_id>/revoke")
@require_roles("admin")
def admin_revoke(tx_id: str):
    admin_user = get_current_user()
    payload = request.get_json(silent=True) or {}
    updated = admin_revoke_transaction(admin_user, tx_id, payload)
    return jsonify(updated), 200


@recognition_bp.patch("/admin/appreciations/<app_id>/moderate")
@require_roles("admin")
def moderate_appreciation(app_id: str):
    admin_user = get_current_user()
    payload = request.get_json(silent=True) or {}
    updated = admin_moderate_appreciation(admin_user, app_id, payload)
    return jsonify(updated), 200


@recognition_bp.patch("/admin/badges/<badge_id>")
@require_roles("admin")
def moderate_badge(badge_id: str):
    admin_user = get_current_user()
    payload = request.get_json(silent=True) or {}
    updated = admin_moderate_badge(admin_user, badge_id, payload)
    return jsonify(updated), 200
