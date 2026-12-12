import pytest

from app import create_app
from app.extensions import db
from app.models import (
    Incident,
    IncidentTimelineEntry,
    Notification,
    ReliefGapZone,
    ResourceAllocation,
    ResourceRequest,
    SupplyHub,
    SupplyItem,
    User,
    VolunteerProfile,
)


def test_app_factory_production_requires_explicit_secrets(monkeypatch):
    monkeypatch.delenv("SECRET_KEY", raising=False)
    monkeypatch.delenv("JWT_SECRET_KEY", raising=False)
    monkeypatch.delenv("DATABASE_URL", raising=False)
    monkeypatch.delenv("MYSQL_USER", raising=False)

    with pytest.raises(RuntimeError, match="Missing required production configuration"):
        create_app("production")


def test_health_endpoint_returns_ok_without_leaking_secrets(client):
    resp = client.get("/api/v1/health")
    assert resp.status_code == 200
    data = resp.get_json()
    assert data["status"] == "ok"
    assert data["service"] == "lifegrid-flask-api"
    assert data["database_connected"] is True
    assert "SECRET_KEY" not in str(data)
    assert "SQLALCHEMY_DATABASE_URI" not in str(data)


def test_cors_allows_frontend_dev_origin(client):
    resp = client.options(
        "/api/v1/health",
        headers={
            "Origin": "http://localhost:3000",
            "Access-Control-Request-Method": "GET",
        },
    )
    assert resp.status_code in (200, 204)
    assert resp.headers.get("Access-Control-Allow-Origin") == "http://localhost:3000"


def test_unknown_route_returns_json_error_shape(client):
    resp = client.get("/api/v1/does-not-exist")
    assert resp.status_code == 404
    data = resp.get_json()
    assert "error" in data
    assert "message" in data


def test_user_password_hashing_and_safe_serialization(app):
    user = User(
        full_name="Ananya Rao",
        email="ananya@example.in",
        phone="+91 98450 41209",
        role="citizen",
        district="Bengaluru Urban",
        preferred_language="bilingual",
    )
    user.set_password("StrongPass123!")
    db.session.add(user)
    db.session.commit()

    assert user.password_hash != "StrongPass123!"
    assert user.check_password("StrongPass123!") is True
    assert user.check_password("wrong") is False

    serialized = user.to_dict()
    assert serialized["email"] == "ananya@example.in"
    assert serialized["preferredLanguage"] == "bilingual"
    assert "password_hash" not in serialized
    assert "password" not in serialized


def test_core_domain_models_persist_and_serialize(app):
    volunteer_user = User(
        full_name="Karthik Hegde",
        email="karthik@example.in",
        phone="+91 94481 77312",
        role="volunteer",
        district="Kodagu",
    )
    volunteer_user.set_password("VolPass123!")
    db.session.add(volunteer_user)
    db.session.flush()

    volunteer = VolunteerProfile(
        user_id=volunteer_user.id,
        full_name="Karthik Hegde",
        call_sign="SDRF-KA-408",
        role_title="Swift Water Rescue Lead",
        district="Kodagu",
        skills=["Swift Water Rescue", "First Aid"],
        languages=["en", "kn"],
        phone="+91 94481 77312",
    )
    db.session.add(volunteer)
    db.session.flush()

    incident = Incident(
        reference_code="INC-2026-KA-0001",
        title="Madikeri arterial road landslide",
        description="Debris blocking access near Talacauvery road.",
        category="structural_damage",
        severity="critical",
        status="reported",
        verification_status="pending",
        district="Kodagu",
        ward="Madikeri South",
        address="Talacauvery Main Road",
        latitude=12.4244,
        longitude=75.7382,
        reporter_id=volunteer_user.id,
        reported_by="Karthik Hegde",
        reporter_phone="+91 94481 77312",
        affected_people=35,
        assigned_volunteer_id=volunteer.id,
        assigned_unit_name="Karthik Hegde · SDRF-KA-408",
    )
    db.session.add(incident)
    db.session.flush()

    timeline_entry = IncidentTimelineEntry(
        incident_id=incident.id,
        status="reported",
        actor="Karthik Hegde",
        note="Initial field report logged.",
    )
    hub = SupplyHub(
        name="Kodagu Forward Relief Base",
        district="Kodagu",
        address="FMC College Ground, Madikeri",
        latitude=12.4201,
        longitude=75.7397,
        coordinator_name="Raghavendra",
        contact_phone="+91 82722 25001",
    )
    db.session.add_all([timeline_entry, hub])
    db.session.flush()

    item = SupplyItem(
        hub_id=hub.id,
        sku="WATER-20L",
        name="20L Potable Water Canisters",
        unit="canisters",
        quantity_available=120,
        minimum_threshold=350,
    )
    db.session.add(item)
    db.session.flush()
    hub.recompute_readiness()

    req = ResourceRequest(
        requester_id=volunteer_user.id,
        incident_id=incident.id,
        hub_id=hub.id,
        sku="WATER-20L",
        item_name="20L Potable Water Canisters",
        quantity_requested=100,
        target_district="Kodagu",
    )
    alloc = ResourceAllocation(
        hub_id=hub.id,
        sku="WATER-20L",
        quantity=50,
        target_district="Kodagu",
        incident_id=incident.id,
        allocated_by_id=volunteer_user.id,
    )
    gap = ReliefGapZone(
        district="Kodagu",
        taluk_or_ward="Madikeri South",
        population_at_risk=1800,
        active_incidents=2,
        nearest_hub_distance_km=14.5,
        response_latency_minutes=48,
        supply_coverage_percent=34,
        gap_severity="severe",
        primary_shortage="Potable Water",
        recommended_action="Transfer 300 canisters from Mysuru Reserve.",
        latitude=12.4244,
        longitude=75.7382,
    )
    notif = Notification(
        user_id=volunteer_user.id,
        title="New Dispatch Alert",
        message="Assigned to INC-2026-KA-0001",
        category="dispatch",
        linked_incident_id=incident.id,
        target_page="incidents",
    )
    db.session.add_all([req, alloc, gap, notif])
    db.session.commit()

    assert hub.readiness_status == "critical_deficit"
    assert incident.to_dict()["referenceCode"] == "INC-2026-KA-0001"
    assert len(incident.to_dict()["timeline"]) == 1
    assert hub.to_dict()["items"][0]["sku"] == "WATER-20L"
    assert gap.to_dict()["gapSeverity"] == "severe"
    assert notif.to_dict()["read"] is False
