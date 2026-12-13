from datetime import datetime, timezone
import re
import uuid
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError

from app.extensions import db
from app.models import (
    CommunityStory,
    Incident,
    Notification,
    PointTransaction,
    User,
    UserBadge,
    VolunteerAppreciation,
    VolunteerProfile,
)
from app.services.email_service import send_recognition_award_email
from app.utils.errors import ApiError

ALLOWED_APPRECIATION_CATEGORIES = {
    "helpfulness",
    "teamwork",
    "dedication",
    "calm_response",
}

BADGE_CATALOG: list[dict[str, str]] = [
    {
        "code": "first_response",
        "name": "First Response",
        "description": "Completed your first verified emergency assignment.",
    },
    {
        "code": "community_helper",
        "name": "Community Helper",
        "description": "Published an approved community service achievement or received 3+ community appreciations.",
    },
    {
        "code": "reliable_volunteer",
        "name": "Reliable Volunteer",
        "description": "Completed 3 or more verified emergency missions.",
    },
    {
        "code": "team_player",
        "name": "Team Player",
        "description": "Earned 3+ approved appreciations with a 4.0+ average star rating.",
    },
    {
        "code": "resource_supporter",
        "name": "Resource Supporter",
        "description": "Supported verified depot resource allocation or fulfillment.",
    },
    {
        "code": "community_champion",
        "name": "Community Champion",
        "description": "Accumulated 150 or more verified service ledger points.",
    },
]


def _sanitize_text(raw: str) -> str:
    cleaned = re.sub(r"<[^>]*>", "", raw or "")
    cleaned = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]", "", cleaned)
    return cleaned.strip()


def _active_points_for_user(user_id: str) -> int:
    total = (
        db.session.query(func.coalesce(func.sum(PointTransaction.points_delta), 0))
        .filter(
            PointTransaction.user_id == user_id,
            PointTransaction.status == "active",
        )
        .scalar()
    )
    return int(total or 0)


def evaluate_badges_for_user(user_id: str) -> list[dict]:
    """Evaluate and grant transparent achievement badges from verified DB records."""
    user = db.session.get(User, user_id)
    if not user:
        return []

    vol_profile = VolunteerProfile.query.filter_by(user_id=user_id).first()
    resolved_count = PointTransaction.query.filter_by(
        user_id=user_id, source_type="incident_resolved", status="active"
    ).count()
    if vol_profile and vol_profile.completed_missions > resolved_count:
        resolved_count = vol_profile.completed_missions

    resource_count = PointTransaction.query.filter_by(
        user_id=user_id, source_type="resource_distribution", status="active"
    ).count()
    approved_stories_count = CommunityStory.query.filter_by(
        author_id=user_id, moderation_status="approved"
    ).count()
    approved_appreciations = VolunteerAppreciation.query.filter_by(
        recipient_user_id=user_id, moderation_status="approved"
    ).all()
    app_count = len(approved_appreciations)
    avg_stars = (
        sum(a.stars for a in approved_appreciations) / app_count if app_count else 0.0
    )
    total_points = _active_points_for_user(user_id)

    checks = {
        "first_response": (
            resolved_count >= 1,
            f"Completed {resolved_count} verified emergency mission(s).",
        ),
        "community_helper": (
            approved_stories_count >= 1 or app_count >= 3,
            "Contributed approved community stories or received 3+ community appreciations.",
        ),
        "reliable_volunteer": (
            resolved_count >= 3,
            f"Completed {resolved_count} verified missions reliably.",
        ),
        "team_player": (
            app_count >= 3 and avg_stars >= 4.0,
            f"Earned {app_count} approved appreciations with {avg_stars:.1f} average stars.",
        ),
        "resource_supporter": (
            resource_count >= 1,
            "Supported verified relief supply allocation or fulfillment.",
        ),
        "community_champion": (
            total_points >= 150,
            f"Reached {total_points} verified ledger points.",
        ),
    }

    newly_awarded: list[dict] = []
    for meta in BADGE_CATALOG:
        code = meta["code"]
        qualified, reason = checks[code]
        if not qualified:
            continue
        existing = UserBadge.query.filter_by(user_id=user_id, badge_code=code).first()
        if existing:
            continue

        badge = UserBadge(
            user_id=user_id,
            badge_code=code,
            badge_name=meta["name"],
            description=meta["description"],
            status="earned",
            awarded_reason=reason,
        )
        db.session.add(badge)
        db.session.add(
            Notification(
                user_id=user_id,
                title=f"Achievement Badge Earned: {meta['name']}",
                message=meta["description"],
                category="system",
                target_page="recognition",
            )
        )
        db.session.flush()
        newly_awarded.append(badge.to_dict())

    if newly_awarded:
        db.session.commit()
        for b in newly_awarded:
            send_recognition_award_email(
                recipient=user,
                headline=f"Badge Earned: {b['badgeName']}",
                intro=f"Congratulations {user.full_name}, you unlocked the '{b['badgeName']}' achievement badge on LIFEGRID.",
                details=[
                    ("Badge", b["badgeName"]),
                    ("Qualification", b["awardedReason"]),
                ],
                dedup_key=f"badge_award:{user_id}:{b['badgeCode']}",
            )
    return newly_awarded


