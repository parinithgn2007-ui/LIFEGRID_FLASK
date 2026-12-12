from io import BytesIO
import cloudinary.uploader
from PIL import Image
import requests


def _png_file() -> BytesIO:
    buf = BytesIO()
    Image.new("RGB", (32, 32), color=(15, 118, 110)).save(buf, format="PNG")
    buf.seek(0)
    return buf


def _mock_cloudinary(app, monkeypatch):
    app.config["CLOUDINARY_CLOUD_NAME"] = "demo-cloud"
    app.config["CLOUDINARY_API_KEY"] = "test-key"
    app.config["CLOUDINARY_API_SECRET"] = "test-secret"
    app.config["CLOUDINARY_ROOT_FOLDER"] = "lifegrid_flask"
    counter = {"n": 0}

    def fake_upload(file_obj, **kwargs):
        counter["n"] += 1
        folder = kwargs.get("folder", "lifegrid_flask/other-uploads")
        pub_id = f"{folder}/story_{counter['n']}"
        return {
            "public_id": pub_id,
            "secure_url": f"https://res.cloudinary.com/demo-cloud/image/upload/v1/{pub_id}.png",
            "resource_type": "image",
            "bytes": len(file_obj.getvalue()),
            "width": 32,
            "height": 32,
        }

    monkeypatch.setattr(cloudinary.uploader, "upload", fake_upload)
    monkeypatch.setattr(cloudinary.uploader, "destroy", lambda *a, **kw: {"result": "ok"})


def test_community_stories_cloudinary_moderation_likes_comments_reports_and_privacy(
    app, client, make_user, monkeypatch
):
    _mock_cloudinary(app, monkeypatch)

    cit_a = make_user(full_name="Story Author", email="st_a@example.in", role="citizen", district="Kodagu")
    cit_b = make_user(full_name="Story Reader", email="st_b@example.in", role="citizen", district="Kodagu")
    admin = make_user(full_name="Story Moderator", email="st_adm@example.in", role="admin", district="Kodagu")

    # Upload public story asset and a sensitive incident asset
    pub_asset = client.post(
        "/api/v1/media/upload",
        headers=cit_a["headers"],
        data={"image": (_png_file(), "cleanup.png", "image/png"), "category": "other-uploads"},
        content_type="multipart/form-data",
    ).get_json()

    sens_asset = client.post(
        "/api/v1/media/upload",
        headers=cit_a["headers"],
        data={
            "image": (_png_file(), "private.png", "image/png"),
            "category": "incidents",
            "isSensitive": "true",
        },
        content_type="multipart/form-data",
    ).get_json()

    sens_inc = client.post(
        "/api/v1/incidents",
        headers=cit_a["headers"],
        json={
            "title": "Sensitive rescue case",
            "description": "Private medical distress at family residence.",
            "category": "medical_emergency",
            "severity": "high",
            "district": "Kodagu",
            "address": "Ward 2",
            "latitude": 12.42,
            "longitude": 75.73,
            "imageAssetId": sens_asset["id"],
            "isSensitiveMedia": True,
        },
    ).get_json()

    # Must confirm consent
    no_consent = client.post(
        "/api/v1/stories",
        headers=cit_a["headers"],
        json={
            "caption": "Neighborhood drain cleared",
            "description": "Volunteers and residents cleared stormwater blockage safely.",
            "district": "Kodagu",
            "photoAssetId": pub_asset["id"],
            "consentConfirmed": False,
        },
    )
    assert no_consent.status_code == 400

    # Must reject sensitive media asset or sensitive incident attachment
    bad_sens_asset = client.post(
        "/api/v1/stories",
        headers=cit_a["headers"],
        json={
            "caption": "Attempt sensitive photo",
            "description": "Trying to publish a flagged sensitive incident image.",
            "district": "Kodagu",
            "photoAssetId": sens_asset["id"],
            "consentConfirmed": True,
        },
    )
    assert bad_sens_asset.status_code == 403

    bad_sens_inc = client.post(
        "/api/v1/stories",
        headers=cit_a["headers"],
        json={
            "caption": "Attempt sensitive incident link",
            "description": "Trying to link a private sensitive incident publicly.",
            "district": "Kodagu",
            "incidentId": sens_inc["id"],
            "photoAssetId": pub_asset["id"],
            "consentConfirmed": True,
        },
    )
    assert bad_sens_inc.status_code == 403

    # Citizen creates valid story -> pending moderation
    created = client.post(
        "/api/v1/stories",
        headers=cit_a["headers"],
        json={
            "caption": "Madikeri road reopened by volunteers",
            "description": "Community volunteers cleared fallen branches and restored ambulance access.",
            "district": "Kodagu",
            "photoAssetId": pub_asset["id"],
            "consentConfirmed": True,
        },
    )
    assert created.status_code == 201
    story = created.get_json()
    assert story["moderationStatus"] == "pending"

    # Other citizen cannot see pending story or like it yet
    list_b = client.get("/api/v1/stories", headers=cit_b["headers"]).get_json()
    assert list_b["total"] == 0
    assert (
        client.post(f"/api/v1/stories/{story['id']}/like", headers=cit_b["headers"]).status_code
        == 400
    )

    # Non-admin cannot moderate
    assert (
        client.patch(
            f"/api/v1/stories/{story['id']}/moderate",
            headers=cit_a["headers"],
            json={"action": "approve"},
        ).status_code
        == 403
    )

    # Admin approves story -> becomes visible publicly
    approved = client.patch(
        f"/api/v1/stories/{story['id']}/moderate",
        headers=admin["headers"],
        json={"action": "approve", "note": "Verified safe public achievement."},
    )
    assert approved.status_code == 200
    assert approved.get_json()["moderationStatus"] == "approved"

    # Citizen B sees paginated feed, likes, comments, and reports
    feed = client.get("/api/v1/stories?page=1&perPage=6", headers=cit_b["headers"]).get_json()
    assert feed["total"] == 1
    assert feed["totalPages"] == 1

    liked = client.post(f"/api/v1/stories/{story['id']}/like", headers=cit_b["headers"]).get_json()
    assert liked["likesCount"] == 1 and liked["likedByMe"] is True
    unliked = client.post(f"/api/v1/stories/{story['id']}/like", headers=cit_b["headers"]).get_json()
    assert unliked["likesCount"] == 0 and unliked["likedByMe"] is False

    commented = client.post(
        f"/api/v1/stories/{story['id']}/comments",
        headers=cit_b["headers"],
        json={"content": "Great teamwork by everyone in Madikeri!"},
    )
    assert commented.status_code == 201
    assert commented.get_json()["commentsCount"] == 1

    rep_1 = client.post(
        f"/api/v1/stories/{story['id']}/report",
        headers=cit_b["headers"],
        json={"reason": "Check vehicle license plate blur"},
    )
    assert rep_1.status_code == 200
    assert (
        client.post(
            f"/api/v1/stories/{story['id']}/report",
            headers=cit_b["headers"],
            json={"reason": "Duplicate report"},
        ).status_code
        == 409
    )

    flagged_feed = client.get(
        "/api/v1/stories?flaggedOnly=true", headers=admin["headers"]
    ).get_json()
    assert flagged_feed["total"] == 1
    assert flagged_feed["items"][0]["openReportsCount"] == 1

    dismissed = client.patch(
        f"/api/v1/stories/{story['id']}/moderate",
        headers=admin["headers"],
        json={"action": "dismiss_reports"},
    )
    assert dismissed.status_code == 200
    assert dismissed.get_json()["openReportsCount"] == 0


