from io import BytesIO
import cloudinary.uploader
from PIL import Image

from app.models import MediaAsset


def _png_bytes(width: int = 32, height: int = 32) -> BytesIO:
    buf = BytesIO()
    Image.new("RGB", (width, height), color=(15, 118, 110)).save(buf, format="PNG")
    buf.seek(0)
    return buf


def _enable_mock_cloudinary(app, monkeypatch):
    app.config["CLOUDINARY_CLOUD_NAME"] = "demo-cloud"
    app.config["CLOUDINARY_API_KEY"] = "test-api-key"
    app.config["CLOUDINARY_API_SECRET"] = "test-api-secret-never-leak"
    app.config["CLOUDINARY_ROOT_FOLDER"] = "lifegrid_flask"

    calls = {"uploads": [], "destroys": []}
    counter = {"n": 0}

    def fake_upload(file_obj, **kwargs):
        counter["n"] += 1
        folder = kwargs.get("folder", "lifegrid_flask/other-uploads")
        pub_id = f"{folder}/img_{counter['n']}"
        calls["uploads"].append({"folder": folder, "public_id": pub_id})
        return {
            "public_id": pub_id,
            "secure_url": f"https://res.cloudinary.com/demo-cloud/image/upload/v1/{pub_id}.png",
            "resource_type": "image",
            "bytes": len(file_obj.getvalue()),
            "width": 32,
            "height": 32,
        }

    def fake_destroy(public_id, **kwargs):
        calls["destroys"].append(public_id)
        return {"result": "ok"}

    monkeypatch.setattr(cloudinary.uploader, "upload", fake_upload)
    monkeypatch.setattr(cloudinary.uploader, "destroy", fake_destroy)
    return calls


def test_media_endpoints_require_authentication_and_config(client, make_user):
    assert client.get("/api/v1/media").status_code == 401
    assert client.post("/api/v1/media/upload").status_code == 401
    assert client.put("/api/v1/media/abc").status_code == 401
    assert client.delete("/api/v1/media/abc").status_code == 401

    citizen = make_user(full_name="Cit", email="m_nocfg@example.in", role="citizen")
    resp = client.post(
        "/api/v1/media/upload",
        headers=citizen["headers"],
        data={"image": (_png_bytes(), "avatar.png", "image/png"), "category": "profiles"},
        content_type="multipart/form-data",
    )
    assert resp.status_code == 503


