import uuid

from app.extensions import db
from app.models.user import utcnow


class EmailDeliveryLog(db.Model):
    __tablename__ = "email_delivery_logs"

    id = db.Column(db.String(64), primary_key=True, default=lambda: str(uuid.uuid4()))
    dedup_key = db.Column(db.String(160), unique=True, nullable=False, index=True)
    event_type = db.Column(db.String(64), nullable=False, index=True)
    recipient_email = db.Column(db.String(255), nullable=False, index=True)
    subject = db.Column(db.String(255), nullable=False)
    reference_code = db.Column(db.String(64), nullable=True, index=True)
    provider = db.Column(db.String(32), nullable=False, default="resend")
    provider_message_id = db.Column(db.String(128), nullable=True)
    status = db.Column(db.String(24), nullable=False, default="pending", index=True)
    attempts = db.Column(db.Integer, nullable=False, default=0)
    error_summary = db.Column(db.Text, nullable=True)
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at = db.Column(
        db.DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow
    )

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "dedupKey": self.dedup_key,
            "eventType": self.event_type,
            "recipientEmail": self.recipient_email,
            "subject": self.subject,
            "referenceCode": self.reference_code,
            "provider": self.provider,
            "providerMessageId": self.provider_message_id,
            "status": self.status,
            "attempts": self.attempts,
            "errorSummary": self.error_summary,
            "createdAt": self.created_at.isoformat() if self.created_at else None,
        }
