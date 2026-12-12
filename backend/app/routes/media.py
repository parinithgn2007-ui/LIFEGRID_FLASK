from flask import Blueprint, jsonify, request
from flask_jwt_extended import jwt_required

from app.services.media_service import (
    delete_media_asset,
    get_media_asset,
    list_media_assets,
    replace_media_asset,
    upload_media_asset,
)
from app.utils.authz import get_current_user

media_bp = Blueprint("media", __name__, url_prefix="/media")


def _parse_bool(raw: str | None, default: bool | None = False) -> bool | None:
    if raw is None:
        return default
    return raw.strip().lower() in {"1", "true", "yes", "on"}


@media_bp.get("")
@jwt_required()
def list_media():
    user = get_current_user()
    items = list_media_assets(
        user,
        category=request.args.get("category"),
        entity_type=request.args.get("entityType"),
        entity_id=request.args.get("entityId"),
    )
    return jsonify(items), 200


@media_bp.get("/<asset_id>")
@jwt_required()
def get_media(asset_id: str):
    user = get_current_user()
    return jsonify(get_media_asset(user, asset_id)), 200


@media_bp.post("/upload")
@jwt_required()
def upload_media():
    user = get_current_user()
    file_obj = request.files.get("image")
    category = request.form.get("category") or "other-uploads"
    entity_type = request.form.get("entityType")
    entity_id = request.form.get("entityId")
    is_sensitive = bool(_parse_bool(request.form.get("isSensitive"), default=False))

    asset = upload_media_asset(
        user,
        file_obj,
        category=category,
        entity_type=entity_type,
        entity_id=entity_id,
        is_sensitive=is_sensitive,
    )
    return jsonify(asset), 201


@media_bp.put("/<asset_id>")
@jwt_required()
def replace_media(asset_id: str):
    user = get_current_user()
    file_obj = request.files.get("image")
    is_sensitive = _parse_bool(request.form.get("isSensitive"), default=None)
    updated = replace_media_asset(user, asset_id, file_obj, is_sensitive=is_sensitive)
    return jsonify(updated), 200


@media_bp.delete("/<asset_id>")
@jwt_required()
def delete_media(asset_id: str):
    user = get_current_user()
    result = delete_media_asset(user, asset_id)
    return jsonify(result), 200
