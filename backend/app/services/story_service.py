from datetime import datetime, timezone
import re

from sqlalchemy import desc

from app.extensions import db
from app.models import (
    CommunityStory,
    Incident,
    MediaAsset,
    Notification,
    StoryComment,
    StoryLike,
    StoryReport,
    User,
    VolunteerProfile,
)
from app.services.email_service import send_story_comment_email, send_story_like_email
from app.services.recognition_service import award_verified_points
from app.utils.errors import ApiError

ALLOWED_MODERATION_STATUSES = {"pending", "approved", "rejected"}


def _sanitize(raw: str) -> str:
    cleaned = re.sub(r"<[^>]*>", "", raw or "")
    cleaned = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]", "", cleaned)
    return cleaned.strip()


def list_stories(
    *,
    viewer: User,
    page: int = 1,
    per_page: int = 9,
    district: str | None = None,
    status_filter: str | None = None,
    flagged_only: bool = False,
) -> dict:
    clean_page = max(1, page)
    clean_per_page = min(24, max(1, per_page))

    query = CommunityStory.query

    if viewer.role == "admin":
        if status_filter and status_filter in ALLOWED_MODERATION_STATUSES:
            query = query.filter(CommunityStory.moderation_status == status_filter)
        if flagged_only:
            query = query.filter(
                CommunityStory.reports.any(StoryReport.status == "open")
            )
    else:
        if status_filter == "mine":
            query = query.filter(CommunityStory.author_id == viewer.id)
        else:
            query = query.filter(
                (CommunityStory.moderation_status == "approved")
                | (CommunityStory.author_id == viewer.id)
            )

    if district and district.strip().lower() not in {"all", "all districts"}:
        query = query.filter(CommunityStory.district == district.strip())

    total = query.count()
    items = (
        query.order_by(desc(CommunityStory.created_at))
        .offset((clean_page - 1) * clean_per_page)
        .limit(clean_per_page)
        .all()
    )
    total_pages = max(1, (total + clean_per_page - 1) // clean_per_page)

    return {
        "items": [item.to_dict(viewer=viewer) for item in items],
        "page": clean_page,
        "perPage": clean_per_page,
        "total": total,
        "totalPages": total_pages,
    }


def create_story(user: User, payload: dict) -> dict:
    if not isinstance(payload, dict):
        raise ApiError("Request body must be JSON.", 400, "invalid_payload")

    caption = _sanitize(payload.get("caption") or "")
    description = _sanitize(payload.get("description") or "")
    district = _sanitize(payload.get("district") or user.district or "")
    incident_id = (payload.get("incidentId") or "").strip() or None
    photo_asset_id = (payload.get("photoAssetId") or "").strip() or None
    raw_photo_url = (payload.get("photoUrl") or "").strip() or None
    consent_confirmed = bool(payload.get("consentConfirmed"))

    if len(caption) < 5 or len(caption) > 180:
        raise ApiError(
            "Story caption must be between 5 and 180 characters.", 400, "validation_error"
        )
    if len(description) < 12:
        raise ApiError(
            "Story description must be at least 12 characters.", 400, "validation_error"
        )
    if not district:
        raise ApiError("District is required.", 400, "validation_error")
    if not consent_confirmed:
        raise ApiError(
            "You must confirm consent and privacy guidelines before publishing a story.",
            400,
            "validation_error",
        )

    incident_reference = None
    if incident_id:
        inc = db.session.get(Incident, incident_id)
        if not inc:
            raise ApiError("Referenced incident not found.", 404, "not_found")
        if inc.is_sensitive_media:
            raise ApiError(
                "Sensitive incidents cannot be published to the community feed.",
                403,
                "forbidden",
            )
        incident_reference = inc.reference_code

    linked_asset = None
    if photo_asset_id:
        linked_asset = db.session.get(MediaAsset, photo_asset_id)
        if not linked_asset:
            raise ApiError("Uploaded story image asset not found.", 404, "not_found")
        if user.role != "admin" and linked_asset.owner_id != user.id:
            raise ApiError("You cannot attach another user's uploaded media.", 403, "forbidden")
        if linked_asset.is_sensitive:
            raise ApiError(
                "Sensitive media cannot be published on the public community feed.",
                403,
                "forbidden",
            )
        raw_photo_url = linked_asset.secure_url
    elif raw_photo_url:
        matched_asset = MediaAsset.query.filter_by(secure_url=raw_photo_url).first()
        if matched_asset:
            if user.role != "admin" and matched_asset.owner_id != user.id:
                raise ApiError("You cannot attach another user's uploaded media.", 403, "forbidden")
            if matched_asset.is_sensitive:
                raise ApiError(
                    "Sensitive media cannot be published on the public community feed.",
                    403,
                    "forbidden",
                )
            linked_asset = matched_asset
            photo_asset_id = matched_asset.id
        elif not (
            raw_photo_url.startswith("/src/assets/") or raw_photo_url.startswith("assets/")
        ):
            raise ApiError(
                "Upload story images through /api/v1/media/upload instead of arbitrary external URLs.",
                400,
                "validation_error",
            )
    else:
        raise ApiError("A story photograph is required.", 400, "validation_error")

    initial_status = "approved" if user.role == "admin" else "pending"
    story = CommunityStory(
        author_id=user.id,
        author_name=user.full_name,
        author_role=user.role,
        incident_id=incident_id,
        incident_reference=incident_reference,
        district=district,
        caption=caption,
        description=description,
        photo_url=raw_photo_url,
        photo_asset_id=photo_asset_id,
        consent_confirmed=True,
        moderation_status=initial_status,
        moderated_by_id=user.id if user.role == "admin" else None,
        moderated_at=datetime.now(timezone.utc) if user.role == "admin" else None,
        moderation_note="Published by administrator." if user.role == "admin" else None,
    )
    db.session.add(story)
    db.session.flush()

    if linked_asset:
        linked_asset.entity_type = "story"
        linked_asset.entity_id = story.id
        linked_asset.is_sensitive = False

    if initial_status == "pending":
        db.session.add(
            Notification(
                target_role="admin",
                title="Community Story Awaiting Moderation",
                message=f"{user.full_name} ({user.role}) submitted '{caption}' in {district}.",
                category="system",
                linked_incident_id=incident_id,
                target_page="stories",
            )
        )

    db.session.commit()
    return story.to_dict(viewer=user)


def toggle_story_like(user: User, story_id: str) -> dict:
    story = db.session.get(CommunityStory, story_id)
    if not story:
        raise ApiError("Community story not found.", 404, "not_found")
    if story.moderation_status != "approved":
        raise ApiError("Only approved stories can be liked.", 400, "invalid_state")

    existing = StoryLike.query.filter_by(story_id=story.id, user_id=user.id).first()
    added_like = False
    if existing:
        db.session.delete(existing)
    else:
        db.session.add(StoryLike(story_id=story.id, user_id=user.id))
        added_like = True
        if story.author_id != user.id:
            db.session.add(
                Notification(
                    user_id=story.author_id,
                    title="Community Story Liked",
                    message=f"{user.full_name} liked your story '{story.caption}'.",
                    category="system",
                    target_page="stories",
                )
            )
    db.session.commit()
    if added_like and story.author_id != user.id:
        author = db.session.get(User, story.author_id)
        send_story_like_email(
            story_id=story.id,
            story_caption=story.caption,
            liker_id=user.id,
            liker_name=user.full_name,
            author=author,
        )
    db.session.refresh(story)
    return story.to_dict(viewer=user)


def add_story_comment(user: User, story_id: str, payload: dict) -> dict:
    if not isinstance(payload, dict):
        raise ApiError("Request body must be JSON.", 400, "invalid_payload")

    story = db.session.get(CommunityStory, story_id)
    if not story:
        raise ApiError("Community story not found.", 404, "not_found")
    if story.moderation_status != "approved":
        raise ApiError("Only approved stories allow comments.", 400, "invalid_state")

    content = _sanitize(payload.get("content") or "")
    if len(content) < 2 or len(content) > 500:
        raise ApiError(
            "Comment must be between 2 and 500 characters.", 400, "validation_error"
        )

    parent_comment_id = (payload.get("parentCommentId") or "").strip() or None
    parent_comment: StoryComment | None = None
    if parent_comment_id:
        parent_comment = db.session.get(StoryComment, parent_comment_id)
        if not parent_comment or parent_comment.story_id != story.id:
            raise ApiError("Parent comment not found on this story.", 404, "not_found")

    comment = StoryComment(
        story_id=story.id,
        user_id=user.id,
        parent_comment_id=parent_comment_id,
        author_name=user.full_name,
        author_role=user.role,
        content=content,
    )
    db.session.add(comment)
    db.session.flush()

    notified_ids: set[str] = set()
    if story.author_id != user.id:
        db.session.add(
            Notification(
                user_id=story.author_id,
                title=f"New Comment on '{story.caption[:40]}'",
                message=f"{user.full_name}: {content[:120]}",
                category="system",
                target_page="stories",
            )
        )
        notified_ids.add(story.author_id)

    if parent_comment and parent_comment.user_id not in {user.id, *notified_ids}:
        db.session.add(
            Notification(
                user_id=parent_comment.user_id,
                title=f"{user.full_name} replied to your comment",
                message=content[:120],
                category="system",
                target_page="stories",
            )
        )
        notified_ids.add(parent_comment.user_id)

    db.session.commit()

    if story.author_id != user.id:
        author = db.session.get(User, story.author_id)
        send_story_comment_email(
            story_id=story.id,
            comment_id=comment.id,
            story_caption=story.caption,
            commenter_name=user.full_name,
            comment_preview=content,
            recipient=author,
            is_reply=False,
        )
    if parent_comment and parent_comment.user_id not in {user.id, story.author_id}:
        parent_author = db.session.get(User, parent_comment.user_id)
        send_story_comment_email(
            story_id=story.id,
            comment_id=comment.id,
            story_caption=story.caption,
            commenter_name=user.full_name,
            comment_preview=content,
            recipient=parent_author,
            is_reply=True,
        )

    db.session.refresh(story)
    return story.to_dict(viewer=user)


def moderate_story_comment(admin_user: User, comment_id: str, payload: dict) -> dict:
    if not isinstance(payload, dict):
        raise ApiError("Request body must be JSON.", 400, "invalid_payload")

    comment = db.session.get(StoryComment, comment_id)
    if not comment:
        raise ApiError("Comment not found.", 404, "not_found")

    action = (payload.get("action") or "").strip().lower()
    reason = _sanitize(payload.get("reason") or "")
    if action == "hide":
        comment.is_hidden = True
        comment.moderation_reason = reason or f"Hidden by moderator {admin_user.full_name}."
    elif action == "restore":
        comment.is_hidden = False
        comment.moderation_reason = reason or None
    else:
        raise ApiError("Action must be 'hide' or 'restore'.", 400, "validation_error")

    db.session.commit()
    story = db.session.get(CommunityStory, comment.story_id)
    return story.to_dict(viewer=admin_user) if story else comment.to_dict()


def report_story(user: User, story_id: str, payload: dict) -> dict:
    if not isinstance(payload, dict):
        raise ApiError("Request body must be JSON.", 400, "invalid_payload")

    story = db.session.get(CommunityStory, story_id)
    if not story:
        raise ApiError("Community story not found.", 404, "not_found")
    if story.moderation_status != "approved":
        raise ApiError("Only published stories can be reported.", 400, "invalid_state")

    reason = (payload.get("reason") or "").strip()
    if len(reason) < 5 or len(reason) > 255:
        raise ApiError(
            "Please provide a clear report reason (5-255 characters).",
            400,
            "validation_error",
        )

    existing = StoryReport.query.filter_by(story_id=story.id, reporter_id=user.id).first()
    if existing:
        raise ApiError("You have already reported this story.", 409, "conflict")

    db.session.add(
        StoryReport(
            story_id=story.id,
            reporter_id=user.id,
            reason=reason,
            status="open",
        )
    )
    db.session.add(
        Notification(
            target_role="admin",
            title="Flagged Community Story",
            message=f"Story '{story.caption}' reported for review: {reason}",
            category="system",
            target_page="stories",
        )
    )
    db.session.commit()
    db.session.refresh(story)
    return story.to_dict(viewer=user)


def moderate_story(admin_user: User, story_id: str, payload: dict) -> dict:
    if not isinstance(payload, dict):
        raise ApiError("Request body must be JSON.", 400, "invalid_payload")

    story = db.session.get(CommunityStory, story_id)
    if not story:
        raise ApiError("Community story not found.", 404, "not_found")

    action = (payload.get("action") or "").strip().lower()
    note = (payload.get("note") or "").strip()

    if action == "approve":
        story.moderation_status = "approved"
        story.moderation_note = note or "Approved for public community feed."
    elif action == "reject":
        story.moderation_status = "rejected"
        story.moderation_note = note or "Rejected by community moderator."
    elif action == "dismiss_reports":
        for rep in story.reports:
            if rep.status == "open":
                rep.status = "dismissed"
        story.moderation_note = note or "Reports reviewed and dismissed."
    else:
        raise ApiError(
            "Moderation action must be 'approve', 'reject', or 'dismiss_reports'.",
            400,
            "validation_error",
        )

    if action in {"approve", "reject"}:
        for rep in story.reports:
            if rep.status == "open":
                rep.status = "reviewed"

    story.moderated_by_id = admin_user.id
    story.moderated_at = datetime.now(timezone.utc)

    if story.author_id != admin_user.id and action in {"approve", "reject"}:
        db.session.add(
            Notification(
                user_id=story.author_id,
                title=f"Community Story {story.moderation_status.capitalize()}",
                message=f"Your story '{story.caption}' was {story.moderation_status}. {story.moderation_note}",
                category="system",
                target_page="stories",
            )
        )

    db.session.commit()

    if action == "approve":
        vol = VolunteerProfile.query.filter_by(user_id=story.author_id).first()
        award_verified_points(
            user_id=story.author_id,
            volunteer_id=vol.id if vol else None,
            source_type="approved_story",
            source_id=story.id,
            points_delta=20,
            reason=f"Approved community story: {story.caption[:80]}",
            awarded_by_id=admin_user.id,
        )

    db.session.refresh(story)
    return story.to_dict(viewer=admin_user)


def delete_story(user: User, story_id: str) -> dict:
    story = db.session.get(CommunityStory, story_id)
    if not story:
        raise ApiError("Community story not found.", 404, "not_found")
    if user.role != "admin" and story.author_id != user.id:
        raise ApiError("You do not have permission to delete this story.", 403, "forbidden")

    db.session.delete(story)
    db.session.commit()
    return {"deleted": True, "id": story_id}
