from datetime import datetime, timedelta, timezone
from io import BytesIO
import cloudinary.uploader
from PIL import Image
import requests

from app.extensions import db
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
        folder = kwargs.get("folder", "lifegrid_flask/volunteers")
        pub_id = f"{folder}/delivery_{counter['n']}"
        return {
            "public_id": pub_id,
            "secure_url": f"https://res.cloudinary.com/demo-cloud/image/upload/v1/{pub_id}.png",
            "resource_type": "image",
            "bytes": len(file_obj.getvalue()),
            "width": 32,
            "height": 32,
        }

    monkeypatch.setattr(cloudinary.uploader, "upload", fake_upload)


def _mock_resend(app, monkeypatch):
    app.config["EMAIL_PROVIDER"] = "resend"
    app.config["RESEND_API_KEY"] = "re_test_key"
    app.config["EMAIL_FROM"] = "LIFEGRID <alerts@lifegrid.test>"
    app.config["EMAIL_RETRY_ATTEMPTS"] = 1
    sent = []

    class FakeResp:
        status_code = 200
        text = '{"id":"re_msg_p9"}'

        @staticmethod
        def json():
            return {"id": f"re_msg_p9_{len(sent) + 1}"}

    def fake_post(url, json=None, headers=None, timeout=10):
        sent.append({"to": json["to"], "subject": json["subject"]})
        return FakeResp()

    monkeypatch.setattr(requests, "post", fake_post)
    return sent


def test_all_india_dataset_and_structured_nominatim_fields(client, make_user, monkeypatch):
    location_service._CACHE.clear()
    location_service._LAST_REQUEST_TS = 0.0

    citizen = make_user(
        full_name="Priya Raman",
        email="priya.tn@example.in",
        role="citizen",
        district="Thanjavur",
    )

    admin_units = client.get("/api/v1/location/admin-units", headers=citizen["headers"])
    assert admin_units.status_code == 200
    data = admin_units.get_json()
    states_map = data["statesAndUts"]
    # Verify all 28 States + 8 UTs = 36 administrative entities exist
    assert len(states_map) == 36
    assert "Ladakh" in states_map and "Leh" in states_map["Ladakh"]
    assert "Maharashtra" in states_map and "Mumbai Suburban" in states_map["Maharashtra"]
    assert "Assam" in states_map and "Kamrup Metropolitan" in states_map["Assam"]
    assert "Lakshadweep" in states_map

    class FakeGeoResp:
        status_code = 200

        @staticmethod
        def json():
            return {
                "display_name": "Main Street, Thiruvaiyaru, Thanjavur, Tamil Nadu, 613204, India",
                "address": {
                    "country": "India",
                    "state": "Tamil Nadu",
                    "state_district": "Thanjavur District",
                    "village": "Thiruvaiyaru",
                    "road": "Main Street",
                    "postcode": "613204",
                },
            }

    monkeypatch.setattr(requests, "get", lambda *a, **kw: FakeGeoResp())

    geo = client.get(
        "/api/v1/location/reverse-geocode?lat=10.8833&lng=79.1001",
        headers=citizen["headers"],
    )
    assert geo.status_code == 200
    g = geo.get_json()
    assert g["country"] == "India"
    assert g["state"] == "Tamil Nadu"
    assert g["district"] == "Thanjavur"
    assert g["village"] == "Thiruvaiyaru"
    assert g["street"] == "Main Street"
    assert g["postcode"] == "613204"
    # Missing fields remain None instead of being fabricated
    assert g["ward"] is None
    assert g["landmark"] is None

    # Create exact GPS incident storing all detected & confirmed fields
    inc = client.post(
        "/api/v1/incidents",
        headers=citizen["headers"],
        json={
            "title": "Transformer oil leak on Main Street",
            "description": "Power hazard near primary school entrance.",
            "category": "power_outage",
            "severity": "high",
            "country": "India",
            "state": "Tamil Nadu",
            "district": "Thanjavur",
            "cityOrTown": "Thiruvaiyaru",
            "ward": "Locality not specified",
            "postcode": "613204",
            "address": "Main Street",
            "detectedAddress": g["formattedAddress"],
            "gpsLatitude": 10.8833,
            "gpsLongitude": 79.1001,
            "latitude": 10.8833,
            "longitude": 79.1001,
            "locationAccuracyMeters": 12,
            "locationSource": "gps",
        },
    )
    assert inc.status_code == 201
    inc_data = inc.get_json()
    assert inc_data["country"] == "India"
    assert inc_data["postcode"] == "613204"
    assert inc_data["isApproximateLocation"] is False
    assert "Thiruvaiyaru" in inc_data["detectedAddress"]

    # Approximate submission is explicitly flagged isApproximateLocation=True
    approx = client.post(
        "/api/v1/incidents",
        headers=citizen["headers"],
        json={
            "title": "Water tank overflow report",
            "description": "Reporting outage without GPS access.",
            "category": "flood_waterlogging",
            "severity": "moderate",
            "state": "Tamil Nadu",
            "district": "Thanjavur",
            "address": "Near Old Bridge",
        },
    )
    assert approx.status_code == 201
    assert approx.get_json()["isApproximateLocation"] is True


