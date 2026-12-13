from io import BytesIO
import cloudinary.uploader
from PIL import Image
import requests

from app.models import EmailDeliveryLog, VolunteerProfile
from app.services import location_service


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
        pub_id = f"{folder}/img_{counter['n']}"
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


def _mock_resend(app, monkeypatch):
    app.config["EMAIL_PROVIDER"] = "resend"
    app.config["RESEND_API_KEY"] = "re_test_key"
    app.config["EMAIL_FROM"] = "LIFEGRID <alerts@lifegrid.test>"
    app.config["EMAIL_RETRY_ATTEMPTS"] = 1
    sent = []

    class FakeResp:
        status_code = 200
        text = '{"id":"re_msg_phase8"}'

        @staticmethod
        def json():
            return {"id": f"re_msg_{len(sent) + 1}"}

    def fake_post(url, json=None, headers=None, timeout=10):
        sent.append({"url": url, "json": json})
        return FakeResp()

    monkeypatch.setattr(requests, "post", fake_post)
    return sent


def test_all_india_incident_location_and_reverse_geocoding(app, client, make_user, monkeypatch):
    location_service._CACHE.clear()
    location_service._LAST_REQUEST_TS = 0.0

    citizen_a = make_user(
        full_name="Asha Negi",
        email="asha.himachal@example.in",
        role="citizen",
        district="Kullu",
    )
    citizen_b = make_user(
        full_name="Other Citizen",
        email="other.cit@example.in",
        role="citizen",
        district="Kullu",
    )
    admin = make_user(
        full_name="National SEOC Admin",
        email="seoc.admin@example.in",
        role="admin",
        district="New Delhi",
    )

    calls = {"count": 0}

    class FakeGeoResp:
        status_code = 200

        @staticmethod
        def json():
            return {
                "display_name": "Mall Road, Manali, Kullu, Himachal Pradesh, 175131, India",
                "address": {
                    "road": "Mall Road",
                    "town": "Manali",
                    "state_district": "Kullu District",
                    "state": "Himachal Pradesh",
                    "postcode": "175131",
                },
            }

    def fake_get(url, params=None, headers=None, timeout=6):
        calls["count"] += 1
        assert "LIFEGRID-India-Emergency-Platform" in headers["User-Agent"]
        return FakeGeoResp()

    monkeypatch.setattr(requests, "get", fake_get)

    # First reverse-geocode hits mocked Nominatim
    geo1 = client.get(
        "/api/v1/location/reverse-geocode?lat=32.2432&lng=77.1892",
        headers=citizen_a["headers"],
    )
    assert geo1.status_code == 200
    g1_data = geo1.get_json()
    assert g1_data["source"] == "nominatim"
    assert g1_data["state"] == "Himachal Pradesh"
    assert g1_data["district"] == "Kullu"
    assert g1_data["cityOrTown"] == "Manali"
    assert calls["count"] == 1

    # Second call with same rounded coordinates hits cache without HTTP request
    geo2 = client.get(
        "/api/v1/location/reverse-geocode?lat=32.24321&lng=77.18919",
        headers=citizen_a["headers"],
    )
    assert geo2.status_code == 200
    assert calls["count"] == 1

    # Uncached coordinate handles Nominatim failure gracefully without 500
    def failing_get(*args, **kwargs):
        raise requests.Timeout("timed out")

    monkeypatch.setattr(requests, "get", failing_get)
    geo_fail = client.get(
        "/api/v1/location/reverse-geocode?lat=34.1526&lng=77.5771",
        headers=citizen_a["headers"],
    )
    assert geo_fail.status_code == 200
    assert geo_fail.get_json()["source"] == "unavailable"
    assert "warning" in geo_fail.get_json()

    # Submit incident outside Karnataka with both original GPS fix and manually adjusted map pin
    inc_resp = client.post(
        "/api/v1/incidents",
        headers=citizen_a["headers"],
        json={
            "title": "Landslide blocking Manali approach",
            "description": "Debris across two lanes near Beas river bridge.",
            "category": "road_obstruction",
            "severity": "critical",
            "state": "Himachal Pradesh",
            "district": "Kullu",
            "cityOrTown": "Manali",
            "ward": "Ward 3",
            "address": "Near Beas Bridge",
            "gpsLatitude": 32.241,
            "gpsLongitude": 77.188,
            "latitude": 32.2432,
            "longitude": 77.1892,
            "locationAccuracyMeters": 14,
            "locationSource": "map_pin",
            "affectedPeople": 60,
        },
    )
    assert inc_resp.status_code == 201, inc_resp.get_json()
    inc_data = inc_resp.get_json()
    assert inc_data["state"] == "Himachal Pradesh"
    assert inc_data["district"] == "Kullu"
    assert inc_data["cityOrTown"] == "Manali"
    assert round(inc_data["gpsLatitude"], 3) == 32.241
    assert round(inc_data["latitude"], 4) == 32.2432
    assert inc_data["locationAccuracyMeters"] == 14

    # Arbitrary Indian district without coordinates falls back cleanly without failing
    leh_resp = client.post(
        "/api/v1/incidents",
        headers=citizen_a["headers"],
        json={
            "title": "Water pipeline freeze in Leh",
            "description": "Main drinking water supply frozen near market.",
            "category": "supply_shortage",
            "severity": "high",
            "state": "Ladakh",
            "district": "Leh",
            "cityOrTown": "Leh",
            "address": "Main Bazaar",
            "affectedPeople": 40,
        },
    )
    assert leh_resp.status_code == 201, leh_resp.get_json()
    assert leh_resp.get_json()["state"] == "Ladakh"
    assert leh_resp.get_json()["locationSource"] == "district_centroid"

    # Privacy check: unrelated citizen sees redacted coordinates, admin sees exact pin
    cit_b_list = client.get("/api/v1/incidents", headers=citizen_b["headers"]).get_json()
    b_item = next(x for x in cit_b_list if x["id"] == inc_data["id"])
    assert b_item["locationRestricted"] is True
    assert "gpsLatitude" not in b_item
    assert "gpsLongitude" not in b_item

    adm_detail = client.get(
        f"/api/v1/incidents/{inc_data['id']}", headers=admin["headers"]
    ).get_json()
    assert "locationRestricted" not in adm_detail
    assert round(adm_detail["gpsLatitude"], 3) == 32.241


