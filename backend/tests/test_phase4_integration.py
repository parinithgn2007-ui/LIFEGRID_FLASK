from io import BytesIO
from PIL import Image


def test_end_to_end_three_role_frontend_backend_workflow(client, make_user):
    """Verify the full multi-role operational flow matching frontend lifegridApi contracts."""
    origin_headers = {"Origin": "http://localhost:3000"}

    # 1. Health endpoint reachable with CORS
    health = client.get("/api/v1/health", headers=origin_headers)
    assert health.status_code == 200
    assert health.headers.get("Access-Control-Allow-Origin") == "http://localhost:3000"
    assert health.get_json()["status"] == "ok"

    # 2. Register citizen, volunteer, and admin users
    citizen = make_user(
        full_name="Ananya Citizen",
        email="e2e_citizen@example.in",
        role="citizen",
        district="Kodagu",
    )
    volunteer = make_user(
        full_name="Karthik Volunteer",
        email="e2e_volunteer@example.in",
        role="volunteer",
        district="Kodagu",
        skills=["Swift Water Rescue", "First Aid"],
    )
    admin = make_user(
        full_name="Meenakshi Admin",
        email="e2e_admin@example.in",
        role="admin",
        district="Bengaluru Urban",
    )

    # 3. Verify GET /auth/me hydration for each role
    for actor in (citizen, volunteer, admin):
        me = client.get("/api/v1/auth/me", headers=actor["headers"])
        assert me.status_code == 200
        assert me.get_json()["id"] == actor["user"]["id"]
        assert me.get_json()["role"] == actor["user"]["role"]

    # 4. Admin seeds supply hub & relief gap zone
    hub = client.post(
        "/api/v1/resources/hubs",
        headers=admin["headers"],
        json={
            "name": "Kodagu Forward Relief Base",
            "district": "Kodagu",
            "address": "FMC Ground, Madikeri",
            "latitude": 12.4201,
            "longitude": 75.7397,
            "coordinatorName": "Raghavendra",
            "contactPhone": "+91 82722 25001",
            "items": [
                {
                    "sku": "WATER-20L",
                    "name": "20L Potable Water Canisters",
                    "unit": "canisters",
                    "quantityAvailable": 300,
                    "minimumThreshold": 200,
                }
            ],
        },
    ).get_json()

    gap_resp = client.post(
        "/api/v1/radar/gaps",
        headers=admin["headers"],
        json={
            "district": "Kodagu",
            "talukOrWard": "Madikeri South",
            "populationAtRisk": 950,
            "activeIncidents": 1,
            "nearestHubDistanceKm": 12.4,
            "responseLatencyMinutes": 42,
            "supplyCoveragePercent": 45,
            "gapSeverity": "severe",
            "primaryShortage": "Potable Water",
            "recommendedAction": "Dispatch 100 canisters to Madikeri South.",
            "latitude": 12.4244,
            "longitude": 75.7382,
        },
    )
    assert gap_resp.status_code == 201

    # 5. Citizen runs AI image & classification assist, then submits incident
    img_buf = BytesIO()
    Image.new("RGB", (40, 40), color=(30, 80, 140)).save(img_buf, format="PNG")
    img_buf.seek(0)
    img_ai = client.post(
        "/api/v1/ai/analyze-image",
        headers=citizen["headers"],
        data={"image": (img_buf, "flood_street.png", "image/png")},
        content_type="multipart/form-data",
    )
    assert img_ai.status_code == 200

    cls_ai = client.post(
        "/api/v1/ai/classify",
        headers=citizen["headers"],
        json={"text": "Floodwater trapped families near Madikeri bus stand", "district": "Kodagu"},
    )
    assert cls_ai.status_code == 200
    assert cls_ai.get_json()["advisoryOnly"] is True

    inc = client.post(
        "/api/v1/incidents",
        headers=citizen["headers"],
        json={
            "title": "Madikeri bus stand flooding",
            "description": "4 feet rainwater blocking residential lane and elderly residents stranded.",
            "category": "flood_waterlogging",
            "severity": "critical",
            "district": "Kodagu",
            "ward": "Madikeri South",
            "address": "Bus Stand Lane",
            "latitude": 12.4244,
            "longitude": 75.7382,
            "affectedPeople": 40,
        },
    ).get_json()
    assert inc["verificationStatus"] == "pending"
    assert inc["status"] == "reported"

    # 6. Citizen cannot verify incident, assign volunteer, or allocate stock
    assert (
        client.patch(
            f"/api/v1/incidents/{inc['id']}/verify",
            headers=citizen["headers"],
            json={"action": "verify"},
        ).status_code
        == 403
    )

    # 7. Admin verifies incident -> AI smart-match suggests volunteer -> Admin approves dispatch
    verified = client.patch(
        f"/api/v1/incidents/{inc['id']}/verify",
        headers=admin["headers"],
        json={"action": "verify", "note": "Verified by district SEOC."},
    ).get_json()
    assert verified["verificationStatus"] == "verified"
    assert verified["status"] == "triaged"

    matches = client.post("/api/v1/ai/smart-match", headers=admin["headers"]).get_json()
    assert len(matches) == 1
    suggested_vol_id = matches[0]["suggestedVolunteerId"]

    # Volunteer is matched by userId in /volunteers list
    vols = client.get("/api/v1/volunteers", headers=volunteer["headers"]).get_json()
    matched_vol = next(v for v in vols if v["userId"] == volunteer["user"]["id"])
    assert matched_vol["id"] == suggested_vol_id

    assign_res = client.post(
        f"/api/v1/volunteers/{suggested_vol_id}/assign",
        headers=admin["headers"],
        json={"incidentId": inc["id"]},
    )
    assert assign_res.status_code == 200
    assert assign_res.get_json()["incident"]["status"] == "dispatched"

    # 8. Volunteer submits field status update and marks incident resolved
    in_prog = client.patch(
        f"/api/v1/incidents/{inc['id']}/status",
        headers=volunteer["headers"],
        json={"status": "in_progress", "note": "Team arrived and evacuating."},
    )
    assert in_prog.status_code == 200

    resolved = client.patch(
        f"/api/v1/incidents/{inc['id']}/status",
        headers=volunteer["headers"],
        json={"status": "resolved", "note": "All residents moved to shelter."},
    )
    assert resolved.status_code == 200
    assert resolved.get_json()["status"] == "resolved"

    # 9. Citizen submits resource request; Admin fulfills it and verifies stock deduction
    req_created = client.post(
        "/api/v1/resources/requests",
        headers=citizen["headers"],
        json={
            "sku": "WATER-20L",
            "itemName": "20L Potable Water Canisters",
            "quantityRequested": 120,
            "targetDistrict": "Kodagu",
            "urgency": "critical",
            "incidentId": inc["id"],
        },
    ).get_json()

    fulfilled = client.patch(
        f"/api/v1/resources/requests/{req_created['id']}/review",
        headers=admin["headers"],
        json={"status": "fulfilled", "hubId": hub["id"]},
    )
    assert fulfilled.status_code == 200
    assert fulfilled.get_json()["status"] == "fulfilled"

    hubs_after = client.get("/api/v1/resources/hubs", headers=citizen["headers"]).get_json()
    assert hubs_after[0]["items"][0]["quantityAvailable"] == 180
    assert hubs_after[0]["readinessStatus"] == "low_stock"

    # 10. Notifications mark-one and mark-all read work cleanly
    cit_notifs = client.get("/api/v1/notifications", headers=citizen["headers"]).get_json()
    assert len(cit_notifs) >= 1
    assert (
        client.patch(
            f"/api/v1/notifications/{cit_notifs[0]['id']}/read",
            headers=citizen["headers"],
        ).status_code
        == 200
    )
    assert (
        client.patch(
            "/api/v1/notifications/read-all",
            headers=citizen["headers"],
        ).status_code
        == 200
    )