def award_verified_points(
    *,
    user_id: str,
    volunteer_id: str | None = None,
    source_type: str,
    source_id: str | None,
    points_delta: int,
    reason: str,
    awarded_by_id: str | None = None,
) -> dict | None:
    """Record an immutable, deduplicated point ledger transaction for verified work."""
    if not user_id or points_delta == 0:
        return None

    dedup_key = (
        f"pts:{source_type}:{source_id}:{user_id}"
        if source_id
        else f"pts:{source_type}:{uuid.uuid4().hex[:10]}:{user_id}"
    )

    if PointTransaction.query.filter_by(dedup_key=dedup_key).first():
        return None

    tx = PointTransaction(
        dedup_key=dedup_key[:160],
        user_id=user_id,
        volunteer_id=volunteer_id,
        source_type=source_type[:48],
        source_id=source_id[:64] if source_id else None,
        points_delta=int(points_delta),
        reason=_sanitize_text(reason)[:255] or "Verified community contribution",
        status="active",
        awarded_by_id=awarded_by_id,
    )
    db.session.add(tx)
    try:
        db.session.commit()
    except IntegrityError:
        db.session.rollback()
        return None

    evaluate_badges_for_user(user_id)
    return tx.to_dict()


def submit_appreciation(giver: User, payload: dict) -> dict:
    if not isinstance(payload, dict):
        raise ApiError("Request body must be JSON.", 400, "invalid_payload")

    try:
        stars = int(payload.get("stars", 0))
    except (TypeError, ValueError):
        raise ApiError("stars must be an integer between 1 and 5.", 400, "validation_error")
    if not (1 <= stars <= 5):
        raise ApiError("stars must be between 1 and 5.", 400, "validation_error")

    category = (payload.get("category") or "").strip().lower()
    if category not in ALLOWED_APPRECIATION_CATEGORIES:
        raise ApiError(
            f"category must be one of: {', '.join(sorted(ALLOWED_APPRECIATION_CATEGORIES))}.",
            400,
            "validation_error",
        )

    message = _sanitize_text(payload.get("message") or "")
    if len(message) < 4 or len(message) > 300:
        raise ApiError(
            "Appreciation message must be between 4 and 300 characters.",
            400,
            "validation_error",
        )

    incident_id = (payload.get("incidentId") or "").strip() or None
    story_id = (payload.get("storyId") or "").strip() or None
    if bool(incident_id) == bool(story_id):
        raise ApiError(
            "Provide either incidentId (for a completed incident) or storyId (for an approved story).",
            400,
            "validation_error",
        )

    volunteer_profile: VolunteerProfile | None = None
    recipient_user_id: str | None = None
    contribution_key = ""
    contribution_label = ""
    ref_code: str | None = None

    if incident_id:
        inc = db.session.get(Incident, incident_id)
        if not inc:
            raise ApiError("Incident not found.", 404, "not_found")
        if inc.status != "resolved" or not inc.assigned_volunteer_id:
            raise ApiError(
                "Only resolved incidents with an assigned volunteer can receive appreciation.",
                400,
                "invalid_state",
            )
        volunteer_profile = db.session.get(VolunteerProfile, inc.assigned_volunteer_id)
        if not volunteer_profile or not volunteer_profile.user_id:
            raise ApiError("Assigned volunteer account not found.", 404, "not_found")
        recipient_user_id = volunteer_profile.user_id
        contribution_key = f"incident:{inc.id}"
        contribution_label = f"{inc.reference_code} — {inc.title}"
        ref_code = inc.reference_code
    else:
        story = db.session.get(CommunityStory, story_id)
        if not story:
            raise ApiError("Community story not found.", 404, "not_found")
        if story.moderation_status != "approved":
            raise ApiError(
                "Only approved community stories can receive volunteer appreciation.",
                400,
                "invalid_state",
            )
        volunteer_profile = VolunteerProfile.query.filter_by(user_id=story.author_id).first()
        if not volunteer_profile:
            raise ApiError(
                "Volunteer appreciation can only be awarded to a registered volunteer's contribution.",
                400,
                "invalid_state",
            )
        recipient_user_id = story.author_id
        contribution_key = f"story:{story.id}"
        contribution_label = f"Story: {story.caption}"
        ref_code = story.incident_reference

    if recipient_user_id == giver.id:
        raise ApiError("You cannot appreciate your own contribution.", 400, "self_appreciation_blocked")

    existing = VolunteerAppreciation.query.filter_by(
        giver_user_id=giver.id, contribution_key=contribution_key
    ).first()
    if existing:
        raise ApiError(
            "You have already submitted appreciation for this contribution.",
            409,
            "conflict",
        )

    appreciation = VolunteerAppreciation(
        volunteer_id=volunteer_profile.id,
        recipient_user_id=recipient_user_id,
        giver_user_id=giver.id,
        giver_name=giver.full_name,
        incident_id=incident_id,
        story_id=story_id,
        contribution_key=contribution_key,
        contribution_label=contribution_label[:180],
        stars=stars,
        category=category,
        message=message,
        moderation_status="approved",
    )
    db.session.add(appreciation)
    db.session.add(
        Notification(
            user_id=recipient_user_id,
            title=f"Received {stars}★ Appreciation ({category.replace('_', ' ').title()})",
            message=f"{giver.full_name} appreciated your work on {contribution_label}: \"{message}\"",
            category="system",
            linked_incident_id=incident_id,
            target_page="recognition",
        )
    )
    db.session.commit()

    evaluate_badges_for_user(recipient_user_id)

    recipient_user = db.session.get(User, recipient_user_id)
    send_recognition_award_email(
        recipient=recipient_user,
        headline=f"You Received a {stars}★ Community Appreciation",
        intro=f"{giver.full_name} recognized your contribution on {contribution_label}.",
        details=[
            ("Category", category.replace("_", " ").title()),
            ("Rating", f"{stars} / 5 Stars"),
            ("Message", message),
        ],
        dedup_key=f"appreciation_mail:{appreciation.id}",
        reference_code=ref_code,
    )
    return appreciation.to_dict()


