import requests

from app.models import EmailDeliveryLog, Incident
from app.services.email_service import dispatch_email_notification


def test_gps_coordinates_fallback_validation_and_responder_privacy(client, make_user):
    citizen_a = make_user(
        full_name="Citizen Alpha",
        email="gps_cit_a@example.in",
        role="citizen",
        district="Bengaluru Urban",
        phone="+91 98450 11111",
    )
    citizen_b = make_user(
        full_name="Citizen Beta",
        email="gps_cit_b@example.in",
        role="citizen",
        district="Bengaluru Urban",
        phone="+91 98450 22222",
    )
    volunteer = make_user(
        full_name="Responder One",
        email="gps_vol@example.in",
        role="volunteer",
        district="Bengaluru Urban",
    )
    admin = make_user(
        full_name="Coordinator One",
        email="gps_adm@example.in",
        role="admin",
        district="Bengaluru Urban",
    )

    # 1. Exact GPS coordinates + accuracy persist cleanly
    gps_resp = client.post(
        "/api/v1/incidents",
        headers=citizen_a["headers"],
        json={
            "title": "Transformer sparking near 100ft Road",
            "description": "Low-hanging live wire over flooded footpath.",
            "category": "power_outage",
            "severity": "critical",
            "district": "Bengaluru Urban",
            "ward": "Indiranagar Ward 80",
            "address": "12th Main, HAL 2nd Stage, Indiranagar",
            "latitude": 12.971842,
            "longitude": 77.641219,
            "locationAccuracyMeters": 14.5,
            "locationSource": "gps",
            "affectedPeople": 18,
        },
    )
    assert gps_resp.status_code == 201
    gps_inc = gps_resp.get_json()
    assert gps_inc["latitude"] == 12.971842
    assert gps_inc["longitude"] == 77.641219
    assert gps_inc["locationAccuracyMeters"] == 14.5
    assert gps_inc["locationSource"] == "gps"
    assert "locationRestricted" not in gps_inc

    # 2. Reporting without GPS permission falls back to district centroid safely
    no_gps_resp = client.post(
        "/api/v1/incidents",
        headers=citizen_a["headers"],
        json={
            "title": "Drinking water pipeline leakage",
            "description": "Water supply disrupted across two residential lanes since morning.",
            "category": "supply_shortage",
            "severity": "moderate",
            "district": "Kodagu",
            "ward": "Madikeri Ward 4",
            "address": "Near Old Bus Stand, Madikeri",
            "affectedPeople": 30,
        },
    )
    assert no_gps_resp.status_code == 201
    no_gps_inc = no_gps_resp.get_json()
    assert no_gps_inc["locationSource"] == "district_centroid"
    assert abs(no_gps_inc["latitude"] - 12.4244) < 0.001
    assert abs(no_gps_inc["longitude"] - 75.7382) < 0.001

    # 3. Coordinate & metadata validation rejects bad payloads
    bad_partial = client.post(
        "/api/v1/incidents",
        headers=citizen_a["headers"],
        json={
            "title": "Partial coordinate check",
            "description": "Testing partial coordinates validation error.",
            "category": "road_obstruction",
            "severity": "low",
            "district": "Bengaluru Urban",
            "address": "MG Road",
            "latitude": 12.97,
        },
    )
    assert bad_partial.status_code == 400

    bad_source = client.post(
        "/api/v1/incidents",
        headers=citizen_a["headers"],
        json={
            "title": "Invalid source check",
            "description": "Testing invalid locationSource rejection.",
            "category": "road_obstruction",
            "severity": "low",
            "district": "Bengaluru Urban",
            "address": "MG Road",
            "latitude": 12.97,
            "longitude": 77.59,
            "locationSource": "background_tracker",
        },
    )
    assert bad_source.status_code == 400

    bad_accuracy = client.post(
        "/api/v1/incidents",
        headers=citizen_a["headers"],
        json={
            "title": "Negative accuracy check",
            "description": "Testing negative accuracy rejection.",
            "category": "road_obstruction",
            "severity": "low",
            "district": "Bengaluru Urban",
            "address": "MG Road",
            "latitude": 12.97,
            "longitude": 77.59,
            "locationAccuracyMeters": -5,
        },
    )
    assert bad_accuracy.status_code == 400

    # 4. Responder-only location privacy: another citizen cannot see exact GPS or reporter phone
    cit_b_view = client.get(
        f"/api/v1/incidents/{gps_inc['id']}", headers=citizen_b["headers"]
    ).get_json()
    assert cit_b_view["locationRestricted"] is True
    assert cit_b_view["latitude"] == round(12.971842, 2)
    assert cit_b_view["longitude"] == round(77.641219, 2)
    assert "locationAccuracyMeters" not in cit_b_view
    assert cit_b_view["reporterPhone"] == "Restricted to responders"
    assert cit_b_view["address"] == "Indiranagar Ward 80, Bengaluru Urban"

    # Unassigned volunteer cannot see private exact coordinates of unrelated incidents
    unassigned_vol_view = client.get(
        f"/api/v1/incidents/{gps_inc['id']}", headers=volunteer["headers"]
    ).get_json()
    assert unassigned_vol_view["locationRestricted"] is True

    # Assign volunteer to incident -> assigned Volunteer and Admin get exact coordinates
    vols = client.get("/api/v1/volunteers", headers=admin["headers"]).get_json()
    vol_id = next(v["id"] for v in vols if v["userId"] == volunteer["user"]["id"])
    assign_resp = client.post(
        f"/api/v1/volunteers/{vol_id}/assign",
        headers=admin["headers"],
        json={"incidentId": gps_inc["id"]},
    )
    assert assign_resp.status_code == 200

    for resp_headers in (volunteer["headers"], admin["headers"]):
        detail = client.get(
            f"/api/v1/incidents/{gps_inc['id']}", headers=resp_headers
        ).get_json()
        assert detail["latitude"] == 12.971842
        assert detail["longitude"] == 77.641219
        assert detail["locationAccuracyMeters"] == 14.5
        assert detail["address"] == "12th Main, HAL 2nd Stage, Indiranagar"
        assert "locationRestricted" not in detail

    map_admin = client.get(
        "/api/v1/incidents/map?district=Bengaluru%20Urban", headers=admin["headers"]
    ).get_json()
    assert len(map_admin["incidents"]) == 1
    assert map_admin["incidents"][0]["latitude"] == 12.971842


