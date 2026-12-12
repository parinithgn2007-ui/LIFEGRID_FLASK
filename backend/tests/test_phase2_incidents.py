def _incident_payload(**overrides):
    base = {
        "title": "Outer Ring Road floodwater obstruction",
        "description": "Two lanes submerged near EcoSpace junction blocking ambulances.",
        "category": "flood_waterlogging",
        "severity": "critical",
        "district": "Bengaluru Urban",
        "ward": "Bellandur Ward 150",
        "address": "ORR Service Road, Bellandur",
        "latitude": 12.9279,
        "longitude": 77.6762,
        "affectedPeople": 65,
    }
    base.update(overrides)
    return base


def test_incident_submission_verification_and_status_lifecycle(client, make_user):
    citizen = make_user(full_name="Citizen Reporter", email="cit@example.in", role="citizen")
    volunteer = make_user(
        full_name="Field Volunteer",
        email="vol@example.in",
        role="volunteer",
        district="Bengaluru Urban",
    )
    admin = make_user(full_name="SEOC Admin", email="adm@example.in", role="admin")

    # Citizen submits incident; server enforces reported + pending verification
    create_resp = client.post(
        "/api/v1/incidents",
        headers=citizen["headers"],
        json=_incident_payload(status="resolved", verificationStatus="verified"),
    )
    assert create_resp.status_code == 201
    inc = create_resp.get_json()
    assert inc["status"] == "reported"
    assert inc["verificationStatus"] == "pending"
    assert inc["referenceCode"].startswith("INC-2026-KA-")
    assert len(inc["timeline"]) == 1

    inc_id = inc["id"]

    # Non-admins cannot verify or reject incidents
    assert (
        client.patch(
            f"/api/v1/incidents/{inc_id}/verify",
            headers=citizen["headers"],
            json={"action": "verify"},
        ).status_code
        == 403
    )
    assert (
        client.patch(
            f"/api/v1/incidents/{inc_id}/verify",
            headers=volunteer["headers"],
            json={"action": "verify"},
        ).status_code
        == 403
    )

    # Admin verifies incident -> transitions reported -> triaged
    verify_resp = client.patch(
        f"/api/v1/incidents/{inc_id}/verify",
        headers=admin["headers"],
        json={"action": "verify", "note": "Confirmed via traffic control feed."},
    )
    assert verify_resp.status_code == 200
    verified = verify_resp.get_json()
    assert verified["verificationStatus"] == "verified"
    assert verified["status"] == "triaged"
    assert len(verified["timeline"]) == 2

    # Citizen cannot update operational status
    assert (
        client.patch(
            f"/api/v1/incidents/{inc_id}/status",
            headers=citizen["headers"],
            json={"status": "resolved", "note": "Citizen attempt"},
        ).status_code
        == 403
    )

    # Volunteer in same district picks up triaged incident -> in_progress -> resolved
    vol_in_prog = client.patch(
        f"/api/v1/incidents/{inc_id}/status",
        headers=volunteer["headers"],
        json={"status": "in_progress", "note": "Team arrived on site with pumps."},
    )
    assert vol_in_prog.status_code == 200
    assert vol_in_prog.get_json()["status"] == "in_progress"
    assert vol_in_prog.get_json()["assignedVolunteerId"]

    vol_resolve = client.patch(
        f"/api/v1/incidents/{inc_id}/status",
        headers=volunteer["headers"],
        json={"status": "resolved", "note": "Water drained and lane cleared."},
    )
    assert vol_resolve.status_code == 200
    assert vol_resolve.get_json()["status"] == "resolved"

    # Timeline endpoint returns full audit trail
    tl_resp = client.get(f"/api/v1/incidents/{inc_id}/timeline", headers=citizen["headers"])
    assert tl_resp.status_code == 200
    assert len(tl_resp.get_json()) == 4

    # Map endpoint returns incidents & layers
    map_resp = client.get(
        "/api/v1/incidents/map?district=Bengaluru%20Urban", headers=citizen["headers"]
    )
    assert map_resp.status_code == 200
    map_data = map_resp.get_json()
    assert len(map_data["incidents"]) == 1
    assert len(map_data["volunteers"]) == 1


def test_incident_rejection_and_validation(client, make_user):
    citizen = make_user(full_name="Cit Two", email="cit2@example.in", role="citizen")
    admin = make_user(full_name="Admin Two", email="adm2@example.in", role="admin")

    bad_coords = client.post(
        "/api/v1/incidents",
        headers=citizen["headers"],
        json=_incident_payload(latitude=120.0),
    )
    assert bad_coords.status_code == 400

    created = client.post(
        "/api/v1/incidents",
        headers=citizen["headers"],
        json=_incident_payload(),
    ).get_json()

    reject_resp = client.patch(
        f"/api/v1/incidents/{created['id']}/verify",
        headers=admin["headers"],
        json={"action": "reject", "note": "Duplicate false alarm."},
    )
    assert reject_resp.status_code == 200
    assert reject_resp.get_json()["verificationStatus"] == "rejected"