def test_recognition_points_badges_appreciation_and_admin_audit(
    app, client, make_user, monkeypatch
):
    _mock_cloudinary(app, monkeypatch)
    sent_emails = _mock_resend(app, monkeypatch)

    citizen = make_user(
        full_name="Citizen Meera",
        email="meera.rec@example.in",
        role="citizen",
        district="Udupi",
    )
    volunteer = make_user(
        full_name="Volunteer Karthik",
        email="karthik.rec@example.in",
        role="volunteer",
        district="Udupi",
        skills=["Boat Rescue", "First Aid"],
    )
    admin = make_user(
        full_name="Admin Rao",
        email="rao.admin@example.in",
        role="admin",
        district="Udupi",
    )

    with app.app_context():
        vol_profile = VolunteerProfile.query.filter_by(user_id=volunteer["user"]["id"]).first()
        assert vol_profile is not None
        vol_id = vol_profile.id

    # Create incident, verify, assign volunteer, upload completion proof, and resolve
    inc = client.post(
        "/api/v1/incidents",
        headers=citizen["headers"],
        json={
            "title": "Flooded lane near Malpe harbor",
            "description": "Drainage overflow blocking ambulance movement.",
            "category": "flood_waterlogging",
            "severity": "high",
            "state": "Karnataka",
            "district": "Udupi",
            "cityOrTown": "Malpe",
            "address": "Malpe Harbor Road",
            "affectedPeople": 30,
        },
    ).get_json()

    assert (
        client.patch(
            f"/api/v1/incidents/{inc['id']}/verify",
            headers=admin["headers"],
            json={"action": "verify"},
        ).status_code
        == 200
    )

    assert (
        client.post(
            f"/api/v1/volunteers/{vol_id}/assign",
            headers=admin["headers"],
            json={"incidentId": inc["id"]},
        ).status_code
        == 200
    )

    comp_asset = client.post(
        "/api/v1/media/upload",
        headers=volunteer["headers"],
        data={
            "image": (_png_file(), "cleared.png", "image/png"),
            "category": "incidents",
            "entityType": "incident",
            "entityId": inc["id"],
        },
        content_type="multipart/form-data",
    )
    assert comp_asset.status_code == 201, comp_asset.get_json()
    comp_asset_id = comp_asset.get_json()["id"]

    res_upd = client.patch(
        f"/api/v1/incidents/{inc['id']}/status",
        headers=volunteer["headers"],
        json={
            "status": "resolved",
            "note": "Culvert cleared and traffic restored.",
            "completionImageAssetId": comp_asset_id,
        },
    )
    assert res_upd.status_code == 200

    # Volunteer should now have +50 (incident_resolved) +20 (completion_photo) = 70 pts + first_response badge
    vol_sum = client.get("/api/v1/recognition/summary", headers=volunteer["headers"]).get_json()
    assert vol_sum["totalPoints"] == 70
    assert any(
        b["badgeCode"] == "first_response" and b["status"] == "earned" for b in vol_sum["badges"]
    )

    # Re-resolving must NOT duplicate ledger points
    res_again = client.patch(
        f"/api/v1/incidents/{inc['id']}/status",
        headers=volunteer["headers"],
        json={"status": "resolved", "note": "Duplicate check"},
    )
    assert res_again.status_code == 200
    vol_sum_after = client.get(
        "/api/v1/recognition/summary", headers=volunteer["headers"]
    ).get_json()
    assert vol_sum_after["totalPoints"] == 70

    # Citizen sees eligible appreciation target and sends 5-star appreciation
    targets = client.get(
        "/api/v1/recognition/eligible-targets", headers=citizen["headers"]
    ).get_json()
    assert len(targets) == 1
    assert targets[0]["incidentId"] == inc["id"]
    assert targets[0]["alreadyAppreciated"] is False

    app_resp = client.post(
        "/api/v1/recognition/appreciate",
        headers=citizen["headers"],
        json={
            "incidentId": inc["id"],
            "stars": 5,
            "category": "calm_response",
            "message": "Arrived quickly and coordinated neighbors calmly.",
        },
    )
    assert app_resp.status_code == 201, app_resp.get_json()
    app_data = app_resp.get_json()
    assert app_data["stars"] == 5

    # Duplicate appreciation for same contribution must fail with 409
    dup_app = client.post(
        "/api/v1/recognition/appreciate",
        headers=citizen["headers"],
        json={
            "incidentId": inc["id"],
            "stars": 4,
            "category": "helpfulness",
            "message": "Trying to rate the same work twice.",
        },
    )
    assert dup_app.status_code == 409

    # Self-appreciation by volunteer on their own resolved incident must fail with 400
    self_app = client.post(
        "/api/v1/recognition/appreciate",
        headers=volunteer["headers"],
        json={
            "incidentId": inc["id"],
            "stars": 5,
            "category": "dedication",
            "message": "Self praise attempt must be rejected.",
        },
    )
    assert self_app.status_code == 400
    assert self_app.get_json()["error"] == "self_appreciation_blocked"

    # Resource request fulfilled for volunteer awards +25 resource_distribution + resource_supporter badge
    req_resp = client.post(
        "/api/v1/resources/requests",
        headers=volunteer["headers"],
        json={
            "sku": "KIT-MED-01",
            "itemName": "First Aid Medical Kits",
            "quantityRequested": 5,
            "targetDistrict": "Udupi",
            "urgency": "high",
        },
    )
    assert req_resp.status_code == 201
    req_id = req_resp.get_json()["id"]

    hub_resp = client.post(
        "/api/v1/resources/hubs",
        headers=admin["headers"],
        json={
            "name": "Udupi Depot",
            "district": "Udupi",
            "address": "Manipal Road",
            "latitude": 13.3409,
            "longitude": 74.7421,
            "coordinatorName": "Depot Lead",
            "contactPhone": "+91 98450 55667",
            "items": [
                {
                    "sku": "KIT-MED-01",
                    "name": "First Aid Medical Kits",
                    "unit": "kits",
                    "quantityAvailable": 20,
                    "minimumThreshold": 5,
                }
            ],
        },
    )
    assert hub_resp.status_code == 201, hub_resp.get_json()
    hub = hub_resp.get_json()

    fulfill = client.patch(
        f"/api/v1/resources/requests/{req_id}/review",
        headers=admin["headers"],
        json={"status": "fulfilled", "hubId": hub["id"], "notes": "Dispatched to Malpe"},
    )
    assert fulfill.status_code == 200

    vol_sum_res = client.get(
        "/api/v1/recognition/summary", headers=volunteer["headers"]
    ).get_json()
    assert vol_sum_res["totalPoints"] == 95
    assert any(b["badgeCode"] == "resource_supporter" for b in vol_sum_res["badges"])

    # Leaderboard exposes overall & monthly boards
    lb = client.get("/api/v1/recognition/leaderboard", headers=citizen["headers"]).get_json()
    assert len(lb["overallBoard"]) >= 1
    assert len(lb["monthlyBoard"]) >= 1
    assert lb["overallBoard"][0]["userId"] == volunteer["user"]["id"]
    assert lb["overallBoard"][0]["averageStars"] == 5.0

    # Non-admin blocked from admin audit/award
    assert (
        client.get("/api/v1/recognition/admin/audit", headers=citizen["headers"]).status_code
        == 403
    )

    # Admin awards manual commendation, then revokes a ledger tx and moderates appreciation & badge
    award_resp = client.post(
        "/api/v1/recognition/admin/award",
        headers=admin["headers"],
        json={
            "userId": volunteer["user"]["id"],
            "points": 30,
            "reason": "District commissioner relief commendation",
        },
    )
    assert award_resp.status_code == 201
    manual_tx_id = award_resp.get_json()["id"]

    audit = client.get("/api/v1/recognition/admin/audit", headers=admin["headers"]).get_json()
    assert len(audit["transactions"]) >= 4
    assert len(audit["badges"]) >= 2

    rev_tx = client.patch(
        f"/api/v1/recognition/admin/ledger/{manual_tx_id}/revoke",
        headers=admin["headers"],
        json={"reason": "Entered under wrong district batch"},
    )
    assert rev_tx.status_code == 200
    assert rev_tx.get_json()["status"] == "revoked"

    vol_after_rev = client.get(
        "/api/v1/recognition/summary", headers=volunteer["headers"]
    ).get_json()
    assert vol_after_rev["totalPoints"] == 95

    hide_app = client.patch(
        f"/api/v1/recognition/admin/appreciations/{app_data['id']}/moderate",
        headers=admin["headers"],
        json={"action": "hide", "reason": "Verified audit test hide"},
    )
    assert hide_app.status_code == 200
    assert hide_app.get_json()["moderationStatus"] == "hidden"

    first_badge_id = audit["badges"][0]["id"]
    rev_badge = client.patch(
        f"/api/v1/recognition/admin/badges/{first_badge_id}",
        headers=admin["headers"],
        json={"action": "revoke", "reason": "Re-evaluating audit criteria"},
    )
    assert rev_badge.status_code == 200
    assert rev_badge.get_json()["status"] == "revoked"

    assert len(sent_emails) >= 3
    with app.app_context():
        assert (
            EmailDeliveryLog.query.filter_by(event_type="recognition_award", status="accepted").count()
            >= 1
        )


