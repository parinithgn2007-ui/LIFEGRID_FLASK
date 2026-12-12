import uuid

from app.extensions import db
from app.models.user import utcnow


class MediaAsset(db.Model):
    __tablename__ = "media_assets"

    id = db.Column(db.String(64), primary_key=True, default=lambda: str(uuid.uuid4()))
    owner_id = db.Column(
        db.String(64), db.ForeignKey("users.id"), nullable=False, index=True
    )
    category = db.Column(db.String(40), nullable=False, index=True)
    folder = db.Column(db.String(120), nullable=False)
    public_id = db.Column(db.String(255), unique=True, nullable=False, index=True)
    secure_url = db.Column(db.String(512), nullable=False)
    resource_type = db.Column(db.String(32), nullable=False, default="image")
    mime_type = db.Column(db.String(64), nullable=False)
    original_filename = db.Column(db.String(255), nullable=False)
    bytes_size = db.Column(db.Integer, nullable=False)
    width = db.Column(db.Integer, nullable=True)
    height = db.Column(db.Integer, nullable=True)
    entity_type = db.Column(db.String(40), nullable=True, index=True)
    entity_id = db.Column(db.String(64), nullable=True, index=True)
    is_sensitive = db.Column(db.Boolean, nullable=False, default=False, index=True)
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at = db.Column(
        db.DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow
    )

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "ownerId": self.owner_id,
            "category": self.category,
            "folder": self.folder,
            "publicId": self.public_id,
            "secureUrl": self.secure_url,
            "resourceType": self.resource_type,
            "mimeType": self.mime_type,
            "originalFilename": self.original_filename,
            "bytesSize": self.bytes_size,
            "width": self.width,
            "height": self.height,
            "entityType": self.entity_type,
            "entityId": self.entity_id,
            "isSensitive": self.is_sensitive,
            "createdAt": self.created_at.isoformat() if self.created_at else None,
            "updatedAt": self.updated_at.isoformat() if self.updated_at else None,
        }
