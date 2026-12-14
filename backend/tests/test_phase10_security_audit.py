import requests
from flask_jwt_extended import create_access_token

from app import _parse_admin_emails
from app.extensions import db
from app.models import EmailDeliveryLog, Notification, User, VolunteerProfile


def test_admin_registration_blocked_and_allowlist_enforced(app, client, make_user):
    # Public registration with role=admin is always rejected with 403
    reg_admin = client.post(
        "/api/v1/auth/register",
        json={
            "fullName": "Unauthorized Admin",
            "email": "rogue-admin@example.in",
            "phone": "+91 98450 99999",
            "password": "Password123!",
            "role": "admin",
            "district": "Bengaluru Urban",
        },
    )
    assert reg_admin.status_code == 403

    # Self-service escalation via PATCH /auth/me cannot elevate role
    citizen = make_user(full_name="Citizen", email="cit_sec@example.in", role="citizen")
    me_resp = client.patch(
        "/api/v1/auth/me",
        headers=citizen["headers"],
        json={"fullName": "Citizen Updated", "role": "admin"},
    )
    assert me_resp.status_code == 200
    assert me_resp.get_json()["role"] == "citizen"

    # Citizens cannot access admin user-management routes
    assert client.get("/api/v1/auth/users", headers=citizen["headers"]).status_code == 403
    assert (
        client.patch(
            f"/api/v1/auth/users/{citizen['user']['id']}",
            headers=citizen["headers"],
            json={"role": "admin"},
        ).status_code
        == 403
    )

    # Authorized admin cannot promote an unallowlisted email to admin
    admin = make_user(full_name="Chief Admin", email="chief_sec@example.in", role="admin")
    promote_resp = client.patch(
        f"/api/v1/auth/users/{citizen['user']['id']}",
        headers=admin["headers"],
        json={"role": "admin"},
    )
    assert promote_resp.status_code == 403

    # Direct DB admin account outside AUTHORIZED_ADMIN_EMAILS cannot log in or hit admin APIs
    rogue = User(
        full_name="Unlisted Admin",
        email="unlisted@example.in",
        phone="+91 98450 88888",
        role="admin",
        district="Bengaluru Urban",
        state="Karnataka",
        preferred_language="en",
        is_active=True,
    )
    rogue.set_password("StrongPass123!")
    db.session.add(rogue)
    db.session.commit()

    login_rogue = client.post(
        "/api/v1/auth/login",
        json={"email": "unlisted@example.in", "password": "StrongPass123!"},
    )
    assert login_rogue.status_code == 403

    forged_token = create_access_token(identity=rogue.id, additional_claims={"role": "admin"})
    forged_headers = {"Authorization": f"Bearer {forged_token}"}
    assert client.get("/api/v1/auth/users", headers=forged_headers).status_code == 403
    assert client.get("/api/v1/notifications/email-logs", headers=forged_headers).status_code == 403


