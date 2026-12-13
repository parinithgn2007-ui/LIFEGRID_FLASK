import uuid

from app.extensions import db
from app.models.user import utcnow


class PointTransaction(db.Model):
    __tablename__ = "point_transactions"

    id = db.Column(db.String(64), primary_key=True, default=lambda: str(uuid.uuid4()))
    dedup_key = db.Column(db.String(160), unique=True, nullable=False, index=True)
    user_id = db.Column(db.String(64), db.ForeignKey("users.id"), nullable=False, index=True)
    volunteer_id = db.Column(db.String(64), db.ForeignKey("volunteers.id"), nullable=True, index=True)

    source_type = db.Column(db.String(48), nullable=False, index=True)
    source_id = db.Column(db.String(64), nullable=True, index=True)
    points_delta = db.Column(db.Integer, nullable=False)
    reason = db.Column(db.String(255), nullable=False)

    status = db.Column(db.String(24), nullable=False, default="active", index=True)
    awarded_by_id = db.Column(db.String(64), db.ForeignKey("users.id"), nullable=True)
    revoked_by_id = db.Column(db.String(64), db.ForeignKey("users.id"), nullable=True)
    revocation_reason = db.Column(db.String(255), nullable=True)

    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow, index=True)
    updated_at = db.Column(
        db.DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow
    )

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "userId": self.user_id,
            "volunteerId": self.volunteer_id,
            "sourceType": self.source_type,
            "sourceId": self.source_id,
            "pointsDelta": self.points_delta,
            "reason": self.reason,
            "status": self.status,
            "revocationReason": self.revocation_reason,
            "createdAt": self.created_at.isoformat() if self.created_at else None,
        }


class VolunteerAppreciation(db.Model):
    __tablename__ = "volunteer_appreciations"
    __table_args__ = (
        db.UniqueConstraint(
            "giver_user_id", "contribution_key", name="uq_appreciation_giver_contrib"
        ),
    )

    id = db.Column(db.String(64), primary_key=True, default=lambda: str(uuid.uuid4()))
    volunteer_id = db.Column(db.String(64), db.ForeignKey("volunteers.id"), nullable=False, index=True)
    recipient_user_id = db.Column(db.String(64), db.ForeignKey("users.id"), nullable=False, index=True)
    giver_user_id = db.Column(db.String(64), db.ForeignKey("users.id"), nullable=False, index=True)
    giver_name = db.Column(db.String(120), nullable=False)

    incident_id = db.Column(db.String(64), db.ForeignKey("incidents.id"), nullable=True, index=True)
    story_id = db.Column(
        db.String(64), db.ForeignKey("community_stories.id"), nullable=True, index=True
    )
    contribution_key = db.Column(db.String(120), nullable=False, index=True)
    contribution_label = db.Column(db.String(180), nullable=False)

    stars = db.Column(db.Integer, nullable=False)
    category = db.Column(db.String(32), nullable=False, index=True)
    message = db.Column(db.String(300), nullable=False)

    moderation_status = db.Column(
        db.String(24), nullable=False, default="approved", index=True
    )
    moderated_by_id = db.Column(db.String(64), db.ForeignKey("users.id"), nullable=True)
    moderation_reason = db.Column(db.String(255), nullable=True)
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow, index=True)

    def to_dict(self, include_moderation: bool = False) -> dict:
        data = {
            "id": self.id,
            "volunteerId": self.volunteer_id,
            "recipientUserId": self.recipient_user_id,
            "giverUserId": self.giver_user_id,
            "giverName": self.giver_name,
            "incidentId": self.incident_id,
            "storyId": self.story_id,
            "contributionKey": self.contribution_key,
            "contributionLabel": self.contribution_label,
            "stars": self.stars,
            "category": self.category,
            "message": self.message,
            "moderationStatus": self.moderation_status,
            "createdAt": self.created_at.isoformat() if self.created_at else None,
        }
        if include_moderation and self.moderation_reason:
            data["moderationReason"] = self.moderation_reason
        return data


class UserBadge(db.Model):
    __tablename__ = "user_badges"
    __table_args__ = (
        db.UniqueConstraint("user_id", "badge_code", name="uq_user_badges_user_code"),
    )

    id = db.Column(db.String(64), primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id = db.Column(db.String(64), db.ForeignKey("users.id"), nullable=False, index=True)
    badge_code = db.Column(db.String(48), nullable=False, index=True)
    badge_name = db.Column(db.String(100), nullable=False)
    description = db.Column(db.String(255), nullable=False)
    status = db.Column(db.String(24), nullable=False, default="earned", index=True)
    awarded_reason = db.Column(db.String(255), nullable=False)
    revoked_by_id = db.Column(db.String(64), db.ForeignKey("users.id"), nullable=True)
    revocation_reason = db.Column(db.String(255), nullable=True)
    awarded_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at = db.Column(
        db.DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow
    )

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "userId": self.user_id,
            "badgeCode": self.badge_code,
            "badgeName": self.badge_name,
            "description": self.description,
            "status": self.status,
            "awardedReason": self.awarded_reason,
            "revocationReason": self.revocation_reason,
            "awardedAt": self.awarded_at.isoformat() if self.awarded_at else None,
        }