def test_upload_validation_and_category_role_restrictions(app, client, make_user, monkeypatch):
    calls = _enable_mock_cloudinary(app, monkeypatch)

    citizen = make_user(full_name="Cit", email="m_cit@example.in", role="citizen")
    volunteer = make_user(full_name="Vol", email="m_vol@example.in", role="volunteer")
    admin = make_user(full_name="Adm", email="m_adm@example.in", role="admin")

    # Invalid file types & corrupted bytes rejected
    assert (
        client.post(
            "/api/v1/media/upload",
            headers=citizen["headers"],
            data={"image": (BytesIO(b"hello"), "bad.txt", "text/plain"), "category": "profiles"},
            content_type="multipart/form-data",
        ).status_code
        == 400
    )
    assert (
        client.post(
            "/api/v1/media/upload",
            headers=citizen["headers"],
            data={"image": (BytesIO(b"fake"), "bad.png", "image/png"), "category": "profiles"},
            content_type="multipart/form-data",
        ).status_code
        == 400
    )

    # Oversized file (>5 MB) rejected
    oversized = BytesIO(b"\x89PNG\r\n\x1a\n" + b"0" * (5 * 1024 * 1024 + 5))
    assert (
        client.post(
            "/api/v1/media/upload",
            headers=citizen["headers"],
            data={"image": (oversized, "big.png", "image/png"), "category": "profiles"},
            content_type="multipart/form-data",
        ).status_code
        == 413
    )

    # Category RBAC checks
    assert (
        client.post(
            "/api/v1/media/upload",
            headers=citizen["headers"],
            data={"image": (_png_bytes(), "v.png", "image/png"), "category": "volunteers"},
            content_type="multipart/form-data",
        ).status_code
        == 403
    )
    assert (
        client.post(
            "/api/v1/media/upload",
            headers=volunteer["headers"],
            data={"image": (_png_bytes(), "r.png", "image/png"), "category": "resources"},
            content_type="multipart/form-data",
        ).status_code
        == 403
    )
    assert (
        client.post(
            "/api/v1/media/upload",
            headers=volunteer["headers"],
            data={"image": (_png_bytes(), "a.png", "image/png"), "category": "admin-uploads"},
            content_type="multipart/form-data",
        ).status_code
        == 403
    )

    # Valid uploads per role & category
    prof_res = client.post(
        "/api/v1/media/upload",
        headers=citizen["headers"],
        data={"image": (_png_bytes(), "avatar.png", "image/png"), "category": "profiles"},
        content_type="multipart/form-data",
    )
    assert prof_res.status_code == 201
    prof_data = prof_res.get_json()
    assert prof_data["folder"] == "profiles/"
    assert prof_data["publicId"].startswith("lifegrid_flask/profiles/")
    assert "test-api-secret-never-leak" not in str(prof_data)

    # User /auth/me reflects uploaded avatarUrl
    me = client.get("/api/v1/auth/me", headers=citizen["headers"]).get_json()
    assert me["avatarUrl"] == prof_data["secureUrl"]
    assert me["avatarAssetId"] == prof_data["id"]

    vol_res = client.post(
        "/api/v1/media/upload",
        headers=volunteer["headers"],
        data={"image": (_png_bytes(), "badge.png", "image/png"), "category": "volunteers"},
        content_type="multipart/form-data",
    )
    assert vol_res.status_code == 201
    assert vol_res.get_json()["folder"] == "volunteers/"

    adm_res = client.post(
        "/api/v1/media/upload",
        headers=admin["headers"],
        data={"image": (_png_bytes(), "depot.png", "image/png"), "category": "resources"},
        content_type="multipart/form-data",
    )
    assert adm_res.status_code == 201
    assert adm_res.get_json()["folder"] == "resources/"
    assert len(calls["uploads"]) == 3


def test_sensitive_incident_photo_access_and_external_url_blocking(
    app, client, make_user, monkeypatch
):
    calls = _enable_mock_cloudinary(app, monkeypatch)

    reporter = make_user(full_name="Rep", email="m_rep@example.in", role="citizen", district="Kodagu")
    bystander = make_user(full_name="Other", email="m_oth@example.in", role="citizen", district="Kodagu")
    volunteer = make_user(full_name="Vol", email="m_v2@example.in", role="volunteer", district="Kodagu")
    admin = make_user(full_name="Adm", email="m_a2@example.in", role="admin")

    # Temporary AI analysis must NOT store permanent MediaAsset or upload to Cloudinary
    ai_resp = client.post(
        "/api/v1/ai/analyze-image",
        headers=reporter["headers"],
        data={"image": (_png_bytes(), "temp.png", "image/png")},
        content_type="multipart/form-data",
    )
    assert ai_resp.status_code == 200
    assert MediaAsset.query.count() == 0
    assert len(calls["uploads"]) == 0

    # Arbitrary external URLs rejected on incident creation
    bad_inc = client.post(
        "/api/v1/incidents",
        headers=reporter["headers"],
        json={
            "title": "External URL attempt",
            "description": "Trying to inject an arbitrary external image URL.",
            "category": "flood_waterlogging",
            "severity": "high",
            "district": "Kodagu",
            "ward": "Ward 1",
            "address": "Main Road",
            "latitude": 12.42,
            "longitude": 75.73,
            "affectedPeople": 10,
            "imageUrl": "https://evil.example.com/tracker.png",
        },
    )
    assert bad_inc.status_code == 400

    # Upload sensitive incident photo
    upload = client.post(
        "/api/v1/media/upload",
        headers=reporter["headers"],
        data={
            "image": (_png_bytes(), "scene.png", "image/png"),
            "category": "incidents",
            "isSensitive": "true",
        },
        content_type="multipart/form-data",
    )
    assert upload.status_code == 201
    asset = upload.get_json()

    inc = client.post(
        "/api/v1/incidents",
        headers=reporter["headers"],
        json={
            "title": "Sensitive flood damage report",
            "description": "Residential courtyard submerged with vulnerable residents.",
            "category": "flood_waterlogging",
            "severity": "critical",
            "district": "Kodagu",
            "ward": "Madikeri",
            "address": "River Lane",
            "latitude": 12.42,
            "longitude": 75.73,
            "affectedPeople": 12,
            "imageAssetId": asset["id"],
            "isSensitiveMedia": True,
        },
    ).get_json()

    # Bystander citizen cannot access sensitive photo via /media or /incidents
    assert client.get(f"/api/v1/media/{asset['id']}", headers=bystander["headers"]).status_code == 403
    bystander_list = client.get("/api/v1/media", headers=bystander["headers"]).get_json()
    assert all(m["id"] != asset["id"] for m in bystander_list)

    bystander_inc = client.get(
        f"/api/v1/incidents/{inc['id']}", headers=bystander["headers"]
    ).get_json()
    assert "imageUrl" not in bystander_inc
    assert bystander_inc["mediaRestricted"] is True

    # Reporter and Admin CAN view sensitive incident photo
    assert (
        client.get(f"/api/v1/incidents/{inc['id']}", headers=reporter["headers"])
        .get_json()
        .get("imageUrl")
        == asset["secureUrl"]
    )
    assert (
        client.get(f"/api/v1/incidents/{inc['id']}", headers=admin["headers"])
        .get_json()
        .get("imageUrl")
        == asset["secureUrl"]
    )

    # Assigned volunteer gains access once dispatched
    vol_profile = client.get("/api/v1/volunteers/me", headers=volunteer["headers"]).get_json()
    client.post(
        f"/api/v1/volunteers/{vol_profile['id']}/assign",
        headers=admin["headers"],
        json={"incidentId": inc["id"]},
    )
    assert (
        client.get(f"/api/v1/media/{asset['id']}", headers=volunteer["headers"]).status_code
        == 200
    )


