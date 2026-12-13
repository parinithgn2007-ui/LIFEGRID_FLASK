from datetime import datetime, timezone
import uuid
from werkzeug.security import check_password_hash, generate_password_hash

from app.extensions import db


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class User(db.Model):
    __tablename__ = "users"

    id = db.Column(db.String(64), primary_key=True, default=lambda: str(uuid.uuid4()))
    full_name = db.Column(db.String(120), nullable=False)
    email = db.Column(db.String(255), unique=True, nullable=False, index=True)
    phone = db.Column(db.String(32), nullable=False)
    password_hash = db.Column(db.String(255), nullable=False)
    role = db.Column(db.String(32), nullable=False, default="citizen", index=True)
    district = db.Column(db.String(100), nullable=False, index=True)
    state = db.Column(db.String(100), nullable=False, default="Karnataka")
    preferred_language = db.Column(db.String(20), nullable=False, default="bilingual")
    badge_number = db.Column(db.String(64), nullable=True)
    skills = db.Column(db.JSON, nullable=True)
    availability = db.Column(db.String(32), nullable=True)
    avatar_url = db.Column(db.String(512), nullable=True)
    avatar_asset_id = db.Column(db.String(64), nullable=True)
    is_active = db.Column(db.Boolean, nullable=False, default=True)
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at = db.Column(
        db.DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow
    )

    def set_password(self, raw_password: str) -> None:
        self.password_hash = generate_password_hash(raw_password)

    def check_password(self, raw_password: str) -> bool:
        return check_password_hash(self.password_hash, raw_password)

    def to_dict(self) -> dict:
        data = {
            "id": self.id,
            "fullName": self.full_name,
            "email": self.email,
            "phone": self.phone,
            "role": self.role,
            "district": self.district,
            "state": self.state,
            "preferredLanguage": self.preferred_language,
            "isActive": self.is_active,
        }
        if self.badge_number:
            data["badgeNumber"] = self.badge_number
        if self.skills is not None:
            data["skills"] = self.skills
        if self.availability:
            data["availability"] = self.availability
        if self.avatar_url:
            data["avatarUrl"] = self.avatar_url
        if self.avatar_asset_id:
            data["avatarAssetId"] = self.avatar_asset_id
        return data