def test_admin_user_management_conflicting_assignments_completion_photo_and_extra_emails(
    app, client, make_user, monkeypatch
):
    _mock_cloudinary(app, monkeypatch)
    app.config["EMAIL_PROVIDER"] = "resend"
    app.config["RESEND_API_KEY"] = "re_test_mock_phase7"
    app.config["EMAIL_FROM"] = "LIFEGRID Ops <ops@example.in>"

    sent_emails = []

    class FakeResp:
        status_code = 200

        def json(self):
            return {"id": f"re_p7_{len(sent_emails)}"}

    def fake_post(url, headers=None, json=None, timeout=10):
        sent_emails.append({"to": json["to"], "subject": json["subject"]})
        return FakeResp()

    monkeypatch.setattr(requests, "post", fake_post)

    citizen = make_user(full_name="Cit Seven", email="p7_cit@example.in", role="citizen", district="Kodagu")
    volunteer = make_user(full_name="Vol Seven", email="p7_vol@example.in", role="volunteer", district="Kodagu")
    admin = make_user(full_name="Adm Seven", email="p7_adm@example.in", role="admin", district="Kodagu")

    # Welcome emails sent on registration
    assert any("Welcome" in e["subject"] and e["to"] == ["p7_cit@example.in"] for e in sent_emails)

    # Admin user management RBAC + security notice
    assert client.get("/api/v1/auth/users", headers=citizen["headers"]).status_code == 403
    users_list = client.get("/api/v1/auth/users", headers=admin["headers"]).get_json()
    assert len(users_list) >= 3

    # Admin cannot disable self
    assert (
        client.patch(
            f"/api/v1/auth/users/{admin['user']['id']}",
            headers=admin["headers"],
            json={"isActive": False},
        ).status_code
        == 400
    )

    # Admin can disable & re-activate another account + triggers security email
    dis_resp = client.patch(
        f"/api/v1/auth/users/{citizen['user']['id']}",
        headers=admin["headers"],
        json={"isActive": False},
    )
    assert dis_resp.status_code == 200 and dis_resp.get_json()["isActive"] is False
    assert any("Security" in e["subject"] and e["to"] == ["p7_cit@example.in"] for e in sent_emails)
    client.patch(
        f"/api/v1/auth/users/{citizen['user']['id']}",
        headers=admin["headers"],
        json={"isActive": True},
    )

    # Create two incidents with GPS timestamp
    inc1 = client.post(
        "/api/v1/incidents",
        headers=citizen["headers"],
        json={
            "title": "Bridge drain obstruction one",
            "description": "Floodwater rising near culvert requiring urgent pump clearance.",
            "category": "flood_waterlogging",
            "severity": "critical",
            "district": "Kodagu",
            "address": "Culvert Road 1",
            "latitude": 12.4244,
            "longitude": 75.7382,
            "locationAccuracyMeters": 10.0,
            "locationSource": "gps",
            "locationCapturedAt": "2026-12-12T16:30:00Z",
        },
    ).get_json()
    assert inc1["locationCapturedAt"] is not None

    inc2 = client.post(
        "/api/v1/incidents",
        headers=citizen["headers"],
        json={
            "title": "Second street blockage",
            "description": "Tree branch blocking ambulance access lane nearby.",
            "category": "road_obstruction",
            "severity": "high",
            "district": "Kodagu",
            "address": "Hospital Lane",
            "latitude": 12.426,
            "longitude": 75.741,
        },
    ).get_json()

    vol_id = client.get("/api/v1/volunteers/me", headers=volunteer["headers"]).get_json()["id"]

    # Admin assigns volunteer to inc1 -> assigning same volunteer to inc2 must fail with 409 conflict
    assert (
        client.post(
            f"/api/v1/volunteers/{vol_id}/assign",
            headers=admin["headers"],
            json={"incidentId": inc1["id"]},
        ).status_code
        == 200
    )
    assert (
        client.post(
            f"/api/v1/volunteers/{vol_id}/assign",
            headers=admin["headers"],
            json={"incidentId": inc2["id"]},
        ).status_code
        == 409
    )

    # Volunteer updates progress (sends admin progress alert) and resolves with completion photo
    comp_photo = client.post(
        "/api/v1/media/upload",
        headers=volunteer["headers"],
        data={"image": (_png_file(), "cleared.png", "image/png"), "category": "incidents"},
        content_type="multipart/form-data",
    ).get_json()

    prog_resp = client.patch(
        f"/api/v1/incidents/{inc1['id']}/status",
        headers=volunteer["headers"],
        json={"status": "in_progress", "note": "Started drainage pump clearance."},
    )
    assert prog_resp.status_code == 200
    assert any("Field Update" in e["subject"] and e["to"] == ["p7_adm@example.in"] for e in sent_emails)

    res_resp = client.patch(
        f"/api/v1/incidents/{inc1['id']}/status",
        headers=volunteer["headers"],
        json={
            "status": "resolved",
            "note": "Culvert cleared and traffic restored.",
            "completionImageAssetId": comp_photo["id"],
        },
    )
    assert res_resp.status_code == 200
    assert res_resp.get_json()["imageAssetId"] == comp_photo["id"]
    assert any("Mission Completed" in e["subject"] and e["to"] == ["p7_vol@example.in"] for e in sent_emails)

    # Now volunteer is available again and can accept inc2 once verified
    client.patch(
        f"/api/v1/incidents/{inc2['id']}/verify",
        headers=admin["headers"],
        json={"action": "verify"},
    )
    accept_resp = client.patch(
        f"/api/v1/incidents/{inc2['id']}/status",
        headers=volunteer["headers"],
        json={"status": "dispatched", "note": "Accepted mission."},
    )
    assert accept_resp.status_code == 200

    # Resource request confirmation + admin alert + allocation email + email audit logs endpoint
    hub = client.post(
        "/api/v1/resources/hubs",
        headers=admin["headers"],
        json={
            "name": "Kodagu Main Hub",
            "district": "Kodagu",
            "address": "Main Depot",
            "latitude": 12.42,
            "longitude": 75.73,
            "coordinatorName": "Depot Lead",
            "contactPhone": "+91 98450 33333",
            "items": [
                {
                    "sku": "WATER-20L",
                    "name": "20L Water",
                    "unit": "canisters",
                    "quantityAvailable": 200,
                    "minimumThreshold": 50,
                }
            ],
        },
    ).get_json()

    client.post(
        "/api/v1/resources/requests",
        headers=citizen["headers"],
        json={
            "sku": "WATER-20L",
            "itemName": "20L Water",
            "quantityRequested": 25,
            "targetDistrict": "Kodagu",
            "urgency": "high",
            "incidentId": inc2["id"],
        },
    )
    assert any("Resource Request Submitted" in e["subject"] and e["to"] == ["p7_cit@example.in"] for e in sent_emails)
    assert any("Logistics Alert" in e["subject"] and e["to"] == ["p7_adm@example.in"] for e in sent_emails)

    client.post(
        "/api/v1/resources/allocate",
        headers=admin["headers"],
        json={
            "hubId": hub["id"],
            "sku": "WATER-20L",
            "quantity": 25,
            "targetDistrict": "Kodagu",
            "incidentId": inc2["id"],
        },
    )
    assert any("Depot" in e["subject"] and e["to"] == ["p7_adm@example.in"] for e in sent_emails)

    assert client.get("/api/v1/notifications/email-logs", headers=citizen["headers"]).status_code == 403
    logs = client.get("/api/v1/notifications/email-logs", headers=admin["headers"]).get_json()
    assert len(logs) >= 5
    assert any(row["status"] == "accepted" for row in logs)