def get_recognition_summary(user: User) -> dict:
    now = datetime.now(timezone.utc)
    month_start = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)

    ledger_rows = (
        PointTransaction.query.filter_by(user_id=user.id)
        .order_by(PointTransaction.created_at.desc())
        .all()
    )
    active_rows = [r for r in ledger_rows if r.status == "active"]
    total_points = sum(r.points_delta for r in active_rows)
    monthly_points = sum(
        r.points_delta
        for r in active_rows
        if r.created_at and (
            r.created_at.replace(tzinfo=timezone.utc)
            if r.created_at.tzinfo is None
            else r.created_at
        ) >= month_start
    )

    vol_profile = VolunteerProfile.query.filter_by(user_id=user.id).first()
    badges = (
        UserBadge.query.filter_by(user_id=user.id)
        .order_by(UserBadge.awarded_at.desc())
        .all()
    )
    appreciations = (
        VolunteerAppreciation.query.filter_by(
            recipient_user_id=user.id, moderation_status="approved"
        )
        .order_by(VolunteerAppreciation.created_at.desc())
        .all()
    )
    app_count = len(appreciations)
    avg_stars = round(sum(a.stars for a in appreciations) / app_count, 2) if app_count else 0.0

    return {
        "userId": user.id,
        "fullName": user.full_name,
        "role": user.role,
        "totalPoints": total_points,
        "monthlyPoints": monthly_points,
        "completedMissions": vol_profile.completed_missions if vol_profile else 0,
        "appreciationCount": app_count,
        "averageStars": avg_stars,
        "badges": [b.to_dict() for b in badges],
        "badgeCatalog": BADGE_CATALOG,
        "ledger": [tx.to_dict() for tx in ledger_rows],
        "appreciationsReceived": [a.to_dict() for a in appreciations],
    }