def test_provision_admin_cli_requires_allowlist_and_env_password(app, client, monkeypatch):
    runner = app.test_cli_runner()

    # Unallowlisted email rejected by CLI
    monkeypatch.setenv("ADMIN_PROVISION_PASSWORD", "VeryStrongAdminPass123!")
    bad = runner.invoke(
        args=["provision-admin", "--email", "not-allowed@example.in", "--name", "Blocked"]
    )
    assert bad.exit_code != 0
    assert "AUTHORIZED_ADMIN_EMAILS" in bad.output

    # Allowlisted email succeeds cleanly
    app.config["AUTHORIZED_ADMIN_EMAILS"] = ["cli-admin@example.in"]
    ok = runner.invoke(
        args=["provision-admin", "--email", "cli-admin@example.in", "--name", "CLI Admin"]
    )
    assert ok.exit_code == 0, ok.output
    assert "cli-admin@example.in" in ok.output

    login = client.post(
        "/api/v1/auth/login",
        json={"email": "cli-admin@example.in", "password": "VeryStrongAdminPass123!"},
    )
    assert login.status_code == 200
    assert login.get_json()["user"]["role"] == "admin"

    # Existing user accounts must never be silently modified or promoted by provisioning
    existing_cit = User(
        full_name="Existing Cit",
        email="existing-cli@example.in",
        phone="+91 98450 77777",
        role="citizen",
        district="Bengaluru Urban",
        state="Karnataka",
        preferred_language="en",
        is_active=True,
    )
    existing_cit.set_password("OriginalPass123!")
    db.session.add(existing_cit)
    db.session.commit()

    app.config["AUTHORIZED_ADMIN_EMAILS"] = [
        "cli-admin@example.in",
        "existing-cli@example.in",
        "rollback-cli@example.in",
    ]
    dup_res = runner.invoke(
        args=["provision-admin", "--email", "  EXISTING-CLI@Example.IN ", "--name", "Overwrite"]
    )
    assert dup_res.exit_code != 0
    assert "already exists" in dup_res.output
    db.session.refresh(existing_cit)
    assert existing_cit.role == "citizen"
    assert existing_cit.check_password("OriginalPass123!")

    # Short password rejected (<10 chars)
    monkeypatch.setenv("ADMIN_PROVISION_PASSWORD", "short")
    weak_res = runner.invoke(
        args=["provision-admin", "--email", "rollback-cli@example.in"]
    )
    assert weak_res.exit_code != 0

    # Database commit failure rolls back cleanly without persisting partial record
    monkeypatch.setenv("ADMIN_PROVISION_PASSWORD", "VeryStrongAdminPass123!")

    def _failing_commit():
        raise RuntimeError("Simulated DB error")

    monkeypatch.setattr(db.session, "commit", _failing_commit)
    err_res = runner.invoke(
        args=["provision-admin", "--email", "rollback-cli@example.in"]
    )
    assert err_res.exit_code != 0
    assert "could not be created" in err_res.output
    monkeypatch.undo()
    assert User.query.filter_by(email="rollback-cli@example.in").first() is None


def test_incident_emails_target_citizen_and_authorized_admins_only_never_volunteers(
    app, client, make_user, monkeypatch
):
    admin = make_user(full_name="Auth Admin", email="auth-admin@example.in", role="admin")
    citizen = make_user(full_name="Reporter Cit", email="rep-cit@example.in", role="citizen")
    volunteer = make_user(
        full_name="Field Vol",
        email="field-vol@example.in",
        role="volunteer",
        district="Bengaluru Urban",
    )

    # Extra unallowlisted/inactive admin rows must NEVER receive admin alert emails
    unallowlisted_admin = User(
        full_name="Unlisted Admin",
        email="unlisted-alert@example.in",
        phone="+91 98450 22222",
        role="admin",
        district="Bengaluru Urban",
        is_active=True,
    )
    unallowlisted_admin.set_password("Password123!")
    db.session.add(unallowlisted_admin)
    db.session.commit()

    sent_payloads: list[dict] = []

    class _OkResend:
        status_code = 200

        def json(self):
            return {"id": f"re_msg_{len(sent_payloads) + 1}"}

    def _mock_post(url, headers=None, json=None, timeout=10):
        sent_payloads.append(json)
        return _OkResend()

    app.config["EMAIL_PROVIDER"] = "resend"
    app.config["RESEND_API_KEY"] = "re_test_mock_key_123456"
    app.config["EMAIL_FROM"] = "LIFEGRID <ops@verified.lifegrid.in>"
    monkeypatch.setattr(requests, "post", _mock_post)

    inc_resp = client.post(
        "/api/v1/incidents",
        headers=citizen["headers"],
        json={
            "title": "Substation transformer waterlogging",
            "description": "Rising storm drain water approaching feeder junction.",
            "category": "power_outage",
            "severity": "critical",
            "district": "Bengaluru Urban",
            "ward": "Indiranagar",
            "address": "100 Feet Road",
            "latitude": 12.9784,
            "longitude": 77.6408,
            "affectedPeople": 120,
        },
    )
    assert inc_resp.status_code == 201
    inc = inc_resp.get_json()

    recipients = {p["to"][0] for p in sent_payloads}
    assert "rep-cit@example.in" in recipients
    assert "auth-admin@example.in" in recipients
    assert "unlisted-alert@example.in" not in recipients
    assert "field-vol@example.in" not in recipients

    # Assign volunteer and then send an admin dispatch update -> volunteer receives both assignment & dispatch update emails
    vol_profile = VolunteerProfile.query.filter_by(user_id=volunteer["user"]["id"]).first()
    assert vol_profile is not None
    assign_resp = client.post(
        f"/api/v1/volunteers/{vol_profile.id}/assign",
        headers=admin["headers"],
        json={"incidentId": inc["id"]},
    )
    assert assign_resp.status_code == 200
    assert any(p["to"][0] == "field-vol@example.in" for p in sent_payloads)

    count_before_dispatch_update = len(sent_payloads)
    upd_resp = client.patch(
        f"/api/v1/incidents/{inc['id']}/status",
        headers=admin["headers"],
        json={"status": "in_progress", "note": "Reroute to east feeder gate for safety briefing."},
    )
    assert upd_resp.status_code == 200
    new_recipients = [p["to"][0] for p in sent_payloads[count_before_dispatch_update:]]
    assert "field-vol@example.in" in new_recipients
    assert "rep-cit@example.in" in new_recipients


