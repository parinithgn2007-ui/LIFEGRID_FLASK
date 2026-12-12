def test_resources_requests_radar_and_notifications(client, make_user):
    citizen = make_user(full_name="Citizen", email="res_cit@example.in", role="citizen", district="Kodagu")
    volunteer = make_user(full_name="Volunteer", email="res_vol@example.in", role="volunteer", district="Kodagu")
    admin = make_user(full_name="Admin", email="res_adm@example.in", role="admin")

    # Admin creates a supply hub; citizen/volunteer cannot
    hub_payload = {
        "name": "Mysuru Regional Reserve",
        "district": "Mysuru",
        "address": "Bannimantap Depot",
        "latitude": 12.31,
        "longitude": 76.65,
        "coordinatorName": "Suresh",
        "contactPhone": "+91 82124 00112",
        "items": [
            {
                "sku": "WATER-20L",
                "name": "20L Potable Water Canisters",
                "unit": "canisters",
                "quantityAvailable": 500,
                "minimumThreshold": 300,
            }
        ],
    }
    assert (
        client.post("/api/v1/resources/hubs", headers=citizen["headers"], json=hub_payload).status_code
        == 403
    )
    hub_resp = client.post("/api/v1/resources/hubs", headers=admin["headers"], json=hub_payload)
    assert hub_resp.status_code == 201
    hub = hub_resp.get_json()
    assert hub["readinessStatus"] == "nominal"

    # Admin allocates 250 canisters -> quantity drops to 250 (< 300 threshold => low_stock)
    assert (
        client.post(
            "/api/v1/resources/allocate",
            headers=volunteer["headers"],
            json={"hubId": hub["id"], "sku": "WATER-20L", "quantity": 50, "targetDistrict": "Kodagu"},
        ).status_code
        == 403
    )
    alloc_resp = client.post(
        "/api/v1/resources/allocate",
        headers=admin["headers"],
        json={"hubId": hub["id"], "sku": "WATER-20L", "quantity": 250, "targetDistrict": "Kodagu"},
    )
    assert alloc_resp.status_code == 200
    assert alloc_resp.get_json()["readinessStatus"] == "low_stock"
    assert alloc_resp.get_json()["items"][0]["quantityAvailable"] == 250

    # Allocating more than available fails with 400
    over_alloc = client.post(
        "/api/v1/resources/allocate",
        headers=admin["headers"],
        json={"hubId": hub["id"], "sku": "WATER-20L", "quantity": 999, "targetDistrict": "Kodagu"},
    )
    assert over_alloc.status_code == 400

    # Citizen submits a resource request; Admin fulfills it from the hub
    req_resp = client.post(
        "/api/v1/resources/requests",
        headers=citizen["headers"],
        json={
            "sku": "WATER-20L",
            "itemName": "20L Potable Water Canisters",
            "quantityRequested": 100,
            "targetDistrict": "Kodagu",
            "urgency": "critical",
        },
    )
    assert req_resp.status_code == 201
    req_data = req_resp.get_json()
    assert req_data["status"] == "pending"

    assert (
        client.patch(
            f"/api/v1/resources/requests/{req_data['id']}/review",
            headers=citizen["headers"],
            json={"status": "fulfilled", "hubId": hub["id"]},
        ).status_code
        == 403
    )

    fulfill_resp = client.patch(
        f"/api/v1/resources/requests/{req_data['id']}/review",
        headers=admin["headers"],
        json={"status": "fulfilled", "hubId": hub["id"], "notes": "Dispatched on morning truck."},
    )
    assert fulfill_resp.status_code == 200
    assert fulfill_resp.get_json()["status"] == "fulfilled"

    # Hub stock should now be 150 (< 300 * 0.6 = 180 => critical_deficit)
    hubs_after = client.get("/api/v1/resources/hubs", headers=citizen["headers"]).get_json()
    assert hubs_after[0]["items"][0]["quantityAvailable"] == 150
    assert hubs_after[0]["readinessStatus"] == "critical_deficit"

    # Admin creates a Relief Gap Zone; all roles can read /radar/gaps
    gap_resp = client.post(
        "/api/v1/radar/gaps",
        headers=admin["headers"],
        json={
            "district": "Kodagu",
            "talukOrWard": "Madikeri South",
            "populationAtRisk": 1200,
            "activeIncidents": 2,
            "nearestHubDistanceKm": 18.0,
            "responseLatencyMinutes": 45,
            "supplyCoveragePercent": 38,
            "gapSeverity": "severe",
            "primaryShortage": "Potable Water",
            "recommendedAction": "Dispatch 300 water canisters.",
            "latitude": 12.42,
            "longitude": 75.73,
        },
    )
    assert gap_resp.status_code == 201

    # Citizen notifications: received fulfillment notice; mark one & mark all read
    cit_notifs = client.get("/api/v1/notifications", headers=citizen["headers"])
    assert cit_notifs.status_code == 200
    notif_list = cit_notifs.get_json()
    assert len(notif_list) >= 1
    first_id = notif_list[0]["id"]

    mark_one = client.patch(
        f"/api/v1/notifications/{first_id}/read", headers=citizen["headers"]
    )
    assert mark_one.status_code == 200
    assert mark_one.get_json()["read"] is True

    # Admin notifications exist and read-all marks them read
    adm_notifs = client.get("/api/v1/notifications", headers=admin["headers"]).get_json()
    assert any(not n["read"] for n in adm_notifs)
    read_all = client.patch("/api/v1/notifications/read-all", headers=admin["headers"])
    assert read_all.status_code == 200
    assert read_all.get_json()["updatedCount"] >= 1


def test_all_five_dashboard_get_endpoints_work_for_all_authenticated_roles(client, make_user):
    endpoints = [
        "/api/v1/incidents",
        "/api/v1/volunteers",
        "/api/v1/resources/hubs",
        "/api/v1/radar/gaps",
        "/api/v1/notifications",
    ]

    # Unauthenticated calls must return 401
    for ep in endpoints:
        assert client.get(ep).status_code == 401

    for role in ("citizen", "volunteer", "admin"):
        actor = make_user(
            full_name=f"{role.title()} User",
            email=f"{role}_dash@example.in",
            role=role,
        )
        for ep in endpoints:
            resp = client.get(ep, headers=actor["headers"])
            assert resp.status_code == 200, f"{role} failed on {ep}: {resp.get_json()}"
            assert isinstance(resp.get_json(), list)