def get_recognition_leaderboard() -> dict:
    now = datetime.now(timezone.utc)
    month_start = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)

    volunteers = VolunteerProfile.query.all()
    active_txs = PointTransaction.query.filter_by(status="active").all()
    earned_badges = UserBadge.query.filter_by(status="earned").all()
    approved_apps = VolunteerAppreciation.query.filter_by(moderation_status="approved").all()

    points_by_user: dict[str, int] = {}
    monthly_by_user: dict[str, int] = {}
    for tx in active_txs:
        points_by_user[tx.user_id] = points_by_user.get(tx.user_id, 0) + tx.points_delta
        if tx.created_at:
            ts = tx.created_at.replace(tzinfo=timezone.utc) if tx.created_at.tzinfo is None else tx.created_at
            if ts >= month_start:
                monthly_by_user[tx.user_id] = monthly_by_user.get(tx.user_id, 0) + tx.points_delta

    badges_by_user: dict[str, list[str]] = {}
    for b in earned_badges:
        badges_by_user.setdefault(b.user_id, []).append(b.badge_name)

    stars_by_user: dict[str, list[int]] = {}
    for a in approved_apps:
        stars_by_user.setdefault(a.recipient_user_id, []).append(a.stars)

    candidate_user_ids = set(points_by_user.keys()) | {
        v.user_id for v in volunteers if v.user_id
    }
    vol_by_uid = {v.user_id: v for v in volunteers if v.user_id}

    entries: list[dict] = []
    for uid in candidate_user_ids:
        u = db.session.get(User, uid)
        if not u or not u.is_active:
            continue
        vol = vol_by_uid.get(uid)
        star_list = stars_by_user.get(uid, [])
        avg_stars = round(sum(star_list) / len(star_list), 2) if star_list else 0.0
        entries.append(
            {
                "userId": uid,
                "fullName": u.full_name,
                "role": u.role,
                "district": u.district,
                "callSign": vol.call_sign if vol else None,
                "totalPoints": points_by_user.get(uid, 0),
                "monthlyPoints": monthly_by_user.get(uid, 0),
                "completedMissions": vol.completed_missions if vol else 0,
                "appreciationCount": len(star_list),
                "averageStars": avg_stars,
                "badges": badges_by_user.get(uid, []),
            }
        )

    overall_board = sorted(
        entries,
        key=lambda e: (-e["totalPoints"], -e["completedMissions"], e["fullName"]),
    )[:20]
    monthly_board = sorted(
        entries,
        key=lambda e: (-e["monthlyPoints"], -e["totalPoints"], e["fullName"]),
    )[:10]

    return {
        "overallBoard": overall_board,
        "monthlyBoard": monthly_board,
        "advisoryNotice": "Recognition boards celebrate verified contributions and never influence emergency priority or incident dispatch.",
    }