def test_resend_403_logs_diagnostic_safely_and_does_not_break_incident_submission(
    app, client, make_user, monkeypatch
):
    make_user(full_name="Admin 403", email="admin403@example.in", role="admin")
    citizen = make_user(full_name="Cit 403", email="cit403@example.in", role="citizen")

    class _ForbiddenResend:
        status_code = 403

        def json(self):
            return {
                "statusCode": 403,
                "name": "validation_error",
                "message": "You can only send testing emails to your own email address.",
            }

    app.config["EMAIL_PROVIDER"] = "resend"
    app.config["RESEND_API_KEY"] = "re_secret_test_value_should_not_leak"
    app.config["EMAIL_FROM"] = "LIFEGRID <onboarding@resend.dev>"
    monkeypatch.setattr(requests, "post", lambda *a, **kw: _ForbiddenResend())

    resp = client.post(
        "/api/v1/incidents",
        headers=citizen["headers"],
        json={
            "title": "Culvert blockage near ring road",
            "description": "Blocked stormwater drain flooding service lane.",
            "category": "flood_waterlogging",
            "severity": "high",
            "district": "Bengaluru Urban",
            "ward": "HSR Layout",
            "address": "Agara Junction",
            "latitude": 12.9234,
            "longitude": 77.6489,
            "affectedPeople": 18,
        },
    )
    assert resp.status_code == 201

    logs = EmailDeliveryLog.query.filter(
        EmailDeliveryLog.event_type.in_(
            ["incident_submitted_citizen", "incident_submitted_admin"]
        )
    ).all()
    assert len(logs) == 2
    for row in logs:
        assert row.status == "failed"
        assert row.attempts == 1
        assert row.error_summary is not None
        assert "HTTP 403" in row.error_summary
        assert "Verify your sending domain in Resend" in row.error_summary
        assert "re_secret_test_value_should_not_leak" not in row.error_summary


def test_resend_from_email_alias_is_supported(app, client, make_user, monkeypatch):
    parsed = _parse_admin_emails("AdminOne@Example.IN, adminone@example.in , second@example.in")
    assert parsed == ["adminone@example.in", "second@example.in"]

    captured_from: list[str] = []

    class _OkResend:
        status_code = 200

        def json(self):
            return {"id": "re_alias_1"}

    def _capture_post(url, headers=None, json=None, timeout=10):
        captured_from.append(json["from"])
        return _OkResend()

    app.config["EMAIL_PROVIDER"] = "resend"
    app.config["RESEND_API_KEY"] = "re_test_alias_key_123"
    app.config["EMAIL_FROM"] = ""
    app.config["RESEND_FROM_EMAIL"] = "LIFEGRID Alias <alerts@verified.example.in>"
    monkeypatch.setattr(requests, "post", _capture_post)

    make_user(full_name="Alias Cit", email="alias_cit@example.in", role="citizen")
    assert captured_from == ["LIFEGRID Alias <alerts@verified.example.in>"]