def test_story_threaded_replies_sanitization_comment_moderation_and_emails(
    app, client, make_user, monkeypatch
):
    _mock_cloudinary(app, monkeypatch)
    sent_emails = _mock_resend(app, monkeypatch)

    volunteer = make_user(
        full_name="Story Vol",
        email="storyvol@example.in",
        role="volunteer",
        district="Mysuru",
    )
    citizen = make_user(
        full_name="Story Cit",
        email="storycit@example.in",
        role="citizen",
        district="Mysuru",
    )
    admin = make_user(
        full_name="Story Adm",
        email="storyadm@example.in",
        role="admin",
        district="Mysuru",
    )

    asset = client.post(
        "/api/v1/media/upload",
        headers=volunteer["headers"],
        data={"image": (_png_file(), "relief.png", "image/png"), "category": "volunteers"},
        content_type="multipart/form-data",
    ).get_json()

    story = client.post(
        "/api/v1/stories",
        headers=volunteer["headers"],
        json={
            "caption": "Ward 12 solar lamps installed",
            "description": "Volunteer crew mounted backup street lighting.",
            "district": "Mysuru",
            "photoAssetId": asset["id"],
            "consentConfirmed": True,
        },
    ).get_json()

    # Admin approves story -> volunteer earns +20 story_approved + community_helper badge
    approved = client.patch(
        f"/api/v1/stories/{story['id']}/moderate",
        headers=admin["headers"],
        json={"action": "approve", "note": "Verified safe for community feed"},
    )
    assert approved.status_code == 200

    vol_sum = client.get("/api/v1/recognition/summary", headers=volunteer["headers"]).get_json()
    assert vol_sum["totalPoints"] == 20
    assert any(b["badgeCode"] == "community_helper" for b in vol_sum["badges"])

    # Citizen likes story -> Resend story_like email sent
    liked = client.post(f"/api/v1/stories/{story['id']}/like", headers=citizen["headers"])
    assert liked.status_code == 200
    assert liked.get_json()["likesCount"] == 1

    # Citizen posts comment with HTML tags -> stripped cleanly
    c1 = client.post(
        f"/api/v1/stories/{story['id']}/comments",
        headers=citizen["headers"],
        json={"content": "<b>Great help</b> <script>alert(1)</script> thank you team!"},
    )
    assert c1.status_code == 201
    comment_obj = c1.get_json()["comments"][0]
    assert "<script>" not in comment_obj["content"]
    assert "<b>" not in comment_obj["content"]

    # Volunteer posts threaded reply referencing parentCommentId -> citizen gets reply email
    r1 = client.post(
        f"/api/v1/stories/{story['id']}/comments",
        headers=volunteer["headers"],
        json={
            "content": "Happy to serve the neighborhood anytime!",
            "parentCommentId": comment_obj["id"],
        },
    )
    assert r1.status_code == 201
    comments = r1.get_json()["comments"]
    assert len(comments) == 2
    assert comments[1]["parentCommentId"] == comment_obj["id"]

    # Admin hides the citizen's comment; citizen no longer sees it, admin still sees isHidden=True
    hid = client.patch(
        f"/api/v1/stories/comments/{comment_obj['id']}/moderate",
        headers=admin["headers"],
        json={"action": "hide", "reason": "Spam link test"},
    )
    assert hid.status_code == 200
    cit_feed = client.get("/api/v1/stories", headers=citizen["headers"]).get_json()
    target_cit = next(s for s in cit_feed["items"] if s["id"] == story["id"])
    assert all(c["id"] != comment_obj["id"] for c in target_cit["comments"])

    adm_feed = client.get("/api/v1/stories", headers=admin["headers"]).get_json()
    target_adm = next(s for s in adm_feed["items"] if s["id"] == story["id"])
    hidden_row = next(c for c in target_adm["comments"] if c["id"] == comment_obj["id"])
    assert hidden_row["isHidden"] is True

    assert len(sent_emails) >= 3
    with app.app_context():
        assert (
            EmailDeliveryLog.query.filter_by(
                event_type="community_story_like", status="accepted"
            ).count()
            == 1
        )
        assert (
            EmailDeliveryLog.query.filter_by(
                event_type="community_story_comment", status="accepted"
            ).count()
            >= 2
        )