def test_volunteer_opt_in_live_location_sharing_and_auto_stop(app, client, make_user):
    citizen = make_user(
        full_name="Cit Kerala",
        email="cit.kl@example.in",
        role="citizen",
        district="Wayanad",
    )
    vol_a = make_user(
        full_name="Vol A",
        email="vol_a.kl@example.in",
        role="volunteer",
        district="Wayanad",
    )
    vol_b = make_user(
        full_name="Vol B",
        email="vol_b.kl@example.in",
        role="volunteer",
        district="Wayanad",
    )
    admin = make_user(
        full_name="Admin KL",
        email="adm.kl@example.in",
        role="admin",
        district="Wayanad",
    )

    with app.app_context():
        va_id = VolunteerProfile.query.filter_by(user_id=vol_a["user"]["id"]).first().id

    # Citizen cannot call volunteer live-location routes
    assert (
        client.post(
            "/api/v1/volunteers/me/live-location/start",
            headers=citizen["headers"],
            json={"latitude": 11.68, "longitude": 76.13},
        ).status_code
        == 403
    )

    # Volunteer without active assignment cannot start live sharing
    assert (
        client.post(
            "/api/v1/volunteers/me/live-location/start",
            headers=vol_a["headers"],
            json={"latitude": 11.68, "longitude": 76.13},
        ).status_code
        == 400
    )

    # Create incident & assign Vol A
    inc = client.post(
        "/api/v1/incidents",
        headers=citizen["headers"],
        json={
            "title": "Tree fall blocking Kalpetta highway",
            "description": "Emergency ambulance access blocked.",
            "category": "road_obstruction",
            "severity": "critical",
            "state": "Kerala",
            "district": "Wayanad",
            "address": "Kalpetta NH 766",
            "latitude": 11.6103,
            "longitude": 76.0828,
        },
    ).get_json()

    client.post(
        f"/api/v1/volunteers/{va_id}/assign",
        headers=admin["headers"],
        json={"incidentId": inc["id"]},
    )

    # Assigned volunteer starts live sharing
    started = client.post(
        "/api/v1/volunteers/me/live-location/start",
        headers=vol_a["headers"],
        json={"latitude": 11.6111, "longitude": 76.0833, "accuracyMeters": 18},
    )
    assert started.status_code == 200
    assert started.get_json()["isSharingLocation"] is True
    assert started.get_json()["liveAccuracyMeters"] == 18

    # Foreground update moves coordinates safely
    upd = client.patch(
        "/api/v1/volunteers/me/live-location",
        headers=vol_a["headers"],
        json={"latitude": 11.6122, "longitude": 76.0844, "accuracyMeters": 9},
    )
    assert upd.status_code == 200
    assert upd.get_json()["liveLatitude"] == 11.6122

    # Admin sees live volunteer coords on volunteers & map endpoints
    adm_map = client.get("/api/v1/incidents/map", headers=admin["headers"]).get_json()
    va_map = next(v for v in adm_map["volunteers"] if v["id"] == va_id)
    assert va_map["isSharingLocation"] is True
    assert va_map["liveLatitude"] == 11.6122

    # Citizen & unrelated Vol B NEVER see Vol A's live coordinates
    cit_vols = client.get("/api/v1/volunteers", headers=citizen["headers"]).get_json()
    va_cit = next(v for v in cit_vols if v["id"] == va_id)
    assert "liveLatitude" not in va_cit
    assert "isSharingLocation" not in va_cit

    vb_vols = client.get("/api/v1/volunteers", headers=vol_b["headers"]).get_json()
    va_vb = next(v for v in vb_vols if v["id"] == va_id)
    assert "liveLatitude" not in va_vb

    # Stale session (>2h old) automatically expires
    with app.app_context():
        prof = db.session.get(VolunteerProfile, va_id)
        prof.live_location_updated_at = datetime.now(timezone.utc) - timedelta(hours=3)
        db.session.commit()
    adm_stale = client.get("/api/v1/volunteers", headers=admin["headers"]).get_json()
    va_stale = next(v for v in adm_stale if v["id"] == va_id)
    assert va_stale["isSharingLocation"] is False
    assert "liveLatitude" not in va_stale

    # Restart live sharing, then click Stop Sharing -> clears coordinates
    client.post(
        "/api/v1/volunteers/me/live-location/start",
        headers=vol_a["headers"],
        json={"latitude": 11.6105, "longitude": 76.0829},
    )
    stopped = client.post("/api/v1/volunteers/me/live-location/stop", headers=vol_a["headers"])
    assert stopped.status_code == 200
    assert stopped.get_json()["isSharingLocation"] is False

    # Restart sharing, then resolve incident -> sharing stops automatically
    client.post(
        "/api/v1/volunteers/me/live-location/start",
        headers=vol_a["headers"],
        json={"latitude": 11.6108, "longitude": 76.0830},
    )
    res = client.patch(
        f"/api/v1/incidents/{inc['id']}/status",
        headers=vol_a["headers"],
        json={"status": "resolved", "note": "Highway cleared."},
    )
    assert res.status_code == 200
    adm_final = client.get("/api/v1/volunteers", headers=admin["headers"]).get_json()
    va_final = next(v for v in adm_final if v["id"] == va_id)
    assert va_final["isSharingLocation"] is False
    assert "liveLatitude" not in va_final