def test_notification_privacy_and_ai_district_scoping_and_phone_masking(app, client, make_user):
    citizen_a = make_user(
        full_name="Cit A", email="cit_a@example.in", role="citizen", district="Bengaluru Urban"
    )
    citizen_b = make_user(
        full_name="Cit B", email="cit_b@example.in", role="citizen", district="Mysuru"
    )
    volunteer_b = make_user(
        full_name="Vol Mysuru",
        email="vol_mys@example.in",
        role="volunteer",
        district="Mysuru",
        phone="+91 99000 12345",
    )
    admin = make_user(full_name="Admin", email="adm_scope@example.in", role="admin")

    # Create private notification for Citizen A
    priv_notif = Notification(
        user_id=citizen_a["user"]["id"],
        title="Private Incident Receipt",
        message="Private message for Citizen A",
        category="system",
    )
    db.session.add(priv_notif)
    db.session.commit()

    # Citizen B cannot see or mark Citizen A's private notification
    list_b = client.get("/api/v1/notifications", headers=citizen_b["headers"]).get_json()
    assert all(item["id"] != priv_notif.id for item in list_b)
    assert (
        client.patch(
            f"/api/v1/notifications/{priv_notif.id}/read",
            headers=citizen_b["headers"],
        ).status_code
        == 403
    )

    # Unauthorized admin cannot view or mark admin-only notifications as read
    rogue_admin = make_user(
        full_name="Rogue Admin",
        email="rogue_admin@example.in",
        role="admin",
        authorize_admin=False,
    )

    admin_notif = Notification(
        user_id=None,
        target_role="admin",
        title="Admin-only notification",
        message="Restricted admin notification",
        category="system",
    )
    public_notif = Notification(
        user_id=None,
        target_role=None,
        title="Public Weather Advisory",
        message="General public district bulletin",
        category="system",
    )
    rogue_personal_notif = Notification(
        user_id=rogue_admin["user"]["id"],
        title="Personal Account Alert",
        message="Direct personal notification",
        category="system",
    )
    db.session.add_all([admin_notif, public_notif, rogue_personal_notif])
    db.session.commit()

    rogue_list = client.get("/api/v1/notifications", headers=rogue_admin["headers"]).get_json()
    rogue_list_ids = {item["id"] for item in rogue_list}
    assert admin_notif.id not in rogue_list_ids
    assert public_notif.id in rogue_list_ids
    assert rogue_personal_notif.id in rogue_list_ids

    rogue_read_response = client.patch(
        f"/api/v1/notifications/{admin_notif.id}/read",
        headers=rogue_admin["headers"],
    )

    assert rogue_read_response.status_code == 403
    db.session.refresh(admin_notif)
    assert admin_notif.is_read is False

    # mark_all_notifications_read respects the exact visibility scope
    rogue_read_all = client.patch("/api/v1/notifications/read-all", headers=rogue_admin["headers"])
    assert rogue_read_all.status_code == 200
    db.session.refresh(admin_notif)
    db.session.refresh(rogue_personal_notif)
    db.session.refresh(public_notif)
    assert admin_notif.is_read is False
    assert rogue_personal_notif.is_read is True
    assert public_notif.is_read is True

    # Citizen can access their own and public notifications
    cit_list_ids = {
        item["id"]
        for item in client.get("/api/v1/notifications", headers=citizen_a["headers"]).get_json()
    }
    assert priv_notif.id in cit_list_ids
    assert public_notif.id in cit_list_ids
    assert admin_notif.id not in cit_list_ids

    # Authorized admin can access and mark admin-only notification as read
    assert (
        client.patch(
            f"/api/v1/notifications/{admin_notif.id}/read",
            headers=admin["headers"],
        ).status_code
        == 200
    )
    db.session.refresh(admin_notif)
    assert admin_notif.is_read is True


    # Non-admins cannot read email logs
    assert client.get("/api/v1/notifications/email-logs", headers=citizen_a["headers"]).status_code == 403
    assert client.get("/api/v1/notifications/email-logs", headers=volunteer_b["headers"]).status_code == 403

    # Volunteer phone is hidden from citizens, visible to admins
    vol_list_cit = client.get("/api/v1/volunteers", headers=citizen_a["headers"]).get_json()
    assert vol_list_cit[0]["phone"] == "Restricted to coordinators"
    vol_list_adm = client.get("/api/v1/volunteers", headers=admin["headers"]).get_json()
    assert vol_list_adm[0]["phone"] == "+91 99000 12345"

    # Insert incident in Mysuru; Bengaluru citizen cannot enumerate it via AI situation summary or demand prediction
    client.post(
        "/api/v1/incidents",
        headers=citizen_b["headers"],
        json={
            "title": "Mysuru Ring Road flood",
            "description": "Waterlogging blocking Chamundi junction.",
            "category": "flood_waterlogging",
            "severity": "critical",
            "district": "Mysuru",
            "ward": "Chamundi",
            "address": "Ring Road",
            "latitude": 12.2958,
            "longitude": 76.6394,
            "affectedPeople": 95,
        },
    )

    spoofed_summary = client.post(
        "/api/v1/ai/situation-summary",
        headers=citizen_a["headers"],
        json={"district": "Mysuru", "timeWindowHours": 24},
    )
    assert spoofed_summary.status_code == 200
    assert spoofed_summary.get_json()["district"] == "Bengaluru Urban"

    cit_demand = client.post(
        "/api/v1/ai/demand-prediction",
        headers=citizen_a["headers"],
        json={"horizonHours": 24},
    )
    assert cit_demand.status_code == 200
    assert all(row["district"] == "Bengaluru Urban" for row in cit_demand.get_json())

    # Citizen cannot call smart-match
    assert client.post("/api/v1/ai/smart-match", headers=citizen_a["headers"]).status_code == 403


