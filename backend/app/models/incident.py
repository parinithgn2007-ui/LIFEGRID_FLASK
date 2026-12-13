import uuid

from app.extensions import db
from app.models.user import utcnow


class Incident(db.Model):
    __tablename__ = "incidents"

    id = db.Column(db.String(64), primary_key=True, default=lambda: str(uuid.uuid4()))
    reference_code = db.Column(db.String(40), unique=True, nullable=False, index=True)
    title = db.Column(db.String(255), nullable=False)
    description = db.Column(db.Text, nullable=False)
    kannada_summary = db.Column(db.Text, nullable=True)
    category = db.Column(db.String(40), nullable=False, index=True)
    severity = db.Column(db.String(20), nullable=False, index=True)
    status = db.Column(db.String(20), nullable=False, default="reported", index=True)

    verification_status = db.Column(
        db.String(20), nullable=False, default="pending", index=True
    )
    verified_by_id = db.Column(db.String(64), db.ForeignKey("users.id"), nullable=True)
    verified_at = db.Column(db.DateTime(timezone=True), nullable=True)
    verification_note = db.Column(db.Text, nullable=True)

    country = db.Column(db.String(80), nullable=False, default="India", server_default="India")
    state = db.Column(db.String(100), nullable=True, index=True)
    district = db.Column(db.String(100), nullable=False, index=True)
    city_or_town = db.Column(db.String(120), nullable=True)
    ward = db.Column(db.String(120), nullable=False)
    address = db.Column(db.String(255), nullable=False)
    postcode = db.Column(db.String(20), nullable=True)
    detected_address = db.Column(db.Text, nullable=True)
    latitude = db.Column(db.Float, nullable=False)
    longitude = db.Column(db.Float, nullable=False)
    gps_latitude = db.Column(db.Float, nullable=True)
    gps_longitude = db.Column(db.Float, nullable=True)
    location_accuracy_meters = db.Column(db.Float, nullable=True)
    location_source = db.Column(db.String(32), nullable=True)
    location_captured_at = db.Column(db.DateTime(timezone=True), nullable=True)

    reporter_id = db.Column(db.String(64), db.ForeignKey("users.id"), nullable=True, index=True)
    reported_by = db.Column(db.String(120), nullable=False)
    reporter_phone = db.Column(db.String(32), nullable=False)
    affected_people = db.Column(db.Integer, nullable=False, default=1)

    assigned_volunteer_id = db.Column(
        db.String(64), db.ForeignKey("volunteers.id"), nullable=True, index=True
    )
    assigned_unit_name = db.Column(db.String(160), nullable=True)
    image_url = db.Column(db.Text(16_000_000), nullable=True)
    image_asset_id = db.Column(db.String(64), nullable=True, index=True)
    is_sensitive_media = db.Column(db.Boolean, nullable=False, default=False)
    ai_confidence = db.Column(db.Integer, nullable=True)
    duplicate_cluster_id = db.Column(db.String(64), nullable=True)

    reported_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at = db.Column(
        db.DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow
    )

    timeline = db.relationship(
        "IncidentTimelineEntry",
        backref="incident",
        lazy="selectin",
        cascade="all, delete-orphan",
        order_by="IncidentTimelineEntry.timestamp.asc()",
    )

    def can_view_sensitive_media(self, viewer) -> bool:
        if not self.is_sensitive_media:
            return True
        if viewer is None:
            return False
        if viewer.role == "admin" or self.reporter_id == viewer.id:
            return True
        if self.assigned_volunteer_id:
            from app.models.volunteer import VolunteerProfile

            vol = db.session.get(VolunteerProfile, self.assigned_volunteer_id)
            if vol and vol.user_id == viewer.id:
                return True
        return False

    def can_view_exact_location(self, viewer) -> bool:
        if viewer is None:
            return False
        role = getattr(viewer, "role", None)
        if role == "admin":
            return True
        if self.reporter_id and self.reporter_id == viewer.id:
            return True
        if role == "volunteer" and self.assigned_volunteer_id:
            from app.models.volunteer import VolunteerProfile

            vol = db.session.get(VolunteerProfile, self.assigned_volunteer_id)
            if vol and vol.user_id == viewer.id:
                return True
        return False

    def to_dict(self, viewer=None) -> dict:
        can_view_location = self.can_view_exact_location(viewer)
        is_approx = (self.location_source or "") == "district_centroid"
        data = {
            "id": self.id,
            "referenceCode": self.reference_code,
            "title": self.title,
            "description": self.description,
            "category": self.category,
            "severity": self.severity,
            "status": self.status,
            "verificationStatus": self.verification_status,
            "country": self.country or "India",
            "state": self.state or "India",
            "district": self.district,
            "cityOrTown": self.city_or_town,
            "ward": self.ward,
            "address": self.address if can_view_location else f"{self.ward}, {self.district}",
            "latitude": self.latitude if can_view_location else round(self.latitude, 2),
            "longitude": self.longitude if can_view_location else round(self.longitude, 2),
            "isApproximateLocation": is_approx,
            "reportedBy": self.reported_by,
            "reporterPhone": (
                self.reporter_phone if can_view_location else "Restricted to responders"
            ),
            "reportedAt": self.reported_at.isoformat() if self.reported_at else None,
            "updatedAt": self.updated_at.isoformat() if self.updated_at else None,
            "affectedPeople": self.affected_people,
            "isSensitiveMedia": self.is_sensitive_media,
            "timeline": [entry.to_dict() for entry in self.timeline],
        }
        if not can_view_location:
            data["locationRestricted"] = True
        else:
            if self.postcode:
                data["postcode"] = self.postcode
            if self.detected_address:
                data["detectedAddress"] = self.detected_address
            if self.gps_latitude is not None:
                data["gpsLatitude"] = self.gps_latitude
            if self.gps_longitude is not None:
                data["gpsLongitude"] = self.gps_longitude
            if self.location_accuracy_meters is not None:
                data["locationAccuracyMeters"] = self.location_accuracy_meters
            if self.location_source:
                data["locationSource"] = self.location_source
            if self.location_captured_at:
                data["locationCapturedAt"] = self.location_captured_at.isoformat()
        if self.kannada_summary:
            data["kannadaSummary"] = self.kannada_summary
        if self.verified_by_id:
            data["verifiedById"] = self.verified_by_id
        if self.verified_at:
            data["verifiedAt"] = self.verified_at.isoformat()
        if self.verification_note:
            data["verificationNote"] = self.verification_note
        if self.assigned_volunteer_id:
            data["assignedVolunteerId"] = self.assigned_volunteer_id
        if self.assigned_unit_name:
            data["assignedUnitName"] = self.assigned_unit_name
        if self.can_view_sensitive_media(viewer):
            if self.image_url:
                data["imageUrl"] = self.image_url
            if self.image_asset_id:
                data["imageAssetId"] = self.image_asset_id
        elif self.image_url or self.image_asset_id:
            data["mediaRestricted"] = True
        if self.ai_confidence is not None:
            data["aiConfidence"] = self.ai_confidence
        if self.duplicate_cluster_id:
            data["duplicateClusterId"] = self.duplicate_cluster_id
        return data


class IncidentTimelineEntry(db.Model):
    __tablename__ = "incident_timeline"

    id = db.Column(db.String(64), primary_key=True, default=lambda: str(uuid.uuid4()))
    incident_id = db.Column(
        db.String(64),
        db.ForeignKey("incidents.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    timestamp = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow)
    status = db.Column(db.String(20), nullable=False)
    actor = db.Column(db.String(120), nullable=False)
    note = db.Column(db.Text, nullable=False)

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "timestamp": self.timestamp.isoformat() if self.timestamp else None,
            "status": self.status,
            "actor": self.actor,
            "note": self.note,
        }