def test_email_notifications_all_events_dedup_retry_and_failure_isolation(
    app, client, make_user, monkeypatch
):
    app.config["EMAIL_PROVIDER"] = "resend"
    app.config["RESEND_API_KEY"] = "re_test_mock_secret_never_logged"
    app.config["EMAIL_FROM"] = "LIFEGRID Ops <ops@example.in>"
    app.config["EMAIL_RETRY_ATTEMPTS"] = 1

    sent_calls = []

    class FakeResp:
        def __init__(self, status_code, json_data):
            self.status_code = status_code
            self._json = json_data

        def json(self):
            return self._json

    def fake_post(url, headers=None, json=None, timeout=10):
        sent_calls.append({"url": url, "to": json["to"], "subject": json["subject"], "html": json["html"]})
        return FakeResp(200, {"id": f"re_msg_{len(sent_calls)}"})

    monkeypatch.setattr(requests, "post", fake_post)

    citizen = make_user(full_name="Cit Mail", email="cit_mail@example.in", role="citizen", district="Kodagu")
    volunteer = make_user(full_name="Vol Mail", email="vol_mail@example.in", role="volunteer", district="Kodagu")
    admin = make_user(full_name="Adm Mail", email="adm_mail@example.in", role="admin", district="Kodagu")

    # 1 & 2. Incident submission -> citizen confirmation + admin alert
    inc_resp = client.post(
        "/api/v1/incidents",
        headers=citizen["headers"],
        json={
            "title": "Landslide near Madikeri Bypass",
            "description": "Mudslide blocked road access; residents need urgent evacuation.",
            "category": "structural_damage",
            "severity": "critical",
            "district": "Kodagu",
            "ward": "Madikeri South",
            "address": "Bypass Road KM 3",
            "latitude": 12.4244,
            "longitude": 75.7382,
            "affectedPeople": 22,
        },
    )
    assert inc_resp.status_code == 201
    inc = inc_resp.get_json()
    ref = inc["referenceCode"]
    assert any(c["to"] == ["cit_mail@example.in"] and ref in c["subject"] for c in sent_calls)
    assert any(c["to"] == ["adm_mail@example.in"] and ref in c["subject"] for c in sent_calls)

    # 3. Verification notification
    ver_resp = client.patch(
        f"/api/v1/incidents/{inc['id']}/verify",
        headers=admin["headers"],
        json={"action": "verify", "note": "Verified by control room."},
    )
    assert ver_resp.status_code == 200
    assert any(c["to"] == ["cit_mail@example.in"] and "Verified" in c["subject"] for c in sent_calls)

    # 4 & 5. Volunteer assignment -> volunteer email + citizen status email
    vols = client.get("/api/v1/volunteers", headers=admin["headers"]).get_json()
    vol_id = next(v["id"] for v in vols if v["userId"] == volunteer["user"]["id"])
    assign_resp = client.post(
        f"/api/v1/volunteers/{vol_id}/assign",
        headers=admin["headers"],
        json={"incidentId": inc["id"]},
    )
    assert assign_resp.status_code == 200
    assert any(c["to"] == ["vol_mail@example.in"] and "Dispatch" in c["subject"] for c in sent_calls)
    assert any(c["to"] == ["cit_mail@example.in"] and "Dispatched" in c["subject"] for c in sent_calls)

    # 6. Incident resolution confirmation
    res_resp = client.patch(
        f"/api/v1/incidents/{inc['id']}/status",
        headers=volunteer["headers"],
        json={"status": "resolved", "note": "Debris cleared safely."},
    )
    assert res_resp.status_code == 200
    assert any(c["to"] == ["cit_mail@example.in"] and "Resolved" in c["subject"] for c in sent_calls)

    # 7. Resource request status update notification
    req_created = client.post(
        "/api/v1/resources/requests",
        headers=citizen["headers"],
        json={
            "sku": "WATER-20L",
            "itemName": "Potable Water",
            "quantityRequested": 20,
            "targetDistrict": "Kodagu",
            "urgency": "high",
            "incidentId": inc["id"],
        },
    ).get_json()
    rev_resp = client.patch(
        f"/api/v1/resources/requests/{req_created['id']}/review",
        headers=admin["headers"],
        json={"status": "approved", "notes": "Approved for immediate dispatch."},
    )
    assert rev_resp.status_code == 200
    assert any(c["to"] == ["cit_mail@example.in"] and "Approved" in c["subject"] for c in sent_calls)

    # Deduplication check: same dedup_key must not resend
    before_count = len(sent_calls)
    first_send = dispatch_email_notification(
        dedup_key="dedup-unit-test-1",
        event_type="unit_test",
        recipient_email="cit_mail@example.in",
        subject="Dedup Test",
        html_body="<p>Hello</p>",
        text_body="Hello",
    )
    second_send = dispatch_email_notification(
        dedup_key="dedup-unit-test-1",
        event_type="unit_test",
        recipient_email="cit_mail@example.in",
        subject="Dedup Test",
        html_body="<p>Hello</p>",
        text_body="Hello",
    )
    assert first_send["status"] == "accepted"
    assert second_send["status"] == "accepted"
    assert len(sent_calls) == before_count + 1

    # Retry on temporary 503 failure -> succeeds on retry
    attempts_seen = {"n": 0}

    def flaky_post(url, headers=None, json=None, timeout=10):
        attempts_seen["n"] += 1
        if attempts_seen["n"] == 1:
            return FakeResp(503, {"error": "temporary overload"})
        return FakeResp(200, {"id": "re_retry_ok"})

    monkeypatch.setattr(requests, "post", flaky_post)
    retry_res = dispatch_email_notification(
        dedup_key="retry-unit-test-1",
        event_type="retry_test",
        recipient_email="cit_mail@example.in",
        subject="Retry Test",
        html_body="<p>Retry</p>",
        text_body="Retry",
    )
    assert retry_res["status"] == "accepted"
    assert retry_res["attempts"] == 2
    assert retry_res["providerMessageId"] == "re_retry_ok"

    # Complete provider outage must NOT break incident submission and must mark status='failed'
    def down_post(*args, **kwargs):
        raise requests.Timeout("Resend timed out")

    monkeypatch.setattr(requests, "post", down_post)
    outage_inc = client.post(
        "/api/v1/incidents",
        headers=citizen["headers"],
        json={
            "title": "Road tree fall during outage",
            "description": "Testing that email failure never blocks incident reporting.",
            "category": "road_obstruction",
            "severity": "high",
            "district": "Kodagu",
            "address": "College Road",
            "latitude": 12.42,
            "longitude": 75.74,
        },
    )
    assert outage_inc.status_code == 201
    created_ref = outage_inc.get_json()["referenceCode"]
    failed_logs = EmailDeliveryLog.query.filter_by(reference_code=created_ref).all()
    assert len(failed_logs) >= 1
    assert all(log.status == "failed" for log in failed_logs)
    assert all("re_test_mock_secret_never_logged" not in (log.error_summary or "") for log in failed_logs)

    # Disabled provider never claims 'sent'
    app.config["EMAIL_PROVIDER"] = "disabled"
    skipped = dispatch_email_notification(
        dedup_key="disabled-unit-test-1",
        event_type="disabled_test",
        recipient_email="cit_mail@example.in",
        subject="Disabled Test",
        html_body="<p>Disabled</p>",
        text_body="Disabled",
    )
    assert skipped["status"] == "skipped"
    assert Incident.query.filter_by(reference_code=created_ref).first() is not None