def test_ai_service_authorization_requires_authenticated_active_user_and_district(app):
    import pytest
    from app.services.ai.advisory_service import (
        compute_smart_matches,
        conversational_copilot,
        find_duplicate_candidates,
        generate_situation_summary,
        predict_resource_demand,
    )
    from app.utils.errors import ApiError

    dup_payload = {
        "title": "Waterlogging",
        "description": "Drain overflow",
        "latitude": 12.97,
        "longitude": 77.59,
    }

    # 1. Missing current_user must reject with HTTP 401 across all 5 functions
    for fn, args in (
        (find_duplicate_candidates, (dup_payload, None)),
        (generate_situation_summary, ({"district": "All Active Districts"}, None)),
        (predict_resource_demand, ({"horizonHours": 24}, None)),
        (compute_smart_matches, ({}, None)),
        (conversational_copilot, ({"message": "Status?"}, None)),
    ):
        with pytest.raises(ApiError) as exc:
            fn(*args)
        assert exc.value.status_code == 401

    # 2. Citizen and volunteer with empty districts must be rejected with HTTP 403 (never fallback to Karnataka)
    blank_cit = User(
        full_name="Blank Cit",
        email="blank_cit@example.in",
        phone="+91 98000 00001",
        role="citizen",
        district="   ",
        state="Karnataka",
        preferred_language="en",
        is_active=True,
    )
    blank_cit.set_password("StrongPass123!")
    blank_vol = User(
        full_name="Blank Vol",
        email="blank_vol@example.in",
        phone="+91 98000 00002",
        role="volunteer",
        district="",
        state="Karnataka",
        preferred_language="en",
        is_active=True,
    )
    blank_vol.set_password("StrongPass123!")
    bad_role_user = User(
        full_name="Unknown Role",
        email="unknown_role@example.in",
        phone="+91 98000 00003",
        role="dispatcher",
        district="Bengaluru Urban",
        state="Karnataka",
        preferred_language="en",
        is_active=True,
    )
    bad_role_user.set_password("StrongPass123!")
    db.session.add_all([blank_cit, blank_vol, bad_role_user])
    db.session.commit()

    for user in (blank_cit, blank_vol, bad_role_user):
        for fn, args in (
            (find_duplicate_candidates, (dup_payload, user)),
            (generate_situation_summary, ({"district": "Karnataka"}, user)),
            (predict_resource_demand, ({"horizonHours": 24}, user)),
            (compute_smart_matches, ({"district": "Bengaluru Urban"}, user)),
            (conversational_copilot, ({"message": "Summarize"}, user)),
        ):
            with pytest.raises(ApiError) as exc:
                fn(*args)
            assert exc.value.status_code == 403


