import uuid

from app.extensions import db
from app.models.user import utcnow


class CommunityStory(db.Model):
    __tablename__ = "community_stories"

    id = db.Column(db.String(64), primary_key=True, default=lambda: str(uuid.uuid4()))
    author_id = db.Column(db.String(64), db.ForeignKey("users.id"), nullable=False, index=True)
    author_name = db.Column(db.String(120), nullable=False)
    author_role = db.Column(db.String(32), nullable=False, index=True)

    incident_id = db.Column(db.String(64), db.ForeignKey("incidents.id"), nullable=True, index=True)
    incident_reference = db.Column(db.String(40), nullable=True)
    district = db.Column(db.String(100), nullable=False, index=True)

    caption = db.Column(db.String(180), nullable=False)
    description = db.Column(db.Text, nullable=False)
    photo_url = db.Column(db.String(512), nullable=False)
    photo_asset_id = db.Column(db.String(64), nullable=True, index=True)

    consent_confirmed = db.Column(db.Boolean, nullable=False, default=False)
    moderation_status = db.Column(
        db.String(24), nullable=False, default="pending", index=True
    )
    moderated_by_id = db.Column(db.String(64), db.ForeignKey("users.id"), nullable=True)
    moderation_note = db.Column(db.Text, nullable=True)
    moderated_at = db.Column(db.DateTime(timezone=True), nullable=True)

    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow, index=True)
    updated_at = db.Column(
        db.DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow
    )

    likes = db.relationship(
        "StoryLike",
        backref="story",
        lazy="selectin",
        cascade="all, delete-orphan",
    )
    comments = db.relationship(
        "StoryComment",
        backref="story",
        lazy="selectin",
        cascade="all, delete-orphan",
        order_by="StoryComment.created_at.asc()",
    )
    reports = db.relationship(
        "StoryReport",
        backref="story",
        lazy="selectin",
        cascade="all, delete-orphan",
        order_by="StoryReport.created_at.desc()",
    )

    def to_dict(self, viewer=None) -> dict:
        viewer_id = getattr(viewer, "id", None)
        viewer_role = getattr(viewer, "role", None)
        is_admin = viewer_role == "admin"
        open_reports = [r for r in self.reports if r.status == "open"]
        visible_comments = [
            c.to_dict() for c in self.comments if (is_admin or not c.is_hidden)
        ]

        data = {
            "id": self.id,
            "authorId": self.author_id,
            "authorName": self.author_name,
            "authorRole": self.author_role,
            "district": self.district,
            "caption": self.caption,
            "description": self.description,
            "photoUrl": self.photo_url,
            "consentConfirmed": self.consent_confirmed,
            "moderationStatus": self.moderation_status,
            "likesCount": len(self.likes),
            "likedByMe": any(lk.user_id == viewer_id for lk in self.likes) if viewer_id else False,
            "commentsCount": len(visible_comments),
            "comments": visible_comments,
            "reportedByMe": any(rp.reporter_id == viewer_id for rp in self.reports)
            if viewer_id
            else False,
            "createdAt": self.created_at.isoformat() if self.created_at else None,
            "updatedAt": self.updated_at.isoformat() if self.updated_at else None,
        }
        if self.incident_id:
            data["incidentId"] = self.incident_id
        if self.incident_reference:
            data["incidentReference"] = self.incident_reference
        if self.photo_asset_id:
            data["photoAssetId"] = self.photo_asset_id
        if self.moderation_note and (is_admin or self.author_id == viewer_id):
            data["moderationNote"] = self.moderation_note
        if self.moderated_at:
            data["moderatedAt"] = self.moderated_at.isoformat()
        if is_admin:
            data["openReportsCount"] = len(open_reports)
            data["reports"] = [r.to_dict() for r in self.reports]
        return data


class StoryLike(db.Model):
    __tablename__ = "story_likes"
    __table_args__ = (
        db.UniqueConstraint("story_id", "user_id", name="uq_story_likes_story_user"),
    )

    id = db.Column(db.String(64), primary_key=True, default=lambda: str(uuid.uuid4()))
    story_id = db.Column(
        db.String(64),
        db.ForeignKey("community_stories.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    user_id = db.Column(db.String(64), db.ForeignKey("users.id"), nullable=False, index=True)
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow)


class StoryComment(db.Model):
    __tablename__ = "story_comments"

    id = db.Column(db.String(64), primary_key=True, default=lambda: str(uuid.uuid4()))
    story_id = db.Column(
        db.String(64),
        db.ForeignKey("community_stories.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    user_id = db.Column(db.String(64), db.ForeignKey("users.id"), nullable=False, index=True)
    parent_comment_id = db.Column(db.String(64), nullable=True, index=True)
    author_name = db.Column(db.String(120), nullable=False)
    author_role = db.Column(db.String(32), nullable=False)
    content = db.Column(db.Text, nullable=False)
    is_hidden = db.Column(db.Boolean, nullable=False, default=False, index=True)
    moderation_reason = db.Column(db.String(255), nullable=True)
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow)

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "storyId": self.story_id,
            "userId": self.user_id,
            "parentCommentId": self.parent_comment_id,
            "authorName": self.author_name,
            "authorRole": self.author_role,
            "content": self.content,
            "isHidden": self.is_hidden,
            "moderationReason": self.moderation_reason,
            "createdAt": self.created_at.isoformat() if self.created_at else None,
        }


class StoryReport(db.Model):
    __tablename__ = "story_reports"
    __table_args__ = (
        db.UniqueConstraint("story_id", "reporter_id", name="uq_story_reports_story_user"),
    )

    id = db.Column(db.String(64), primary_key=True, default=lambda: str(uuid.uuid4()))
    story_id = db.Column(
        db.String(64),
        db.ForeignKey("community_stories.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    reporter_id = db.Column(db.String(64), db.ForeignKey("users.id"), nullable=False, index=True)
    reason = db.Column(db.String(255), nullable=False)
    status = db.Column(db.String(24), nullable=False, default="open", index=True)
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow)

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "storyId": self.story_id,
            "reporterId": self.reporter_id,
            "reason": self.reason,
            "status": self.status,
            "createdAt": self.created_at.isoformat() if self.created_at else None,
        }
