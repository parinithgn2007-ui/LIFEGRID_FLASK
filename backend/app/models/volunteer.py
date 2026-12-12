import uuid

from app.extensions import db
from app.models.user import utcnow


class VolunteerProfile(db.Model):
    __tablename__ = "volunteers"

    id = db.Column(db.String(64), primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id = db.Column(
        db.String(64), db.ForeignKey("users.id"), unique=True, nullable=True, index=True
    )
    full_name = db.Column(db.String(120), nullable=False)
    call_sign = db.Column(db.String(64), unique=True, nullable=False)
    role_title = db.Column(db.String(120), nullable=False, default="Field Responder")
    district = db.Column(db.String(100), nullable=False, index=True)
    skills = db.Column(db.JSON, nullable=False, default=list)
    languages = db.Column(db.JSON, nullable=False, default=list)
    availability = db.Column(db.String(32), nullable=False, default="available", index=True)
    active_incident_id = db.Column(db.String(64), nullable=True)
    latitude = db.Column(db.Float, nullable=False, default=12.9716)
    longitude = db.Column(db.Float, nullable=False, default=77.5946)
    phone = db.Column(db.String(32), nullable=False)
    completed_missions = db.Column(db.Integer, nullable=False, default=0)
    verified_credential = db.Column(
        db.String(150), nullable=False, default="Verified Responder"
    )
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at = db.Column(
        db.DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow
    )

    def to_dict(self) -> dict:
        data = {
            "id": self.id,
            "userId": self.user_id,
            "fullName": self.full_name,
            "callSign": self.call_sign,
            "roleTitle": self.role_title,
            "district": self.district,
            "skills": self.skills or [],
            "languages": self.languages or [],
            "availability": self.availability,
            "latitude": self.latitude,
            "longitude": self.longitude,
            "phone": self.phone,
            "completedMissions": self.completed_missions,
            "verifiedCredential": self.verified_credential,
        }
        if self.active_incident_id:
            data["activeIncidentId"] = self.active_incident_id
        return data
