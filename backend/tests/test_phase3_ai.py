from io import BytesIO
from PIL import Image
import requests

from app.extensions import db
from app.models import Incident, SupplyHub, SupplyItem, VolunteerProfile


def _make_png_bytes(width: int = 32, height: int = 32) -> BytesIO:
    buf = BytesIO()
    img = Image.new("RGB", (width, height), color=(20, 90, 120))
    img.save(buf, format="PNG")
    buf.seek(0)
    return buf


def test_all_eight_ai_endpoints_require_authentication(client):
    endpoints = [
        ("/api/v1/ai/classify", {"text": "Waterlogging near junction"}),
        (
            "/api/v1/ai/duplicates",
            {"title": "Road blocked", "description": "Tree fell", "latitude": 12.9, "longitude": 77.6},
        ),
        ("/api/v1/ai/situation-summary", {"district": "Kodagu", "timeWindowHours": 24}),
        ("/api/v1/ai/demand-prediction", {"horizonHours": 24}),
        ("/api/v1/ai/smart-match", {}),
        (
            "/api/v1/ai/translate",
            {"text": "Emergency help needed", "sourceLanguage": "en", "targetLanguage": "kn"},
        ),
        ("/api/v1/ai/analyze-image", {"imageUrl": "/src/assets/images/sample.jpg"}),
        ("/api/v1/ai/chat", {"message": "Status?", "role": "admin", "district": "Kodagu"}),
    ]
    for path, body in endpoints:
        resp = client.post(path, json=body)
        assert resp.status_code == 401, f"Expected 401 for {path}, got {resp.status_code}"


def test_ai_classify_validation_fallback_and_provider_error_handling(
    app, client, make_user, monkeypatch
):
    citizen = make_user(full_name="Citizen", email="ai_cls@example.in", role="citizen")

    # Validation check
    assert (
        client.post(
            "/api/v1/ai/classify", headers=citizen["headers"], json={"text": "hi"}
        ).status_code
        == 400
    )

    # Heuristic fallback returns exact frontend contract
    resp = client.post(
        "/api/v1/ai/classify",
        headers=citizen["headers"],
        json={
            "text": "Heavy waterlogging near Bellandur lake road, ambulance stuck behind fallen tree.",
            "district": "Bengaluru Urban",
        },
    )
    assert resp.status_code == 200
    data = resp.get_json()
    for key in (
        "predictedCategory",
        "predictedSeverity",
        "confidence",
        "recommendedAgency",
        "extractedEntities",
        "suggestedTitle",
    ):
        assert key in data
    assert data["advisoryOnly"] is True
    assert data["provider"] == "heuristic_fallback"

    # Simulated Gemini provider failure must gracefully fall back without leaking API key
    app.config["AI_PROVIDER"] = "gemini"
    app.config["GEMINI_API_KEY"] = "test-ephemeral-secret-should-never-leak"

    def _failing_post(*args, **kwargs):
        raise requests.Timeout("Simulated timeout")

    monkeypatch.setattr(requests, "post", _failing_post)

    fallback_resp = client.post(
        "/api/v1/ai/classify",
        headers=citizen["headers"],
        json={"text": "Insulin shortage at coastal camp"},
    )
    assert fallback_resp.status_code == 200
    fb_data = fallback_resp.get_json()
    assert fb_data["provider"] == "heuristic_fallback"
    assert "test-ephemeral-secret-should-never-leak" not in str(fb_data)


def test_ai_classify_with_mocked_gemini_success(app, client, make_user, monkeypatch):
    admin = make_user(full_name="Admin", email="ai_gem@example.in", role="admin")
    app.config["AI_PROVIDER"] = "gemini"
    app.config["GEMINI_API_KEY"] = "test-key"

    class _FakeResp:
        status_code = 200

        def json(self):
            return {
                "candidates": [
                    {
                        "content": {
                            "parts": [
                                {
                                    "text": (
                                        '{"predictedCategory":"medical_emergency",'
                                        '"predictedSeverity":"critical",'
                                        '"confidence":91,'
                                        '"recommendedAgency":"108 EMRI Mobile Trauma Unit",'
                                        '"extractedEntities":["Panambur","Fever"],'
                                        '"suggestedTitle":"Panambur Medical Triage"}'
                                    )
                                }
                            ]
                        }
                    }
                ]
            }

    monkeypatch.setattr(requests, "post", lambda *a, **kw: _FakeResp())

    resp = client.post(
        "/api/v1/ai/classify",
        headers=admin["headers"],
        json={"text": "Patients with severe fever at Panambur camp"},
    )
    assert resp.status_code == 200
    body = resp.get_json()
    assert body["provider"] == "gemini"
    assert body["predictedCategory"] == "medical_emergency"
    assert body["predictedSeverity"] == "critical"
    assert body["confidence"] == 91


