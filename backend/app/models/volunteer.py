from datetime import datetime, timezone
import uuid

from app.extensions import db
from app.models.user import utcnow

LIVE_SHARING_TTL_SECONDS = 7200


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

    # Consent-based foreground live location sharing during an active assignment
    is_sharing_location = db.Column(db.Boolean, nullable=False, default=False)
    sharing_incident_id = db.Column(db.String(64), nullable=True)
    live_latitude = db.Column(db.Float, nullable=True)
    live_longitude = db.Column(db.Float, nullable=True)
    live_accuracy_meters = db.Column(db.Float, nullable=True)
    live_location_updated_at = db.Column(db.DateTime(timezone=True), nullable=True)

    phone = db.Column(db.String(32), nullable=False)
    completed_missions = db.Column(db.Integer, nullable=False, default=0)
    verified_credential = db.Column(
        db.String(150), nullable=False, default="Verified Responder"
    )
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at = db.Column(
        db.DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow
    )

    def has_active_live_share(self) -> bool:
        if not self.is_sharing_location or self.availability != "on_mission" or not self.active_incident_id:
            return False
        if self.live_latitude is None or self.live_longitude is None:
            return False
        if self.live_location_updated_at is None:
            return False
        updated = self.live_location_updated_at
        if updated.tzinfo is None:
            updated = updated.replace(tzinfo=timezone.utc)
        age = (datetime.now(timezone.utc) - updated).total_seconds()
        return age <= LIVE_SHARING_TTL_SECONDS

    def stop_live_sharing(self) -> None:
        self.is_sharing_location = False
        self.sharing_incident_id = None
        self.live_latitude = None
        self.live_longitude = None
        self.live_accuracy_meters = None
        self.live_location_updated_at = None

    def to_dict(self, viewer=None) -> dict:
        can_view_live = bool(
            viewer
            and (
                getattr(viewer, "role", None) == "admin"
                or (self.user_id and getattr(viewer, "id", None) == self.user_id)
            )
        )
        can_view_contact = bool(
            viewer
            and (
                getattr(viewer, "role", None) in {"admin", "volunteer"}
                or (self.user_id and getattr(viewer, "id", None) == self.user_id)
            )
        )
        live_active = can_view_live and self.has_active_live_share()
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
            "phone": self.phone if can_view_contact else "Restricted to coordinators",
            "completedMissions": self.completed_missions,
            "verifiedCredential": self.verified_credential,
        }
        if self.active_incident_id:
            data["activeIncidentId"] = self.active_incident_id
        if can_view_live:
            data["isSharingLocation"] = live_active
            if live_active:
                data["sharingIncidentId"] = self.sharing_incident_id
                data["liveLatitude"] = self.live_latitude
                data["liveLongitude"] = self.live_longitude
                data["liveAccuracyMeters"] = self.live_accuracy_meters
                data["liveLocationUpdatedAt"] = (
                    self.live_location_updated_at.isoformat()
                    if self.live_location_updated_at
                    else None
                )
        return data