def get_eligible_appreciation_targets(viewer: User) -> list[dict]:
    targets: list[dict] = []
    already_given = {
        a.contribution_key
        for a in VolunteerAppreciation.query.filter_by(giver_user_id=viewer.id).all()
    }

    resolved_incidents = (
        Incident.query.filter(
            Incident.status == "resolved",
            Incident.assigned_volunteer_id.isnot(None),
        )
        .order_by(Incident.updated_at.desc())
        .limit(25)
        .all()
    )
    for inc in resolved_incidents:
        vol = db.session.get(VolunteerProfile, inc.assigned_volunteer_id)
        if not vol or not vol.user_id or vol.user_id == viewer.id:
            continue
        key = f"incident:{inc.id}"
        targets.append(
            {
                "contributionKey": key,
                "type": "incident",
                "incidentId": inc.id,
                "label": f"{inc.reference_code} — {inc.title}",
                "volunteerName": f"{vol.full_name} ({vol.call_sign})",
                "district": inc.district,
                "alreadyAppreciated": key in already_given,
            }
        )

    approved_stories = (
        CommunityStory.query.filter_by(moderation_status="approved")
        .order_by(CommunityStory.created_at.desc())
        .limit(25)
        .all()
    )
    for st in approved_stories:
        if st.author_id == viewer.id:
            continue
        vol = VolunteerProfile.query.filter_by(user_id=st.author_id).first()
        if not vol:
            continue
        key = f"story:{st.id}"
        targets.append(
            {
                "contributionKey": key,
                "type": "story",
                "storyId": st.id,
                "label": f"Story: {st.caption}",
                "volunteerName": f"{vol.full_name} ({vol.call_sign})",
                "district": st.district,
                "alreadyAppreciated": key in already_given,
            }
        )

    return targets


def list_all_recognition_for_admin() -> dict:
    txs = (
        PointTransaction.query.order_by(PointTransaction.created_at.desc())
        .limit(50)
        .all()
    )
    apps = (
        VolunteerAppreciation.query.order_by(VolunteerAppreciation.created_at.desc())
        .limit(50)
        .all()
    )
    badges = UserBadge.query.order_by(UserBadge.awarded_at.desc()).limit(50).all()
    user_names = {u.id: u.full_name for u in User.query.all()}
    return {
        "transactions": [
            {**t.to_dict(), "userName": user_names.get(t.user_id, "User")}
            for t in txs
        ],
        "appreciations": [
            {
                **a.to_dict(include_moderation=True),
                "recipientName": user_names.get(a.recipient_user_id, "Volunteer"),
            }
            for a in apps
        ],
        "badges": [b.to_dict() for b in badges],
    }


def admin_manual_award(admin_user: User, payload: dict) -> dict:
    if not isinstance(payload, dict):
        raise ApiError("Request body must be JSON.", 400, "invalid_payload")

    user_id = (payload.get("userId") or "").strip()
    reason = _sanitize_text(payload.get("reason") or "")
    try:
        points = int(payload.get("points", 0))
    except (TypeError, ValueError):
        raise ApiError("points must be an integer.", 400, "validation_error")

    if not user_id or not db.session.get(User, user_id):
        raise ApiError("Target user not found.", 404, "not_found")
    if points <= 0 or points > 500:
        raise ApiError("Manual award points must be between 1 and 500.", 400, "validation_error")
    if len(reason) < 5:
        raise ApiError("Audit reason (at least 5 characters) is required.", 400, "validation_error")

    vol = VolunteerProfile.query.filter_by(user_id=user_id).first()
    tx = award_verified_points(
        user_id=user_id,
        volunteer_id=vol.id if vol else None,
        source_type="admin_adjustment",
        source_id=f"manual_{uuid.uuid4().hex[:10]}",
        points_delta=points,
        reason=f"Admin Award ({admin_user.full_name}): {reason}",
        awarded_by_id=admin_user.id,
    )
    target = db.session.get(User, user_id)
    db.session.add(
        Notification(
            user_id=user_id,
            title=f"+{points} Verified Service Points Awarded",
            message=reason,
            category="system",
            target_page="recognition",
        )
    )
    db.session.commit()
    send_recognition_award_email(
        recipient=target,
        headline=f"+{points} Verified Points Awarded",
        intro=f"Administrator {admin_user.full_name} awarded {points} verified recognition points to your profile.",
        details=[("Points", f"+{points}"), ("Audit Reason", reason)],
        dedup_key=f"manual_pts:{tx['id']}" if tx else f"manual_pts:{uuid.uuid4().hex}",
    )
    return tx or {}