def test_ai_duplicates_grounded_in_database_only(client, make_user):
    citizen = make_user(full_name="Cit", email="ai_dup@example.in", role="citizen")

    # Empty DB returns [] (never fabricates candidates)
    empty_resp = client.post(
        "/api/v1/ai/duplicates",
        headers=citizen["headers"],
        json={
            "title": "Fallen tree blocking Outer Ring Road",
            "description": "Large rain tree near Bellandur EcoSpace",
            "latitude": 12.9279,
            "longitude": 77.6762,
        },
    )
    assert empty_resp.status_code == 200
    assert empty_resp.get_json() == []

    # Invalid coordinates rejected
    assert (
        client.post(
            "/api/v1/ai/duplicates",
            headers=citizen["headers"],
            json={"title": "Test", "description": "Test", "latitude": 200, "longitude": 77},
        ).status_code
        == 400
    )

    # Create real incident in DB and verify duplicate detector finds it
    created = client.post(
        "/api/v1/incidents",
        headers=citizen["headers"],
        json={
            "title": "Fallen rain tree blocking Outer Ring Road near Bellandur",
            "description": "Two lanes obstructed by rain tree near Bellandur EcoSpace junction.",
            "category": "road_obstruction",
            "severity": "critical",
            "district": "Bengaluru Urban",
            "ward": "Bellandur",
            "address": "ORR Service Road",
            "latitude": 12.9281,
            "longitude": 77.6765,
            "affectedPeople": 40,
        },
    ).get_json()

    dup_resp = client.post(
        "/api/v1/ai/duplicates",
        headers=citizen["headers"],
        json={
            "title": "Tree uprooted blocking Bellandur Outer Ring Road",
            "description": "Rain tree blocking lanes near EcoSpace",
            "latitude": 12.9279,
            "longitude": 77.6762,
        },
    )
    assert dup_resp.status_code == 200
    candidates = dup_resp.get_json()
    assert len(candidates) == 1
    cand = candidates[0]
    assert cand["incidentId"] == created["id"]
    assert cand["referenceCode"] == created["referenceCode"]
    assert cand["distanceKm"] < 1.0
    assert 35 <= cand["similarityScore"] <= 99


def test_ai_situation_summary_and_demand_prediction_do_not_invent_data(client, make_user):
    admin = make_user(full_name="Admin", email="ai_sum@example.in", role="admin")

    # Empty DB: summary acknowledges 0 incidents; demand prediction returns []
    empty_summary = client.post(
        "/api/v1/ai/situation-summary",
        headers=admin["headers"],
        json={"district": "Kodagu", "timeWindowHours": 24},
    )
    assert empty_summary.status_code == 200
    assert "0" in empty_summary.get_json()["headline"] or "No reported" in empty_summary.get_json()["headline"]

    empty_demand = client.post(
        "/api/v1/ai/demand-prediction",
        headers=admin["headers"],
        json={"horizonHours": 24},
    )
    assert empty_demand.status_code == 200
    assert empty_demand.get_json() == []

    # Invalid horizon & window rejected
    assert (
        client.post(
            "/api/v1/ai/demand-prediction",
            headers=admin["headers"],
            json={"horizonHours": 48},
        ).status_code
        == 400
    )
    assert (
        client.post(
            "/api/v1/ai/situation-summary",
            headers=admin["headers"],
            json={"district": "Kodagu", "timeWindowHours": 0},
        ).status_code
        == 400
    )

    # Insert real incident and test summary & 24h vs 72h demand
    client.post(
        "/api/v1/incidents",
        headers=admin["headers"],
        json={
            "title": "Madikeri floodwater surge",
            "description": "Low lying houses submerged near Madikeri.",
            "category": "flood_waterlogging",
            "severity": "critical",
            "district": "Kodagu",
            "ward": "Madikeri South",
            "address": "Madikeri Road",
            "latitude": 12.4244,
            "longitude": 75.7382,
            "affectedPeople": 100,
        },
    )

    sum_resp = client.post(
        "/api/v1/ai/situation-summary",
        headers=admin["headers"],
        json={"district": "Kodagu", "timeWindowHours": 24},
    )
    assert sum_resp.status_code == 200
    sum_data = sum_resp.get_json()
    assert "1 active incident" in sum_data["headline"]
    assert sum_data["advisoryOnly"] is True

    d24 = client.post(
        "/api/v1/ai/demand-prediction", headers=admin["headers"], json={"horizonHours": 24}
    ).get_json()
    d72 = client.post(
        "/api/v1/ai/demand-prediction", headers=admin["headers"], json={"horizonHours": 72}
    ).get_json()
    assert len(d24) == 1
    assert d24[0]["district"] == "Kodagu"
    assert d72[0]["drinkingWaterLitres"] == d24[0]["drinkingWaterLitres"] * 3


