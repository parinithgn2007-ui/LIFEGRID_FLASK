from app.models import VolunteerProfile


def test_register_citizen_volunteer_admin_and_login(client, make_user):
    citizen = make_user(
        full_name="Ananya Rao",
        email="citizen@example.in",
        role="citizen",
    )
    volunteer = make_user(
        full_name="Karthik Hegde",
        email="volunteer@example.in",
        role="volunteer",
        district="Kodagu",
        skills=["Swift Water Rescue", "First Aid"],
    )
    admin = make_user(
        full_name="Dr. Meenakshi Nair",
        email="admin@example.in",
        role="admin",
    )

    assert citizen["user"]["role"] == "citizen"
    assert volunteer["user"]["role"] == "volunteer"
    assert admin["user"]["role"] == "admin"

    # Volunteer registration automatically creates a linked VolunteerProfile via userId
    linked_vol = VolunteerProfile.query.filter_by(user_id=volunteer["user"]["id"]).first()
    assert linked_vol is not None
    assert linked_vol.district == "Kodagu"
    assert "Swift Water Rescue" in linked_vol.skills

    # Login works with registered credentials
    login_resp = client.post(
        "/api/v1/auth/login",
        json={"email": "CITIZEN@example.in", "password": "TestPass123!"},
    )
    assert login_resp.status_code == 200
    login_data = login_resp.get_json()
    assert login_data["access_token"]
    assert login_data["user"]["email"] == "citizen@example.in"


def test_register_validation_and_duplicate_email(client, make_user):
    make_user(full_name="User One", email="dup@example.in", role="citizen")

    dup_resp = client.post(
        "/api/v1/auth/register",
        json={
            "fullName": "User Two",
            "email": "dup@example.in",
            "phone": "+91 98450 22334",
            "password": "Password123",
            "role": "citizen",
            "district": "Mysuru",
            "preferredLanguage": "en",
        },
    )
    assert dup_resp.status_code == 409

    bad_role = client.post(
        "/api/v1/auth/register",
        json={
            "fullName": "Bad Role",
            "email": "badrole@example.in",
            "phone": "+91 98450 22334",
            "password": "Password123",
            "role": "superadmin",
            "district": "Mysuru",
            "preferredLanguage": "en",
        },
    )
    assert bad_role.status_code == 400


def test_login_invalid_credentials(client, make_user):
    make_user(full_name="Citizen", email="authcheck@example.in", role="citizen")
    resp = client.post(
        "/api/v1/auth/login",
        json={"email": "authcheck@example.in", "password": "WrongPassword!"},
    )
    assert resp.status_code == 401


def test_get_and_patch_me_prevent_role_escalation(client, make_user):
    unauth = client.get("/api/v1/auth/me")
    assert unauth.status_code == 401

    volunteer = make_user(
        full_name="Vol One",
        email="volme@example.in",
        role="volunteer",
        district="Hassan",
    )

    me_resp = client.get("/api/v1/auth/me", headers=volunteer["headers"])
    assert me_resp.status_code == 200
    assert me_resp.get_json()["email"] == "volme@example.in"

    patch_resp = client.patch(
        "/api/v1/auth/me",
        headers=volunteer["headers"],
        json={
            "fullName": "Vol Updated",
            "district": "Mysuru",
            "preferredLanguage": "kn",
            "role": "admin",  # Attempted privilege escalation must be ignored
        },
    )
    assert patch_resp.status_code == 200
    updated = patch_resp.get_json()
    assert updated["fullName"] == "Vol Updated"
    assert updated["district"] == "Mysuru"
    assert updated["preferredLanguage"] == "kn"
    assert updated["role"] == "volunteer"

    linked = VolunteerProfile.query.filter_by(user_id=volunteer["user"]["id"]).first()
    assert linked.full_name == "Vol Updated"
    assert linked.district == "Mysuru"