def test_ai_unauthorized_admin_and_volunteer_smart_match_district_isolation(
    app, client, make_user
):
    auth_admin = make_user(
        full_name="Auth Admin",
        email="ai_auth_admin@example.in",
        role="admin",
        district="Bengaluru Urban",
    )
    citizen_blr = make_user(
        full_name="Cit BLR",
        email="ai_cit_blr@example.in",
        role="citizen",
        district="Bengaluru Urban",
    )
    citizen_mys = make_user(
        full_name="Cit MYS",
        email="ai_cit_mys@example.in",
        role="citizen",
        district="Mysuru",
    )
    vol_blr = make_user(
        full_name="Vol BLR",
        email="ai_vol_blr@example.in",
        role="volunteer",
        district="Bengaluru Urban",
        skills=["Flood Waterlogging Rescue"],
    )
    vol_mys = make_user(
        full_name="Vol MYS",
        email="ai_vol_mys@example.in",
        role="volunteer",
        district="Mysuru",
        skills=["Medical Emergency Response"],
    )

    # Create rogue admin directly in DB without allowlist entry
    rogue_admin = User(
        full_name="Rogue Admin",
        email="rogue_ai_admin@example.in",
        phone="+91 98000 11111",
        role="admin",
        district="Bengaluru Urban",
        state="Karnataka",
        preferred_language="en",
        is_active=True,
    )
    rogue_admin.set_password("StrongPass123!")
    db.session.add(rogue_admin)
    db.session.commit()

    # Seed Bengaluru Urban hub + incident, and Mysuru incident (intentionally no Mysuru hub)
    assert (
        client.post(
            "/api/v1/resources/hubs",
            headers=auth_admin["headers"],
            json={
                "name": "BLR Central Depot",
                "district": "Bengaluru Urban",
                "address": "Koramangala",
                "latitude": 12.9352,
                "longitude": 77.6245,
                "coordinatorName": "BLR Lead",
                "contactPhone": "+91 80000 00001",
                "items": [],
            },
        ).status_code
        == 201
    )
    blr_inc = client.post(
        "/api/v1/incidents",
        headers=citizen_blr["headers"],
        json={
            "title": "BLR drain overflow",
            "description": "Flooding near Silk Board.",
            "category": "flood_waterlogging",
            "severity": "critical",
            "district": "Bengaluru Urban",
            "ward": "BTM",
            "address": "Silk Board",
            "latitude": 12.9177,
            "longitude": 77.6238,
            "affectedPeople": 45,
        },
    ).get_json()
    mys_inc = client.post(
        "/api/v1/incidents",
        headers=citizen_mys["headers"],
        json={
            "title": "MYS ambulance triage",
            "description": "Medical trauma case near Mysuru Palace.",
            "category": "medical_emergency",
            "severity": "high",
            "district": "Mysuru",
            "ward": "Agrahara",
            "address": "Palace Road",
            "latitude": 12.3051,
            "longitude": 76.6551,
            "affectedPeople": 12,
        },
    ).get_json()

    # Unauthorized admin with forged JWT cannot access any of the 5 scoped AI endpoints
    rogue_token = create_access_token(
        identity=rogue_admin.id, additional_claims={"role": "admin"}
    )
    rogue_headers = {"Authorization": f"Bearer {rogue_token}"}
    for endpoint, body in (
        (
            "/api/v1/ai/duplicates",
            {
                "title": "BLR drain overflow",
                "description": "Flooding near Silk Board",
                "latitude": 12.9177,
                "longitude": 77.6238,
            },
        ),
        ("/api/v1/ai/situation-summary", {"district": "All Active Districts", "timeWindowHours": 24}),
        ("/api/v1/ai/demand-prediction", {"horizonHours": 24}),
        ("/api/v1/ai/smart-match", {"district": "Mysuru"}),
        ("/api/v1/ai/chat", {"message": "Give all-district status"}),
    ):
        resp = client.post(endpoint, headers=rogue_headers, json=body)
        assert resp.status_code == 403, f"Expected 403 for rogue admin on {endpoint}, got {resp.status_code}"

    # Volunteer in Mysuru requesting smart-match (even with spoofed district="Bengaluru Urban")
    # must NEVER see Bengaluru Urban incidents, volunteers, or hubs
    mys_match_resp = client.post(
        "/api/v1/ai/smart-match",
        headers=vol_mys["headers"],
        json={"district": "Bengaluru Urban", "role": "admin"},
    )
    assert mys_match_resp.status_code == 200
    mys_matches = mys_match_resp.get_json()
    assert len(mys_matches) == 1
    assert mys_matches[0]["incidentId"] == mys_inc["id"]
    assert mys_matches[0]["district"] == "Mysuru"
    assert mys_matches[0]["suggestedHubName"] == "No Regional Depot Registered"
    assert mys_matches[0]["status"] == "pending"

    # Volunteer in Bengaluru Urban sees only Bengaluru Urban matches
    blr_match_resp = client.post(
        "/api/v1/ai/smart-match",
        headers=vol_blr["headers"],
        json={"district": "Mysuru"},
    )
    assert blr_match_resp.status_code == 200
    blr_matches = blr_match_resp.get_json()
    assert len(blr_matches) == 1
    assert blr_matches[0]["incidentId"] == blr_inc["id"]
    assert blr_matches[0]["suggestedHubName"] == "BLR Central Depot"

    # Authorized admin retains full cross-district AI access
    admin_sum = client.post(
        "/api/v1/ai/situation-summary",
        headers=auth_admin["headers"],
        json={"district": "All Active Districts", "timeWindowHours": 24},
    )
    assert admin_sum.status_code == 200
    assert "2 active incident" in admin_sum.get_json()["headline"]

    admin_demand = client.post(
        "/api/v1/ai/demand-prediction",
        headers=auth_admin["headers"],
        json={"horizonHours": 24},
    )
    assert admin_demand.status_code == 200
    assert {r["district"] for r in admin_demand.get_json()} == {"Bengaluru Urban", "Mysuru"}

    admin_matches = client.post(
        "/api/v1/ai/smart-match",
        headers=auth_admin["headers"],
        json={},
    )
    assert admin_matches.status_code == 200
    assert {m["district"] for m in admin_matches.get_json()} == {"Bengaluru Urban", "Mysuru"}

    admin_dups = client.post(
        "/api/v1/ai/duplicates",
        headers=auth_admin["headers"],
        json={
            "title": "MYS ambulance triage",
            "description": "Medical trauma case near Mysuru Palace",
            "latitude": 12.3051,
            "longitude": 76.6551,
        },
    )
    assert admin_dups.status_code == 200
    assert any(d["district"] == "Mysuru" for d in admin_dups.get_json())

    admin_chat = client.post(
        "/api/v1/ai/chat",
        headers=auth_admin["headers"],
        json={"message": "Show corridor status"},
    )
    assert admin_chat.status_code == 200
    assert "All districts" in admin_chat.get_json()["text"]


