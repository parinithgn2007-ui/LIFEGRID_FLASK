from flask import Blueprint, jsonify, request
from flask_jwt_extended import jwt_required

from app.services.story_service import (
    add_story_comment,
    create_story,
    delete_story,
    list_stories,
    moderate_story,
    moderate_story_comment,
    report_story,
    toggle_story_like,
)
from app.utils.authz import get_current_user, require_roles

stories_bp = Blueprint("stories", __name__, url_prefix="/stories")


@stories_bp.get("")
@jwt_required()
def get_stories():
    viewer = get_current_user()
    page = request.args.get("page", default=1, type=int) or 1
    per_page = request.args.get("perPage", default=9, type=int) or 9
    flagged_only = (request.args.get("flaggedOnly") or "").strip().lower() in {"1", "true", "yes"}
    result = list_stories(
        viewer=viewer,
        page=page,
        per_page=per_page,
        district=request.args.get("district"),
        status_filter=request.args.get("status"),
        flagged_only=flagged_only,
    )
    return jsonify(result), 200


@stories_bp.post("")
@jwt_required()
def submit_story():
    user = get_current_user()
    payload = request.get_json(silent=True) or {}
    created = create_story(user, payload)
    return jsonify(created), 201


@stories_bp.post("/<story_id>/like")
@jwt_required()
def like_story(story_id: str):
    user = get_current_user()
    updated = toggle_story_like(user, story_id)
    return jsonify(updated), 200


@stories_bp.post("/<story_id>/comments")
@jwt_required()
def comment_story(story_id: str):
    user = get_current_user()
    payload = request.get_json(silent=True) or {}
    updated = add_story_comment(user, story_id, payload)
    return jsonify(updated), 201


@stories_bp.post("/<story_id>/report")
@jwt_required()
def flag_story(story_id: str):
    user = get_current_user()
    payload = request.get_json(silent=True) or {}
    updated = report_story(user, story_id, payload)
    return jsonify(updated), 200


@stories_bp.patch("/<story_id>/moderate")
@require_roles("admin")
def admin_moderate_story(story_id: str):
    admin_user = get_current_user()
    payload = request.get_json(silent=True) or {}
    updated = moderate_story(admin_user, story_id, payload)
    return jsonify(updated), 200


@stories_bp.patch("/comments/<comment_id>/moderate")
@require_roles("admin")
def admin_moderate_comment(comment_id: str):
    admin_user = get_current_user()
    payload = request.get_json(silent=True) or {}
    updated = moderate_story_comment(admin_user, comment_id, payload)
    return jsonify(updated), 200


@stories_bp.delete("/<story_id>")
@jwt_required()
def remove_story(story_id: str):
    user = get_current_user()
    result = delete_story(user, story_id)
    return jsonify(result), 200
