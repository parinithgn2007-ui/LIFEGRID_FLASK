def test_volunteer_profile_linking_assignment_and_availability(client, make_user):
    citizen = make_user(full_name="Citizen", email="c_vol@example.in", role="citizen")
    vol1 = make_user(
        full_name="Responder One",
        email="vol1@example.in",
        role="volunteer",
        district="Kodagu",
    )
    vol2 = make_user(
        full_name="Responder Two",
        email="vol2@example.in",
        role="volunteer",
        district="Kodagu",
    )
    admin = make_user(full_name="Admin", email="adm_vol@example.in", role="admin")

    # Citizen cannot access /volunteers/me
    assert client.get("/api/v1/volunteers/me", headers=citizen["headers"]).status_code == 403

    # Volunteer updates own linked profile
    me_patch = client.patch(
        "/api/v1/volunteers/me",
        headers=vol1["headers"],
        json={
            "roleTitle": "Swift Water Lead",
            "skills": ["Swift Water Rescue", "First Aid"],
            "latitude": 12.4244,
            "longitude": 75.7382,
        },
    )
    assert me_patch.status_code == 200
    v1_profile = me_patch.get_json()
    assert v1_profile["userId"] == vol1["user"]["id"]
    assert v1_profile["roleTitle"] == "Swift Water Lead"

    v2_profile = client.get("/api/v1/volunteers/me", headers=vol2["headers"]).get_json()

    # Volunteer cannot modify another volunteer's availability
    assert (
        client.patch(
            f"/api/v1/volunteers/{v2_profile['id']}/availability",
            headers=vol1["headers"],
            json={"availability": "off_duty"},
        ).status_code
        == 403
    )

    # Volunteer can update own availability
    own_avail = client.patch(
        f"/api/v1/volunteers/{v1_profile['id']}/availability",
        headers=vol1["headers"],
        json={"availability": "available"},
    )
    assert own_avail.status_code == 200
    assert own_avail.get_json()["availability"] == "available"

    # Create incident and test assignment RBAC
    incident = client.post(
        "/api/v1/incidents",
        headers=citizen["headers"],
        json={
            "title": "Madikeri bridge waterlogging",
            "description": "High flow over low-lying bridge cutting off 30 households.",
            "category": "flood_waterlogging",
            "severity": "high",
            "district": "Kodagu",
            "ward": "Madikeri South",
            "address": "Talacauvery Approach",
            "latitude": 12.421,
            "longitude": 75.739,
            "affectedPeople": 30,
        },
    ).get_json()

    # Non-admin cannot assign volunteer
    assert (
        client.post(
            f"/api/v1/volunteers/{v1_profile['id']}/assign",
            headers=vol1["headers"],
            json={"incidentId": incident["id"]},
        ).status_code
        == 403
    )

    # Admin assigns volunteer
    assign_resp = client.post(
        f"/api/v1/volunteers/{v1_profile['id']}/assign",
        headers=admin["headers"],
        json={"incidentId": incident["id"]},
    )
    assert assign_resp.status_code == 200
    body = assign_resp.get_json()
    assert body["volunteer"]["availability"] == "on_mission"
    assert body["volunteer"]["activeIncidentId"] == incident["id"]
    assert body["incident"]["status"] == "dispatched"
    assert body["incident"]["verificationStatus"] == "verified"
    assert body["incident"]["assignedVolunteerId"] == v1_profile["id"]

    # Volunteer cannot assign another volunteer via incident status endpoint
    assert (
        client.patch(
            f"/api/v1/incidents/{incident['id']}/status",
            headers=vol1["headers"],
            json={
                "status": "dispatched",
                "note": "Attempting reassignment",
                "assignedVolunteerId": v2_profile["id"],
            },
        ).status_code
        == 403
    )