def test_ai_service_rejects_inactive_user_and_missing_is_active_with_401(app):
    from types import SimpleNamespace
    import pytest
    from app.services.ai.advisory_service import (
        compute_smart_matches,
        conversational_copilot,
        find_duplicate_candidates,
        generate_situation_summary,
        predict_resource_demand,
    )
    from app.utils.errors import ApiError

    inactive_user = User(
        full_name="Inactive Vol",
        email="inactive_ai_vol@example.in",
        phone="+91 98000 33333",
        role="volunteer",
        district="Bengaluru Urban",
        state="Karnataka",
        preferred_language="en",
        is_active=False,
    )
    inactive_user.set_password("StrongPass123!")
    db.session.add(inactive_user)
    db.session.commit()

    # Also test fail-closed behavior when a user-like object lacks is_active entirely
    missing_active_attr_user = SimpleNamespace(
        role="volunteer",
        district="Bengaluru Urban",
    )

    dup_payload = {
        "title": "Drain blockage",
        "description": "Overflow",
        "latitude": 12.97,
        "longitude": 77.59,
    }

    for user_obj in (inactive_user, missing_active_attr_user):
        for fn, args in (
            (find_duplicate_candidates, (dup_payload, user_obj)),
            (generate_situation_summary, ({"district": "Bengaluru Urban"}, user_obj)),
            (predict_resource_demand, ({"horizonHours": 24}, user_obj)),
            (compute_smart_matches, ({"district": "Bengaluru Urban"}, user_obj)),
            (conversational_copilot, ({"message": "Status?"}, user_obj)),
        ):
            with pytest.raises(ApiError) as exc:
                fn(*args)
            assert exc.value.status_code == 401


