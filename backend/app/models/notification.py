import uuid

from app.extensions import db
from app.models.user import utcnow


class Notification(db.Model):
    __tablename__ = "notifications"

    id = db.Column(db.String(64), primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id = db.Column(db.String(64), db.ForeignKey("users.id"), nullable=True, index=True)
    target_role = db.Column(db.String(32), nullable=True, index=True)
    title = db.Column(db.String(200), nullable=False)
    message = db.Column(db.Text, nullable=False)
    category = db.Column(db.String(32), nullable=False, default="system", index=True)
    is_read = db.Column(db.Boolean, nullable=False, default=False, index=True)
    linked_incident_id = db.Column(db.String(64), nullable=True)
    target_page = db.Column(db.String(40), nullable=True)
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow)

    def to_dict(self) -> dict:
        data = {
            "id": self.id,
            "title": self.title,
            "message": self.message,
            "category": self.category,
            "createdAt": self.created_at.isoformat() if self.created_at else None,
            "read": self.is_read,
        }
        if self.linked_incident_id:
            data["linkedIncidentId"] = self.linked_incident_id
        if self.target_page:
            data["targetPage"] = self.target_page
        return data