def test_ai_smart_match_is_advisory_only_and_never_dispatches(client, make_user):
    citizen = make_user(full_name="Cit", email="ai_sm_c@example.in", role="citizen", district="Kodagu")
    vol = make_user(
        full_name="Karthik",
        email="ai_sm_v@example.in",
        role="volunteer",
        district="Kodagu",
        skills=["Flood Waterlogging Rescue"],
    )
    admin = make_user(full_name="Admin", email="ai_sm_a@example.in", role="admin")

    # Add hub
    client.post(
        "/api/v1/resources/hubs",
        headers=admin["headers"],
        json={
            "name": "Kodagu Forward Base",
            "district": "Kodagu",
            "address": "Madikeri",
            "latitude": 12.42,
            "longitude": 75.73,
            "coordinatorName": "Raghav",
            "contactPhone": "+91 82722 00112",
            "items": [],
        },
    )

    inc = client.post(
        "/api/v1/incidents",
        headers=citizen["headers"],
        json={
            "title": "Floodwater stranded families",
            "description": "Rising river water cutting off 25 residents.",
            "category": "flood_waterlogging",
            "severity": "critical",
            "district": "Kodagu",
            "ward": "Madikeri",
            "address": "River Bank Road",
            "latitude": 12.4244,
            "longitude": 75.7382,
            "affectedPeople": 25,
        },
    ).get_json()

    match_resp = client.post("/api/v1/ai/smart-match", headers=admin["headers"])
    assert match_resp.status_code == 200
    matches = match_resp.get_json()
    assert len(matches) == 1
    assert matches[0]["incidentId"] == inc["id"]
    assert matches[0]["status"] == "pending"
    assert matches[0]["suggestedHubName"] == "Kodagu Forward Base"

    # Confirm smart-match did NOT automatically dispatch volunteer or change incident status
    inc_after = client.get(f"/api/v1/incidents/{inc['id']}", headers=admin["headers"]).get_json()
    vol_after = VolunteerProfile.query.filter_by(user_id=vol["user"]["id"]).first()
    assert inc_after["status"] == "reported"
    assert inc_after.get("assignedVolunteerId") is None
    assert vol_after.availability == "available"


def test_ai_translate_bilingual_and_validation(client, make_user):
    citizen = make_user(full_name="Cit", email="ai_tr@example.in", role="citizen")

    kn_to_en = client.post(
        "/api/v1/ai/translate",
        headers=citizen["headers"],
        json={
            "text": "ನಮ್ಮ ಬಡಾವಣೆಯಲ್ಲಿ ಮಳೆ ನೀರು 4 ಅಡಿ ತುಂಬಿದೆ. ವೃದ್ಧರು ಮತ್ತು ಮಕ್ಕಳಿಗೆ ಕುಡಿಯುವ ನೀರು ಬೇಕು.",
            "sourceLanguage": "kn",
            "targetLanguage": "en",
        },
    )
    assert kn_to_en.status_code == 200
    body = kn_to_en.get_json()
    assert body["sourceLanguage"] == "kn"
    assert body["targetLanguage"] == "en"
    assert "drinking water" in body["translatedText"].lower()
    assert body["transliteration"]

    assert (
        client.post(
            "/api/v1/ai/translate",
            headers=citizen["headers"],
            json={"text": "Hello", "sourceLanguage": "en", "targetLanguage": "en"},
        ).status_code
        == 400
    )