def test_ai_admin_smart_match_district_filter_isolates_volunteers_and_hubs(
    app, client, make_user
):
    auth_admin = make_user(
        full_name="Auth Admin Filter",
        email="ai_filter_admin@example.in",
        role="admin",
        district="Bengaluru Urban",
    )
    cit_blr = make_user(
        full_name="Filter Cit BLR",
        email="ai_filter_cit_blr@example.in",
        role="citizen",
        district="Bengaluru Urban",
    )
    cit_mys = make_user(
        full_name="Filter Cit MYS",
        email="ai_filter_cit_mys@example.in",
        role="citizen",
        district="Mysuru",
    )
    make_user(
        full_name="BLR Only Vol",
        email="ai_filter_vol_blr@example.in",
        role="volunteer",
        district="Bengaluru Urban",
        skills=["Medical Emergency Response"],
    )
    vol_mys = make_user(
        full_name="MYS Only Vol",
        email="ai_filter_vol_mys@example.in",
        role="volunteer",
        district="Mysuru",
        skills=["Medical Emergency Response"],
    )

    # Seed hubs in BOTH Bengaluru Urban and Mysuru
    assert (
        client.post(
            "/api/v1/resources/hubs",
            headers=auth_admin["headers"],
            json={
                "name": "BLR Logistics Hub",
                "district": "Bengaluru Urban",
                "address": "Indiranagar",
                "latitude": 12.9716,
                "longitude": 77.5946,
                "coordinatorName": "BLR Coordinator",
                "contactPhone": "+91 80000 10001",
                "items": [],
            },
        ).status_code
        == 201
    )
    mys_hub_resp = client.post(
        "/api/v1/resources/hubs",
        headers=auth_admin["headers"],
        json={
            "name": "Mysuru Relief Depot",
            "district": "Mysuru",
            "address": "Vijayanagar",
            "latitude": 12.3375,
            "longitude": 76.6197,
            "coordinatorName": "Mysuru Coordinator",
            "contactPhone": "+91 80000 10002",
            "items": [],
        },
    )
    assert mys_hub_resp.status_code == 201
    mys_hub = mys_hub_resp.get_json()

    # Seed open incidents in both districts
    client.post(
        "/api/v1/incidents",
        headers=cit_blr["headers"],
        json={
            "title": "BLR Medical Standby",
            "description": "Oxygen cylinder demand at ward camp.",
            "category": "medical_emergency",
            "severity": "high",
            "district": "Bengaluru Urban",
            "ward": "Indiranagar",
            "address": "12th Main",
            "latitude": 12.9719,
            "longitude": 77.6412,
            "affectedPeople": 20,
        },
    )
    mys_inc_resp = client.post(
        "/api/v1/incidents",
        headers=cit_mys["headers"],
        json={
            "title": "Mysuru Trauma Relief",
            "description": "Ambulance triage near Kuvempunagar.",
            "category": "medical_emergency",
            "severity": "critical",
            "district": "Mysuru",
            "ward": "Kuvempunagar",
            "address": "Double Road",
            "latitude": 12.2889,
            "longitude": 76.6254,
            "affectedPeople": 35,
        },
    )
    assert mys_inc_resp.status_code == 201
    mys_inc = mys_inc_resp.get_json()

    mys_vol_profile = VolunteerProfile.query.filter_by(user_id=vol_mys["user"]["id"]).first()
    assert mys_vol_profile is not None

    # Authorized admin requesting district="Mysuru" gets ONLY Mysuru incident, volunteer, and hub
    filtered_resp = client.post(
        "/api/v1/ai/smart-match",
        headers=auth_admin["headers"],
        json={"district": "Mysuru"},
    )
    assert filtered_resp.status_code == 200
    filtered = filtered_resp.get_json()
    assert len(filtered) == 1
    assert filtered[0]["incidentId"] == mys_inc["id"]
    assert filtered[0]["district"] == "Mysuru"
    assert filtered[0]["suggestedVolunteerId"] == mys_vol_profile.id
    assert filtered[0]["suggestedHubId"] == mys_hub["id"]
    assert filtered[0]["suggestedHubName"] == "Mysuru Relief Depot"
    assert "BLR" not in filtered[0]["suggestedVolunteerName"]
    assert "BLR" not in filtered[0]["suggestedHubName"]
    assert filtered[0]["status"] == "pending"

    # If Mysuru volunteer becomes off_duty while BLR volunteer stays available,
    # admin filtering district="Mysuru" MUST return [] instead of suggesting the BLR volunteer
    # (this explicitly fails under the previous implementation that skipped VolunteerProfile filtering for admins).
    mys_vol_profile.availability = "off_duty"
    db.session.commit()

    no_cross_district_fallback = client.post(
        "/api/v1/ai/smart-match",
        headers=auth_admin["headers"],
        json={"district": "Mysuru"},
    )
    assert no_cross_district_fallback.status_code == 200
    assert no_cross_district_fallback.get_json() == []

    # Admin with no selected district retains cross-district access
    unfiltered_resp = client.post(
        "/api/v1/ai/smart-match",
        headers=auth_admin["headers"],
        json={},
    )
    assert unfiltered_resp.status_code == 200
    assert {m["district"] for m in unfiltered_resp.get_json()} == {"Bengaluru Urban", "Mysuru"}