def test_ownership_replacement_and_deletion(app, client, make_user, monkeypatch):
    calls = _enable_mock_cloudinary(app, monkeypatch)

    owner = make_user(full_name="Owner", email="m_own@example.in", role="citizen")
    other = make_user(full_name="Other", email="m_other2@example.in", role="citizen")
    admin = make_user(full_name="Admin", email="m_adm3@example.in", role="admin")

    uploaded = client.post(
        "/api/v1/media/upload",
        headers=owner["headers"],
        data={"image": (_png_bytes(), "p1.png", "image/png"), "category": "profiles"},
        content_type="multipart/form-data",
    ).get_json()
    old_public_id = uploaded["publicId"]

    # Non-owner cannot replace or delete
    assert (
        client.put(
            f"/api/v1/media/{uploaded['id']}",
            headers=other["headers"],
            data={"image": (_png_bytes(), "p2.png", "image/png")},
            content_type="multipart/form-data",
        ).status_code
        == 403
    )
    assert (
        client.delete(f"/api/v1/media/{uploaded['id']}", headers=other["headers"]).status_code
        == 403
    )

    # Owner replaces image -> old public_id destroyed, User.avatarUrl updated
    replaced = client.put(
        f"/api/v1/media/{uploaded['id']}",
        headers=owner["headers"],
        data={"image": (_png_bytes(), "p2.png", "image/png")},
        content_type="multipart/form-data",
    )
    assert replaced.status_code == 200
    rep_data = replaced.get_json()
    assert rep_data["publicId"] != old_public_id
    assert old_public_id in calls["destroys"]
    assert (
        client.get("/api/v1/auth/me", headers=owner["headers"]).get_json()["avatarUrl"]
        == rep_data["secureUrl"]
    )

    # Admin can delete asset -> destroys on Cloudinary, clears User.avatarUrl, removes DB row
    del_resp = client.delete(f"/api/v1/media/{uploaded['id']}", headers=admin["headers"])
    assert del_resp.status_code == 200
    assert rep_data["publicId"] in calls["destroys"]
    assert client.get(f"/api/v1/media/{uploaded['id']}", headers=owner["headers"]).status_code == 404
    assert "avatarUrl" not in client.get("/api/v1/auth/me", headers=owner["headers"]).get_json()