def test_food_medicine_resource_coordination_shortage_and_delivery(
    app, client, make_user, monkeypatch
):
    _mock_cloudinary(app, monkeypatch)
    sent_emails = _mock_resend(app, monkeypatch)

    admin = make_user(full_name="Depot Admin", email="depot.adm@example.in", role="admin", district="Cuttack")
    vol_assigned = make_user(full_name="Vol Delivery", email="vol.del@example.in", role="volunteer", district="Cuttack")
    vol_other = make_user(full_name="Vol Other", email="vol.oth@example.in", role="volunteer", district="Cuttack")

    with app.app_context():
        vol_id = VolunteerProfile.query.filter_by(user_id=vol_assigned["user"]["id"]).first().id

    hub_resp = client.post(
        "/api/v1/resources/hubs",
        headers=admin["headers"],
        json={
            "name": "Cuttack Relief Depot",
            "district": "Cuttack",
            "address": "Link Road Godown 4",
            "latitude": 20.4625,
            "longitude": 85.8830,
            "coordinatorName": "Depot Lead",
            "contactPhone": "+91 98450 88990",
            "items": [
                {
                    "sku": "FOOD-PKT",
                    "name": "Dry Ration & Cooked Food Packets",
                    "category": "food",
                    "unit": "packets",
                    "quantityAvailable": 100,
                    "minimumThreshold": 50,
                    "expiryDate": "2026-12-20",
                },
                {
                    "sku": "MED-ORS",
                    "name": "ORS & Essential Medicines",
                    "category": "medicine",
                    "unit": "kits",
                    "quantityAvailable": 40,
                    "minimumThreshold": 25,
                    "expiryDate": "2027-06-30",
                },
            ],
        },
    )
    assert hub_resp.status_code == 201
    hub = hub_resp.get_json()
    assert hub["items"][0]["category"] == "food"
    assert hub["items"][0]["expiryDate"] == "2026-12-20"

    # Incoming stock update records transaction history
    restock = client.patch(
        f"/api/v1/resources/hubs/{hub['id']}/inventory",
        headers=admin["headers"],
        json={"sku": "FOOD-PKT", "addQuantity": 20, "notes": "Morning kitchen batch"},
    )
    assert restock.status_code == 200
    assert restock.get_json()["items"][0]["quantityAvailable"] == 120

    # Over-allocation beyond 120 packets fails cleanly
    over = client.post(
        "/api/v1/resources/allocate",
        headers=admin["headers"],
        json={
            "hubId": hub["id"],
            "sku": "FOOD-PKT",
            "quantity": 500,
            "targetDistrict": "Cuttack",
        },
    )
    assert over.status_code == 400
    assert over.get_json()["error"] == "insufficient_stock"

    # Allocate 80 food packets (drops balance to 40 < 50 min threshold -> triggers shortage alert!)
    alloc = client.post(
        "/api/v1/resources/allocate",
        headers=admin["headers"],
        json={
            "hubId": hub["id"],
            "sku": "FOOD-PKT",
            "quantity": 80,
            "targetDistrict": "Cuttack",
            "deliveryLocation": "Mahanadi Flood Shelter Hall",
            "assignedVolunteerId": vol_id,
        },
    )
    assert alloc.status_code == 200
    assert alloc.get_json()["readinessStatus"] == "low_stock"
    assert alloc.get_json()["items"][0]["quantityAvailable"] == 40

    # Verify allocation email & shortage alert email accepted by Resend
    with app.app_context():
        assert (
            EmailDeliveryLog.query.filter_by(
                event_type="resource_shortage_alert", status="accepted"
            ).count()
            >= 1
        )
        assert (
            EmailDeliveryLog.query.filter_by(
                event_type="resource_allocation", status="accepted"
            ).count()
            >= 2
        )

    # Admin checks transaction history
    txs = client.get("/api/v1/resources/transactions", headers=admin["headers"]).get_json()
    assert len(txs) >= 3
    assert any(t["transactionType"] == "outgoing_allocation" and t["quantityDelta"] == -80 for t in txs)

    # Assigned volunteer sees their delivery assignment and updates progress + proof photo
    allocs = client.get("/api/v1/resources/allocations", headers=vol_assigned["headers"]).get_json()
    assert len(allocs) == 1
    alloc_id = allocs[0]["id"]

    # Unrelated volunteer blocked from updating this assigned delivery
    assert (
        client.patch(
            f"/api/v1/resources/allocations/{alloc_id}",
            headers=vol_other["headers"],
            json={"status": "in_transit"},
        ).status_code
        == 403
    )

    proof = client.post(
        "/api/v1/media/upload",
        headers=vol_assigned["headers"],
        data={"image": (_png_file(), "handed_over.png", "image/png"), "category": "volunteers"},
        content_type="multipart/form-data",
    ).get_json()

    delivered = client.patch(
        f"/api/v1/resources/allocations/{alloc_id}",
        headers=vol_assigned["headers"],
        json={
            "status": "delivered",
            "distributedQuantity": 80,
            "completionAssetId": proof["id"],
            "notes": "Distributed 80 meal packets at shelter.",
        },
    )
    assert delivered.status_code == 200
    assert delivered.get_json()["status"] == "delivered"
    assert delivered.get_json()["distributedQuantity"] == 80

    # Volunteer earned +25 resource_distribution verified points on delivery confirmation
    vol_sum = client.get("/api/v1/recognition/summary", headers=vol_assigned["headers"]).get_json()
    assert vol_sum["totalPoints"] == 25
    assert len(sent_emails) >= 2