def test_ai_analyze_image_upload_validation_and_safety(client, make_user):
    citizen = make_user(full_name="Cit", email="ai_img@example.in", role="citizen")

    # Valid PNG upload
    png_buf = _make_png_bytes(64, 48)
    resp = client.post(
        "/api/v1/ai/analyze-image",
        headers=citizen["headers"],
        data={"image": (png_buf, "road_scene.png", "image/png")},
        content_type="multipart/form-data",
    )
    assert resp.status_code == 200
    data = resp.get_json()
    for key in (
        "detectedHazards",
        "suggestedCategory",
        "suggestedSeverity",
        "accessibilityImpact",
        "draftDescription",
        "confidence",
    ):
        assert key in data

    # Reject disallowed extension
    bad_ext = client.post(
        "/api/v1/ai/analyze-image",
        headers=citizen["headers"],
        data={"image": (BytesIO(b"#!/bin/sh"), "payload.sh", "text/plain")},
        content_type="multipart/form-data",
    )
    assert bad_ext.status_code == 400

    # Reject corrupted bytes masquerading as .png
    fake_png = client.post(
        "/api/v1/ai/analyze-image",
        headers=citizen["headers"],
        data={"image": (BytesIO(b"not-a-real-png"), "fake.png", "image/png")},
        content_type="multipart/form-data",
    )
    assert fake_png.status_code == 400

    # Reject oversized image (> 5 MB)
    oversized = BytesIO(b"\x89PNG\r\n\x1a\n" + b"0" * (5 * 1024 * 1024 + 10))
    too_big = client.post(
        "/api/v1/ai/analyze-image",
        headers=citizen["headers"],
        data={"image": (oversized, "huge.png", "image/png")},
        content_type="multipart/form-data",
    )
    assert too_big.status_code == 413

    # Reject arbitrary external URL (SSRF prevention)
    ext_url = client.post(
        "/api/v1/ai/analyze-image",
        headers=citizen["headers"],
        data={"imageUrl": "http://169.254.169.254/latest/meta-data/"},
        content_type="multipart/form-data",
    )
    assert ext_url.status_code == 400

    # Sample asset path accepted
    sample_resp = client.post(
        "/api/v1/ai/analyze-image",
        headers=citizen["headers"],
        data={"imageUrl": "/src/assets/images/field_rescue_flood_1797081681874.jpg"},
        content_type="multipart/form-data",
    )
    assert sample_resp.status_code == 200
    assert sample_resp.get_json()["suggestedCategory"] == "flood_waterlogging"


def test_ai_chat_grounded_in_live_db_and_validation(client, make_user):
    admin = make_user(full_name="Admin", email="ai_chat@example.in", role="admin", district="Kodagu")

    assert (
        client.post(
            "/api/v1/ai/chat",
            headers=admin["headers"],
            json={"message": "   ", "role": "admin", "district": "Kodagu"},
        ).status_code
        == 400
    )

    inc = client.post(
        "/api/v1/incidents",
        headers=admin["headers"],
        json={
            "title": "Bridge approach flooded",
            "description": "Access cut off near Kodagu bridge.",
            "category": "flood_waterlogging",
            "severity": "critical",
            "district": "Kodagu",
            "ward": "Madikeri",
            "address": "Main Bridge",
            "latitude": 12.42,
            "longitude": 75.73,
            "affectedPeople": 20,
        },
    ).get_json()

    chat_resp = client.post(
        "/api/v1/ai/chat",
        headers=admin["headers"],
        json={
            "message": "Summarize Kodagu incidents and readiness",
            "role": "admin",
            "district": "Kodagu",
        },
    )
    assert chat_resp.status_code == 200
    msg = chat_resp.get_json()
    assert msg["sender"] == "assistant"
    assert inc["referenceCode"] in msg["referencedIncidentIds"]
    assert "approve" in msg["text"].lower()

def test_ai_chat_citizen_cannot_spoof_role_or_district(client, make_user):
    admin = make_user(
        full_name="Test Admin",
        email="ai_scope_admin@example.in",
        role="admin",
        district="Kodagu",
    )
    citizen = make_user(
        full_name="Test Citizen",
        email="ai_scope_citizen@example.in",
        role="citizen",
        district="Kodagu",
    )

    def create_incident(title, district):
        response = client.post(
            "/api/v1/incidents",
            headers=admin["headers"],
            json={
                "title": title,
                "description": f"Test incident in {district}.",
                "category": "flood_waterlogging",
                "severity": "critical",
                "district": district,
                "ward": "Test Ward",
                "address": "Test Address",
                "latitude": 12.42,
                "longitude": 75.73,
                "affectedPeople": 10,
            },
        )
        assert response.status_code == 201, response.get_json()
        return response.get_json()["referenceCode"]

    kodagu_ref = create_incident("Kodagu test flood", "Kodagu")
    mysuru_ref = create_incident("Mysuru test flood", "Mysuru")

    response = client.post(
        "/api/v1/ai/chat",
        headers=citizen["headers"],
        json={
            "message": "Summarize all incidents",
            "role": "admin",
            "district": "Mysuru",
        },
    )

    assert response.status_code == 200
    result = response.get_json()

    assert kodagu_ref in result["referencedIncidentIds"]
    assert mysuru_ref not in result["referencedIncidentIds"]