def admin_revoke_transaction(admin_user: User, tx_id: str, payload: dict) -> dict:
    if not isinstance(payload, dict):
        raise ApiError("Request body must be JSON.", 400, "invalid_payload")

    tx = db.session.get(PointTransaction, tx_id)
    if not tx:
        raise ApiError("Ledger transaction not found.", 404, "not_found")
    if tx.status == "revoked":
        raise ApiError("Transaction is already revoked.", 400, "invalid_state")

    reason = _sanitize_text(payload.get("reason") or "")
    if len(reason) < 5:
        raise ApiError("Revocation audit reason (at least 5 characters) is required.", 400, "validation_error")

    tx.status = "revoked"
    tx.revoked_by_id = admin_user.id
    tx.revocation_reason = reason[:255]

    # Record explicit audit trail notification
    db.session.add(
        Notification(
            user_id=tx.user_id,
            title="Recognition Point Transaction Revoked",
            message=f"{tx.points_delta} pts reversed by {admin_user.full_name}. Reason: {reason}",
            category="system",
            target_page="recognition",
        )
    )
    db.session.commit()
    return tx.to_dict()


def admin_moderate_appreciation(admin_user: User, app_id: str, payload: dict) -> dict:
    if not isinstance(payload, dict):
        raise ApiError("Request body must be JSON.", 400, "invalid_payload")

    item = db.session.get(VolunteerAppreciation, app_id)
    if not item:
        raise ApiError("Appreciation record not found.", 404, "not_found")

    action = (payload.get("action") or "").strip().lower()
    reason = _sanitize_text(payload.get("reason") or "")
    if action == "hide":
        if len(reason) < 4:
            raise ApiError("Moderation reason is required when hiding appreciation.", 400, "validation_error")
        item.moderation_status = "hidden"
        item.moderation_reason = reason[:255]
    elif action == "restore":
        item.moderation_status = "approved"
        item.moderation_reason = reason[:255] if reason else "Restored by administrator."
    else:
        raise ApiError("Action must be 'hide' or 'restore'.", 400, "validation_error")

    item.moderated_by_id = admin_user.id
    db.session.commit()
    return item.to_dict(include_moderation=True)


def admin_moderate_badge(admin_user: User, badge_id: str, payload: dict) -> dict:
    if not isinstance(payload, dict):
        raise ApiError("Request body must be JSON.", 400, "invalid_payload")

    badge = db.session.get(UserBadge, badge_id)
    if not badge:
        raise ApiError("Badge record not found.", 404, "not_found")

    action = (payload.get("action") or "").strip().lower()
    reason = _sanitize_text(payload.get("reason") or "")
    if action == "revoke":
        if len(reason) < 5:
            raise ApiError("Revocation audit reason is required.", 400, "validation_error")
        badge.status = "revoked"
        badge.revoked_by_id = admin_user.id
        badge.revocation_reason = reason[:255]
    elif action == "restore":
        badge.status = "earned"
        badge.revocation_reason = None
    else:
        raise ApiError("Action must be 'revoke' or 'restore'.", 400, "validation_error")

    db.session.commit()
    return badge.to_dict()
