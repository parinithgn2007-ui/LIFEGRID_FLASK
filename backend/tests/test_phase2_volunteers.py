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


def test_admin_volunteer_call_poll_and_acceptance_without_profile_mutation(client, make_user):
    citizen = make_user(full_name="Poll Reporter", email="poll-citizen@example.in", role="citizen", district="Kodagu")
    vol1 = make_user(full_name="Poll Responder One", email="poll-vol1@example.in", role="volunteer", district="Kodagu")
    vol2 = make_user(full_name="Poll Responder Two", email="poll-vol2@example.in", role="volunteer", district="Kodagu")
    admin = make_user(full_name="Poll Admin", email="poll-admin@example.in", role="admin", district="Kodagu")

    incident_response = client.post(
        "/api/v1/incidents",
        headers=citizen["headers"],
        json={
            "title": "Madikeri flood volunteer call",
            "description": "Flood water is blocking access to nearby homes and roads.",
            "category": "flood_waterlogging",
            "severity": "high",
            "district": "Kodagu",
            "ward": "Madikeri",
            "address": "Madikeri Main Road",
            "latitude": 12.421,
            "longitude": 75.739,
            "affectedPeople": 25,
        },
    )
    assert incident_response.status_code == 201
    incident = incident_response.get_json()

    verify_response = client.patch(
        f"/api/v1/incidents/{incident['id']}/verify",
        headers=admin["headers"],
        json={"action": "verify"},
    )
    assert verify_response.status_code == 200

    vol1_profile = client.get("/api/v1/volunteers/me", headers=vol1["headers"]).get_json()
    vol2_profile = client.get("/api/v1/volunteers/me", headers=vol2["headers"]).get_json()

    unauthorized = client.post(
        f"/api/v1/volunteers/incidents/{incident['id']}/call",
        headers=citizen["headers"],
        json={"requiredVolunteers": 2},
    )
    assert unauthorized.status_code == 403

    created = client.post(
        f"/api/v1/volunteers/incidents/{incident['id']}/call",
        headers=admin["headers"],
        json={"requiredVolunteers": 2},
    )
    assert created.status_code == 201
    assert created.get_json()["requiredVolunteers"] == 2
    assert created.get_json()["acceptedVolunteers"] == 0
    assert created.get_json()["remainingVolunteers"] == 2

    accepted_one = client.post(
        f"/api/v1/volunteers/me/incidents/{incident['id']}/accept",
        headers=vol1["headers"],
    )
    assert accepted_one.status_code == 200
    assert accepted_one.get_json()["acceptedVolunteers"] == 1
    assert accepted_one.get_json()["remainingVolunteers"] == 1

    duplicate = client.post(
        f"/api/v1/volunteers/me/incidents/{incident['id']}/accept",
        headers=vol1["headers"],
    )
    assert duplicate.status_code == 409

    accepted_two = client.post(
        f"/api/v1/volunteers/me/incidents/{incident['id']}/accept",
        headers=vol2["headers"],
    )
    assert accepted_two.status_code == 200
    assert accepted_two.get_json()["acceptedVolunteers"] == 2
    assert accepted_two.get_json()["remainingVolunteers"] == 0
    assert accepted_two.get_json()["isOpen"] is False

    # Poll acceptance only records the response; it does not change volunteer profile availability.
    refreshed_vol1 = client.get("/api/v1/volunteers/me", headers=vol1["headers"]).get_json()
    refreshed_vol2 = client.get("/api/v1/volunteers/me", headers=vol2["headers"]).get_json()
    assert refreshed_vol1["availability"] == vol1_profile["availability"] == "available"
    assert refreshed_vol2["availability"] == vol2_profile["availability"] == "available"

    full_call = client.post(
        f"/api/v1/volunteers/me/incidents/{incident['id']}/accept",
        headers=vol1["headers"],
    )
    assert full_call.status_code == 409
