import uuid

from app.extensions import db
from app.models.user import utcnow


class ReliefGapZone(db.Model):
    __tablename__ = "relief_gap_zones"

    id = db.Column(db.String(64), primary_key=True, default=lambda: str(uuid.uuid4()))
    district = db.Column(db.String(100), nullable=False, index=True)
    taluk_or_ward = db.Column(db.String(160), nullable=False)
    population_at_risk = db.Column(db.Integer, nullable=False, default=0)
    active_incidents = db.Column(db.Integer, nullable=False, default=0)
    nearest_hub_distance_km = db.Column(db.Float, nullable=False, default=0.0)
    response_latency_minutes = db.Column(db.Integer, nullable=False, default=0)
    supply_coverage_percent = db.Column(db.Integer, nullable=False, default=100)
    gap_severity = db.Column(db.String(20), nullable=False, default="monitored", index=True)
    primary_shortage = db.Column(db.String(180), nullable=False)
    recommended_action = db.Column(db.Text, nullable=False)
    latitude = db.Column(db.Float, nullable=False)
    longitude = db.Column(db.Float, nullable=False)
    updated_at = db.Column(
        db.DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow
    )

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "district": self.district,
            "talukOrWard": self.taluk_or_ward,
            "populationAtRisk": self.population_at_risk,
            "activeIncidents": self.active_incidents,
            "nearestHubDistanceKm": self.nearest_hub_distance_km,
            "responseLatencyMinutes": self.response_latency_minutes,
            "supplyCoveragePercent": self.supply_coverage_percent,
            "gapSeverity": self.gap_severity,
            "primaryShortage": self.primary_shortage,
            "recommendedAction": self.recommended_action,
            "latitude": self.latitude,
            "longitude": self.longitude,
        }
