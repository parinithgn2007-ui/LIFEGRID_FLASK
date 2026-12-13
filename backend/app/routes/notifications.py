from flask import Blueprint, jsonify, request
from flask_jwt_extended import jwt_required

from app.models import EmailDeliveryLog
from app.services.notification_service import (
    list_notifications_for_user,
    mark_all_notifications_read,
    mark_notification_read,
)
from app.utils.authz import get_current_user, require_roles

notifications_bp = Blueprint("notifications", __name__, url_prefix="/notifications")


@notifications_bp.get("")
@jwt_required()
def get_notifications():
    user = get_current_user()
    items = list_notifications_for_user(user, category=request.args.get("category"))
    return jsonify(items), 200


@notifications_bp.patch("/<notification_id>/read")
@jwt_required()
def read_single_notification(notification_id: str):
    user = get_current_user()
    updated = mark_notification_read(user, notification_id)
    return jsonify(updated), 200


@notifications_bp.patch("/read-all")
@jwt_required()
def read_all_notifications():
    user = get_current_user()
    result = mark_all_notifications_read(user)
    return jsonify(result), 200


@notifications_bp.get("/email-logs")
@require_roles("admin")
def get_email_delivery_logs():
    get_current_user()
    logs = (
        EmailDeliveryLog.query.order_by(EmailDeliveryLog.created_at.desc())
        .limit(50)
        .all()
    )
    return jsonify([row.to_dict() for row in logs]), 200
