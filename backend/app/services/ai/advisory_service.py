from datetime import datetime, timedelta, timezone
from difflib import SequenceMatcher
import math
import re
import uuid
from werkzeug.datastructures import FileStorage

from app.models import Incident, ReliefGapZone, SupplyHub, VolunteerProfile
from app.services.ai.provider import (
    AiProviderError,
    get_gemini_provider,
    log_provider_fallback,
)
from app.services.incident_service import ALLOWED_CATEGORIES, ALLOWED_SEVERITIES
from app.utils.authz import is_authorized_admin
from app.utils.errors import ApiError
from app.utils.image_validation import validate_uploaded_image

CATEGORY_KEYWORDS: dict[str, tuple[str, ...]] = {
    "medical_emergency": ("ambulance", "medical", "insulin", "fever", "injury", "trauma", "hospital", "doctor", "patient", "breathing", "ಜ್ವರ", "ವೈದ್ಯಕೀಯ"),
    "road_obstruction": ("tree", "road", "highway", "lane", "traffic", "blocked", "bridge", "corridor", "pole", "ರಸ್ತೆ", "ಮರ"),
    "flood_waterlogging": ("flood", "waterlog", "submerged", "rain", "inundat", "drain", "lake", "river", "boat", "ನೀರು", "ಮಳೆ"),
    "power_outage": ("power", "electric", "transformer", "outage", "blackout", "generator", "wire", "feeder", "ವಿದ್ಯುತ್"),
    "structural_damage": ("landslide", "collapse", "crack", "wall", "building", "roof", "mudslide", "ಭೂಕುಸಿತ"),
    "supply_shortage": ("water", "ration", "food", "shortage", "tarp", "shelter", "canister", "ors", "kit", "ಕುಡಿಯುವ ನೀರು"),
}

AGENCY_BY_CATEGORY: dict[str, str] = {
    "flood_waterlogging": "Karnataka SDRF Boat & Urban Flood Unit",
    "medical_emergency": "108 EMRI Mobile Trauma & District Health Officer",
    "road_obstruction": "Municipal Civil Defence & Traffic Police",
    "power_outage": "State DISCOM / BESCOM Emergency Feeder Crew",
    "structural_damage": "NDRF / SDRF Structural Rescue & PWD Engineers",
    "supply_shortage": "District Food, Civil Supplies & Relief Depot Team",
}

CRITICAL_TERMS = (
    "critical", "trapped", "ambulance stuck", "life-threatening", "collapse",
    "unconscious", "breathing", "submerged", "landslide", "urgent", "emergency", "ತುರ್ತು",
)
HIGH_TERMS = ("heavy", "blocked", "outage", "shortage", "elderly", "children", "stranded", "fever")

TRANSLATION_PHRASE_BANK: list[dict[str, str]] = [
    {
        "kn": "ನಮ್ಮ ಬಡಾವಣೆಯಲ್ಲಿ ಮಳೆ ನೀರು 4 ಅಡಿ ತುಂಬಿದೆ. ವೃದ್ಧರು ಮತ್ತು ಮಕ್ಕಳಿಗೆ ಕುಡಿಯುವ ನೀರು ಬೇಕು.",
        "en": "Rainwater has flooded our neighbourhood up to 4 feet. Elderly residents and children urgently need drinking water.",
        "translit": "Namma badavaneyalli male neeru 4 adi tumbide. Vriddharu mattu makkalige kudiyuva neeru beku.",
    },
    {
        "kn": "ಪಣಂಬೂರು ಶಿಬಿರದಲ್ಲಿ ಜ್ವರ ಮತ್ತು ಉಸಿರಾಟದ ತೊಂದರೆಯ ರೋಗಿಗಳಿಗೆ ತುರ್ತು ವೈದ್ಯಕೀಯ ನೆರವು ಬೇಕಾಗಿದೆ.",
        "en": "Urgent medical triage required for patients with fever and breathing distress at Panambur shelter.",
        "translit": "Panambur shibiradalli jvara mattu usiratada tondareya rogigallige turtu vaidyakiya neravu bekagide.",
    },
    {
        "kn": "ಮರ ಬಿದ್ದು ಮುಖ್ಯ ರಸ್ತೆ ಸಂಪೂರ್ಣ ಬಂದ್ ಆಗಿದೆ, ಆಂಬ್ಯುಲೆನ್ಸ್ ಸಂಚಾರಕ್ಕೆ ತೊಂದರೆಯಾಗಿದೆ.",
        "en": "A fallen tree has completely blocked the main road, obstructing ambulance movement.",
        "translit": "Mara biddu mukhya raste sampurna band agide, ambulance sancharakke tondareyagide.",
    },
]

KN_TO_EN_GLOSSARY: dict[str, str] = {
    "ನೀರು": "water",
    "ಕುಡಿಯುವ ನೀರು": "drinking water",
    "ಮಳೆ": "rain",
    "ರಸ್ತೆ": "road",
    "ಮರ": "tree",
    "ಆಂಬ್ಯುಲೆನ್ಸ್": "ambulance",
    "ವೈದ್ಯಕೀಯ": "medical",
    "ಜ್ವರ": "fever",
    "ತುರ್ತು": "urgent",
    "ನೆರವು": "assistance",
    "ಶಿಬಿರ": "shelter",
    "ವಿದ್ಯುತ್": "electricity",
    "ಭೂಕುಸಿತ": "landslide",
}


def _haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371.0
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lon2 - lon1)
    a = (
        math.sin(dphi / 2.0) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2.0) ** 2
    )
    return 2.0 * r * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))


def _tokenize(text: str) -> set[str]:
    return {tok for tok in re.findall(r"[a-z0-9\u0c80-\u0cff]{3,}", text.lower())}


def _heuristic_classify(text: str, district: str | None = None) -> dict:
    lower = text.lower()
    scores: dict[str, int] = {cat: 0 for cat in ALLOWED_CATEGORIES}
    matched_entities: list[str] = []

    for cat, keywords in CATEGORY_KEYWORDS.items():
        for kw in keywords:
            if kw in lower:
                scores[cat] += 1
                matched_entities.append(kw.title())

    best_category = max(scores, key=lambda c: scores[c])
    best_hits = scores[best_category]
    if best_hits == 0:
        best_category = "supply_shortage"

    if any(term in lower for term in CRITICAL_TERMS):
        severity = "critical"
    elif any(term in lower for term in HIGH_TERMS):
        severity = "high"
    elif best_hits >= 1:
        severity = "moderate"
    else:
        severity = "low"

    if district:
        matched_entities.insert(0, district.strip())

    # Honest bounded heuristic score based on matched signal density
    confidence = min(85, 45 + best_hits * 12)
    deduped_entities = list(dict.fromkeys(matched_entities))[:6] or ["Unstructured Report"]

    first_sentence = re.split(r"[.!?\n]", text.strip())[0].strip()
    suggested_title = (first_sentence[:68] + "...") if len(first_sentence) > 68 else first_sentence

    return {
        "predictedCategory": best_category,
        "predictedSeverity": severity,
        "confidence": confidence,
        "recommendedAgency": AGENCY_BY_CATEGORY[best_category],
        "extractedEntities": deduped_entities,
        "suggestedTitle": suggested_title or "Field Incident Draft",
        "advisoryOnly": True,
        "provider": "heuristic_fallback",
    }


def classify_incident(payload: dict) -> dict:
    if not isinstance(payload, dict):
        raise ApiError("Request body must be JSON.", 400, "invalid_payload")

    text = (payload.get("text") or "").strip()
    district = (payload.get("district") or "").strip() or None
    if len(text) < 5:
        raise ApiError("text must be at least 5 characters.", 400, "validation_error")

    provider = get_gemini_provider()
    if provider:
        prompt = (
            "You are an emergency triage advisor for Indian disaster response. "
            "Classify the report below and return ONLY valid JSON with keys: "
            "predictedCategory (one of flood_waterlogging, medical_emergency, road_obstruction, "
            "power_outage, structural_damage, supply_shortage), "
            "predictedSeverity (one of critical, high, moderate, low), "
            "confidence (integer 1-100), recommendedAgency (string), "
            "extractedEntities (array of strings), suggestedTitle (short string <= 72 chars).\n"
            f"District hint: {district or 'Unspecified'}\nReport: {text}"
        )
        try:
            raw = provider.generate_json(prompt)
            cat = str(raw.get("predictedCategory", "")).strip()
            sev = str(raw.get("predictedSeverity", "")).strip()
            conf = int(raw.get("confidence", 0))
            if cat in ALLOWED_CATEGORIES and sev in ALLOWED_SEVERITIES and 1 <= conf <= 100:
                return {
                    "predictedCategory": cat,
                    "predictedSeverity": sev,
                    "confidence": conf,
                    "recommendedAgency": str(
                        raw.get("recommendedAgency") or AGENCY_BY_CATEGORY[cat]
                    ).strip(),
                    "extractedEntities": [
                        str(e).strip() for e in (raw.get("extractedEntities") or []) if str(e).strip()
                    ][:8],
                    "suggestedTitle": str(raw.get("suggestedTitle") or text[:68]).strip()[:72],
                    "advisoryOnly": True,
                    "provider": "gemini",
                }
        except (AiProviderError, TypeError, ValueError) as exc:
            log_provider_fallback("classify_incident", exc)

    return _heuristic_classify(text, district)


ALLOWED_AI_ROLES = {"citizen", "volunteer", "admin"}


def _resolve_ai_access_scope(current_user) -> tuple[str, bool, str | None]:
    """Validate authenticated user role/district and return (role, is_admin, scoped_district)."""
    if current_user is None or not getattr(current_user, "is_active", False):
        raise ApiError("Authentication required.", 401, "unauthorized")

    role = (getattr(current_user, "role", None) or "").strip().lower()
    if role not in ALLOWED_AI_ROLES:
        raise ApiError(
            "You do not have permission to access AI tools.",
            403,
            "forbidden",
        )

    if role == "admin":
        if not is_authorized_admin(current_user):
            raise ApiError(
                "This administrator account is not in the authorized administrator allowlist.",
                403,
                "forbidden",
            )
        return role, True, None

    user_district = (getattr(current_user, "district", None) or "").strip()
    if not user_district:
        raise ApiError(
            "A registered district is required to access district-scoped AI tools.",
            403,
            "forbidden",
        )
    return role, False, user_district


def find_duplicate_candidates(payload: dict, current_user=None) -> list[dict]:
    _, is_admin, scoped_district = _resolve_ai_access_scope(current_user)
    if not isinstance(payload, dict):
        raise ApiError("Request body must be JSON.", 400, "invalid_payload")

    title = (payload.get("title") or "").strip()
    description = (payload.get("description") or "").strip()
    if not title and not description:
        raise ApiError("title or description is required.", 400, "validation_error")

    try:
        latitude = float(payload["latitude"])
        longitude = float(payload["longitude"])
    except (KeyError, TypeError, ValueError):
        raise ApiError("Valid numeric latitude and longitude are required.", 400, "validation_error")

    if not (-90.0 <= latitude <= 90.0) or not (-180.0 <= longitude <= 180.0):
        raise ApiError("Coordinates out of valid geographic bounds.", 400, "validation_error")

    query_text = f"{title} {description}".strip()
    query_tokens = _tokenize(query_text)

    inc_query = Incident.query.filter(Incident.status != "resolved")
    if not is_admin:
        inc_query = inc_query.filter(Incident.district == scoped_district)
    active_incidents = inc_query.all()
    candidates: list[dict] = []

    for inc in active_incidents:
        dist_km = round(_haversine_km(latitude, longitude, inc.latitude, inc.longitude), 2)
        inc_text = f"{inc.title} {inc.description}".strip()
        inc_tokens = _tokenize(inc_text)

        overlap = query_tokens & inc_tokens
        union = query_tokens | inc_tokens
        jaccard = (len(overlap) / len(union)) if union else 0.0
        seq_ratio = SequenceMatcher(None, query_text.lower(), inc_text.lower()).ratio()
        text_score = max(jaccard, seq_ratio)

        spatial_bonus = 0.25 if dist_km <= 2.0 else (0.12 if dist_km <= 5.0 else 0.0)
        combined = min(99, int(round((text_score * 0.75 + spatial_bonus) * 100)))

        if dist_km <= 10.0 and (combined >= 35 or len(overlap) >= 2):
            reason_parts = [f"Located {dist_km} km from active incident {inc.reference_code}"]
            if overlap:
                reason_parts.append(f"shared terms: {', '.join(sorted(overlap)[:4])}")
            candidates.append(
                {
                    "incidentId": inc.id,
                    "referenceCode": inc.reference_code,
                    "title": inc.title,
                    "district": inc.district,
                    "distanceKm": dist_km,
                    "similarityScore": combined,
                    "reason": "; ".join(reason_parts) + ". Requires coordinator review before merging.",
                }
            )

    candidates.sort(key=lambda c: (-c["similarityScore"], c["distanceKm"]))
    return candidates[:5]


def generate_situation_summary(payload: dict, current_user=None) -> dict:
    _, is_admin, scoped_district = _resolve_ai_access_scope(current_user)
    if not isinstance(payload, dict):
        raise ApiError("Request body must be JSON.", 400, "invalid_payload")

    if is_admin:
        district = (payload.get("district") or "").strip() or "All Active Districts"
    else:
        district = scoped_district

    try:
        window_hours = int(payload.get("timeWindowHours", 24))
    except (TypeError, ValueError):
        raise ApiError("timeWindowHours must be an integer.", 400, "validation_error")
    if window_hours <= 0 or window_hours > 720:
        raise ApiError("timeWindowHours must be between 1 and 720.", 400, "validation_error")

    is_corridor = is_admin and district.lower() in {
        "all",
        "all active districts",
        "karnataka multi-district corridor",
        "karnataka",
    }
    cutoff = datetime.now(timezone.utc) - timedelta(hours=window_hours)

    inc_query = Incident.query.filter(Incident.reported_at >= cutoff)
    hub_query = SupplyHub.query
    gap_query = ReliefGapZone.query
    vol_query = VolunteerProfile.query

    if not is_corridor:
        inc_query = inc_query.filter(Incident.district == district)
        hub_query = hub_query.filter(SupplyHub.district == district)
        gap_query = gap_query.filter(ReliefGapZone.district == district)
        vol_query = vol_query.filter(VolunteerProfile.district == district)

    incidents = inc_query.order_by(Incident.reported_at.desc()).all()
    hubs = hub_query.all()
    gaps = gap_query.all()
    volunteers = vol_query.all()

    open_incidents = [i for i in incidents if i.status != "resolved"]
    critical_incidents = [i for i in open_incidents if i.severity == "critical"]
    pending_verification = [i for i in open_incidents if i.verification_status == "pending"]
    available_vols = [v for v in volunteers if v.availability == "available"]
    deficit_hubs = [h for h in hubs if h.readiness_status != "nominal"]
    severe_gaps = [g for g in gaps if g.gap_severity == "severe"]

    bottlenecks: list[str] = []
    directives: list[str] = []

    if pending_verification:
        bottlenecks.append(
            f"{len(pending_verification)} active incident(s) await admin verification before dispatch."
        )
        directives.append("Review pending incident reports in the Admin Command triage queue.")

    for hub in deficit_hubs[:3]:
        bottlenecks.append(
            f"{hub.name} ({hub.district}) is currently in '{hub.readiness_status.replace('_', ' ')}' posture."
        )
        directives.append(f"Evaluate stock replenishment for {hub.name} ({hub.district}).")

    for gap in severe_gaps[:3]:
        bottlenecks.append(
            f"{gap.taluk_or_ward} ({gap.district}) reports {gap.supply_coverage_percent}% coverage; primary shortage: {gap.primary_shortage}."
        )
        directives.append(gap.recommended_action)

    if not incidents:
        headline = f"No reported incidents in {district} over the last {window_hours}h"
        brief = (
            f"Database query returned 0 incident records for {district} within the past {window_hours} hours. "
            f"Tracked assets: {len(available_vols)}/{len(volunteers)} available responders and {len(hubs)} supply hub(s)."
        )
        if not bottlenecks:
            bottlenecks.append("No active bottlenecks recorded in current database telemetry.")
        if not directives:
            directives.append("Continue routine monitoring; no unverified emergency actions pending.")
    else:
        headline = (
            f"{district}: {len(open_incidents)} active incident(s) ({len(critical_incidents)} critical) in last {window_hours}h"
        )
        affected_total = sum(i.affected_people for i in open_incidents)
        brief = (
            f"Recorded {len(incidents)} total incident(s) ({len(open_incidents)} open, {affected_total} citizens affected) "
            f"in {district} over the last {window_hours} hours. "
            f"Ready responders: {len(available_vols)} of {len(volunteers)}. "
            f"All summaries and directives below are advisory and require human coordinator sign-off."
        )
        if not bottlenecks:
            bottlenecks.append("No supply hub deficits or severe relief gap zones flagged in database.")
        if not directives:
            directives.append("Maintain coordinator oversight on open incident timelines.")

    fallback_summary = {
        "district": district,
        "timeWindowHours": window_hours,
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "headline": headline,
        "operationalBrief": brief,
        "keyBottlenecks": bottlenecks,
        "recommendedDirectives": directives,
        "advisoryOnly": True,
    }

    provider = get_gemini_provider()
    if provider and incidents:
        context = {
            "district": district,
            "windowHours": window_hours,
            "openIncidents": [
                {
                    "ref": i.reference_code,
                    "title": i.title,
                    "severity": i.severity,
                    "status": i.status,
                    "verificationStatus": i.verification_status,
                    "affectedPeople": i.affected_people,
                }
                for i in open_incidents[:15]
            ],
            "availableResponders": len(available_vols),
            "deficitHubs": [h.name for h in deficit_hubs],
        }
        prompt = (
            "Summarize ONLY the provided emergency database telemetry without inventing facts or numbers. "
            "Return JSON with keys: headline (string), operationalBrief (string), "
            "keyBottlenecks (array of strings), recommendedDirectives (array of advisory strings).\n"
            f"Telemetry: {context}"
        )
        try:
            raw = provider.generate_json(prompt)
            if raw.get("headline") and raw.get("operationalBrief"):
                return {
                    "district": district,
                    "timeWindowHours": window_hours,
                    "generatedAt": datetime.now(timezone.utc).isoformat(),
                    "headline": str(raw["headline"]).strip(),
                    "operationalBrief": str(raw["operationalBrief"]).strip(),
                    "keyBottlenecks": [str(x) for x in (raw.get("keyBottlenecks") or bottlenecks)],
                    "recommendedDirectives": [
                        str(x) for x in (raw.get("recommendedDirectives") or directives)
                    ],
                    "advisoryOnly": True,
                }
        except (AiProviderError, TypeError, ValueError) as exc:
            log_provider_fallback("generate_situation_summary", exc)

    return fallback_summary


def predict_resource_demand(payload: dict, current_user=None) -> list[dict]:
    _, is_admin, scoped_district = _resolve_ai_access_scope(current_user)
    if not isinstance(payload, dict):
        raise ApiError("Request body must be JSON.", 400, "invalid_payload")

    try:
        horizon = int(payload.get("horizonHours", 24))
    except (TypeError, ValueError):
        raise ApiError("horizonHours must be 24 or 72.", 400, "validation_error")
    if horizon not in (24, 72):
        raise ApiError("horizonHours must be 24 or 72.", 400, "validation_error")

    inc_query = Incident.query.filter(Incident.status != "resolved")
    gap_query = ReliefGapZone.query
    hub_query = SupplyHub.query

    if not is_admin:
        inc_query = inc_query.filter(Incident.district == scoped_district)
        gap_query = gap_query.filter(ReliefGapZone.district == scoped_district)
        hub_query = hub_query.filter(SupplyHub.district == scoped_district)

    open_incidents = inc_query.all()
    gap_zones = gap_query.all()
    hubs = hub_query.all()

    districts = sorted(
        {i.district for i in open_incidents} | {g.district for g in gap_zones}
    )
    if not districts:
        return []

    days = horizon / 24.0
    rows: list[dict] = []

    for dist in districts:
        dist_incidents = [i for i in open_incidents if i.district == dist]
        dist_gaps = [g for g in gap_zones if g.district == dist]
        dist_hubs = [h for h in hubs if h.district == dist]

        affected_from_incidents = sum(i.affected_people for i in dist_incidents)
        affected_from_gaps = sum(g.population_at_risk for g in dist_gaps)
        effective_pop = max(affected_from_incidents, int(affected_from_gaps * 0.25))

        medical_incidents = sum(
            1 for i in dist_incidents if i.category == "medical_emergency"
        )
        flood_incidents = sum(
            1 for i in dist_incidents if i.category in {"flood_waterlogging", "structural_damage"}
        )

        water_litres = int(round(effective_pop * 4.0 * days))
        medical_kits = int(round((medical_incidents * 15 + len(dist_incidents) * 3) * days))
        ration_packs = int(round(effective_pop * 1.5 * days))
        tarpaulins = int(round((flood_incidents * 12 + len(dist_gaps) * 20) * (1.0 if horizon == 24 else 1.5)))
        boats = 1 if flood_incidents > 0 else 0
        if flood_incidents >= 3:
            boats = 2

        # Confidence reflects actual data signals present in DB (incidents + gaps + depot telemetry)
        signal_count = (1 if dist_incidents else 0) + (1 if dist_gaps else 0) + (1 if dist_hubs else 0)
        confidence = min(90, 40 + signal_count * 15)

        rows.append(
            {
                "district": dist,
                "horizonHours": horizon,
                "drinkingWaterLitres": water_litres,
                "medicalKits": medical_kits,
                "dryRationPacks": ration_packs,
                "tarpaulins": tarpaulins,
                "rescueBoats": boats,
                "confidencePercent": confidence,
            }
        )

    return rows


def compute_smart_matches(payload: dict | None = None, current_user=None) -> list[dict]:
    """Advisory volunteer-to-incident-to-hub matching. Never performs automatic dispatch."""
    role, is_admin, scoped_district = _resolve_ai_access_scope(current_user)
    if role == "citizen":
        raise ApiError(
            "Smart volunteer dispatch matching is restricted to coordinators and volunteers.",
            403,
            "forbidden",
        )

    if not is_admin:
        filter_district = scoped_district
    else:
        filter_district = None
        if isinstance(payload, dict) and payload.get("district"):
            filter_district = str(payload["district"]).strip()

    inc_query = Incident.query.filter(
        Incident.status != "resolved",
        Incident.verification_status != "rejected",
        Incident.assigned_volunteer_id.is_(None),
    )
    vol_query = VolunteerProfile.query.filter_by(availability="available")
    hub_query = SupplyHub.query
    if filter_district:
        inc_query = inc_query.filter(Incident.district == filter_district)
        vol_query = vol_query.filter(VolunteerProfile.district == filter_district)
        hub_query = hub_query.filter(SupplyHub.district == filter_district)

    open_incidents = inc_query.order_by(Incident.reported_at.desc()).all()
    available_volunteers = vol_query.all()
    hubs = hub_query.all()

    if not open_incidents or not available_volunteers:
        return []

    suggestions: list[dict] = []
    for inc in open_incidents[:10]:
        best_vol = None
        best_score = -1
        best_eta = 45

        for vol in available_volunteers:
            dist_km = _haversine_km(inc.latitude, inc.longitude, vol.latitude, vol.longitude)
            eta = max(8, min(180, int(round(dist_km * 2.2 + 8))))

            score = 40
            if vol.district == inc.district:
                score += 25
            if dist_km <= 10.0:
                score += 15
            elif dist_km <= 30.0:
                score += 8

            skill_text = " ".join(vol.skills or []).lower()
            cat_words = inc.category.replace("_", " ").split()
            if any(w in skill_text for w in cat_words):
                score += 15

            score = min(98, score)
            if score > best_score:
                best_score = score
                best_vol = vol
                best_eta = eta

        if not best_vol:
            continue

        best_hub = None
        if hubs:
            best_hub = min(
                hubs,
                key=lambda h: (
                    0 if h.district == inc.district else 1,
                    0 if h.readiness_status == "nominal" else 1,
                    _haversine_km(inc.latitude, inc.longitude, h.latitude, h.longitude),
                ),
            )

        suggestions.append(
            {
                "id": f"match-{inc.id[:8]}-{best_vol.id[:8]}",
                "incidentId": inc.id,
                "incidentTitle": inc.title,
                "district": inc.district,
                "suggestedVolunteerId": best_vol.id,
                "suggestedVolunteerName": f"{best_vol.full_name} ({best_vol.call_sign})",
                "suggestedHubId": best_hub.id if best_hub else "",
                "suggestedHubName": best_hub.name if best_hub else "No Regional Depot Registered",
                "estimatedEtaMinutes": best_eta,
                "matchScorePercent": best_score,
                "rationale": (
                    f"Advisory match based on {'same-district presence' if best_vol.district == inc.district else 'nearest available unit'}, "
                    f"estimated {best_eta} min travel time, and responder availability. Admin approval required."
                ),
                "status": "pending",
            }
        )

    suggestions.sort(key=lambda s: -s["matchScorePercent"])
    return suggestions


def translate_bilingual(payload: dict) -> dict:
    if not isinstance(payload, dict):
        raise ApiError("Request body must be JSON.", 400, "invalid_payload")

    text = (payload.get("text") or "").strip()
    source_lang = (payload.get("sourceLanguage") or "").strip().lower()
    target_lang = (payload.get("targetLanguage") or "").strip().lower()

    if not text:
        raise ApiError("text is required.", 400, "validation_error")
    if source_lang not in {"en", "kn"} or target_lang not in {"en", "kn"} or source_lang == target_lang:
        raise ApiError(
            "sourceLanguage and targetLanguage must be opposite values of 'en' and 'kn'.",
            400,
            "validation_error",
        )

    lower = text.lower()
    urgency = "critical" if any(t in lower for t in CRITICAL_TERMS) else (
        "high" if any(t in lower for t in HIGH_TERMS) else "moderate"
    )

    provider = get_gemini_provider()
    if provider:
        prompt = (
            f"Translate this Indian emergency response message from {source_lang} to {target_lang}. "
            "Return ONLY JSON with keys: translatedText (string), transliteration (string or null), "
            "urgencyDetected (one of critical, high, moderate, low).\n"
            f"Message: {text}"
        )
        try:
            raw = provider.generate_json(prompt)
            translated = str(raw.get("translatedText") or "").strip()
            detected = str(raw.get("urgencyDetected") or urgency).strip().lower()
            if translated and detected in ALLOWED_SEVERITIES:
                return {
                    "sourceLanguage": source_lang,
                    "targetLanguage": target_lang,
                    "sourceText": text,
                    "translatedText": translated,
                    "transliteration": raw.get("transliteration"),
                    "urgencyDetected": detected,
                }
        except (AiProviderError, TypeError, ValueError) as exc:
            log_provider_fallback("translate_bilingual", exc)

    for entry in TRANSLATION_PHRASE_BANK:
        if source_lang == "kn" and entry["kn"] == text:
            return {
                "sourceLanguage": "kn",
                "targetLanguage": "en",
                "sourceText": text,
                "translatedText": entry["en"],
                "transliteration": entry["translit"],
                "urgencyDetected": urgency,
            }
        if source_lang == "en" and entry["en"] == text:
            return {
                "sourceLanguage": "en",
                "targetLanguage": "kn",
                "sourceText": text,
                "translatedText": entry["kn"],
                "transliteration": entry["translit"],
                "urgencyDetected": urgency,
            }

    matched_terms = [
        f"{kn} ({en})"
        for kn, en in KN_TO_EN_GLOSSARY.items()
        if (source_lang == "kn" and kn in text) or (source_lang == "en" and en in lower)
    ]
    if source_lang == "kn":
        term_note = f" Key emergency terms detected: {', '.join(matched_terms)}." if matched_terms else ""
        translated_fallback = (
            f"[Fallback Glossary Assist — live AI translator unavailable]{term_note} Original Kannada message preserved for bilingual coordinator review."
        )
    else:
        term_note = f" ಗುರುತಿಸಿದ ತುರ್ತು ಪದಗಳು: {', '.join(matched_terms)}." if matched_terms else ""
        translated_fallback = (
            f"[ಫಾಲ್‌ಬ್ಯಾಕ್ ಸಹಾಯ — ಲೈವ್ AI ಅನುವಾದಕ ಲಭ್ಯವಿಲ್ಲ]{term_note} ದ್ವಿಭಾಷಾ ಸಮನ್ವಯಕಾರರ ಪರಿಶೀಲನೆಗೆ ಮೂಲ ಸಂದೇಶ ಉಳಿಸಲಾಗಿದೆ."
        )

    return {
        "sourceLanguage": source_lang,
        "targetLanguage": target_lang,
        "sourceText": text,
        "translatedText": translated_fallback,
        "transliteration": None,
        "urgencyDetected": urgency,
    }


def analyze_incident_image(file_obj: FileStorage | None, image_url: str | None = None) -> dict:
    image_bytes: bytes | None = None
    mime_type: str | None = None
    image_label = ""
    dimensions: tuple[int, int] | None = None

    if file_obj is not None:
        image_bytes, mime_type, image_label, dimensions = validate_uploaded_image(file_obj)
    elif image_url:
        cleaned_url = image_url.strip()
        if not (
            cleaned_url.startswith("/src/assets/")
            or cleaned_url.startswith("assets/")
        ):
            raise ApiError(
                "Upload an image file directly or reference an approved sample asset path.",
                400,
                "validation_error",
            )
        image_label = cleaned_url
    else:
        raise ApiError("An uploaded image file or sample imageUrl is required.", 400, "validation_error")

    provider = get_gemini_provider()
    if provider and image_bytes and mime_type:
        prompt = (
            "Analyze this field emergency photograph for disaster response triage. "
            "Return ONLY JSON with keys: detectedHazards (array of strings), "
            "suggestedCategory (one of flood_waterlogging, medical_emergency, road_obstruction, "
            "power_outage, structural_damage, supply_shortage), "
            "suggestedSeverity (one of critical, high, moderate, low), "
            "accessibilityImpact (string), draftDescription (string), confidence (integer 1-100)."
        )
        try:
            raw = provider.generate_json(prompt, image_bytes=image_bytes, mime_type=mime_type)
            cat = str(raw.get("suggestedCategory", "")).strip()
            sev = str(raw.get("suggestedSeverity", "")).strip()
            conf = int(raw.get("confidence", 0))
            if cat in ALLOWED_CATEGORIES and sev in ALLOWED_SEVERITIES and 1 <= conf <= 100:
                return {
                    "detectedHazards": [
                        str(h).strip() for h in (raw.get("detectedHazards") or []) if str(h).strip()
                    ][:6],
                    "suggestedCategory": cat,
                    "suggestedSeverity": sev,
                    "accessibilityImpact": str(raw.get("accessibilityImpact") or "").strip(),
                    "draftDescription": str(raw.get("draftDescription") or "").strip(),
                    "confidence": conf,
                }
        except (AiProviderError, TypeError, ValueError) as exc:
            log_provider_fallback("analyze_incident_image", exc)

    lower_label = image_label.lower()
    if "flood" in lower_label:
        category = "flood_waterlogging"
        hazards = ["Sample asset keyword: flood/waterlogging"]
    elif "medical" in lower_label:
        category = "medical_emergency"
        hazards = ["Sample asset keyword: medical triage"]
    elif "road" in lower_label or "block" in lower_label:
        category = "road_obstruction"
        hazards = ["Sample asset keyword: road obstruction"]
    else:
        category = "structural_damage"
        hazards = [
            f"Validated image upload ({dimensions[0]}x{dimensions[1]} px, {mime_type})"
            if dimensions
            else "Manual scene inspection required"
        ]

    return {
        "detectedHazards": hazards,
        "suggestedCategory": category,
        "suggestedSeverity": "moderate",
        "accessibilityImpact": (
            "Vision AI provider is not active; field responder or admin must confirm road access and hazards visually."
        ),
        "draftDescription": (
            f"Image-assisted draft from '{image_label}'. Human review required to verify hazard details before triage."
        ),
        "confidence": 40,
    }




def conversational_copilot(payload: dict, current_user=None) -> dict:
    role, is_admin, scoped_district = _resolve_ai_access_scope(current_user)
    if not isinstance(payload, dict):
        raise ApiError("Request body must be JSON.", 400, "invalid_payload")

    message = payload.get("message") or ""
    if not isinstance(message, str):
        raise ApiError("message must be a string.", 400, "validation_error")

    message = message.strip()
    if not message:
        raise ApiError("message is required.", 400, "validation_error")

    # Build queries according to the authenticated user's permissions.
    incident_query = Incident.query.filter(
        Incident.status != "resolved"
    )
    hub_query = SupplyHub.query.filter(
        SupplyHub.readiness_status != "nominal"
    )
    volunteer_query = VolunteerProfile.query.filter_by(
        availability="available"
    )
    gap_query = ReliefGapZone.query.filter_by(
        gap_severity="severe"
    )

    # Non-admin users can access operational summaries only for
    # their registered district.
    if not is_admin:
        incident_query = incident_query.filter(
            Incident.district == scoped_district
        )
        hub_query = hub_query.filter(
            SupplyHub.district == scoped_district
        )
        volunteer_query = volunteer_query.filter(
            VolunteerProfile.district == scoped_district
        )
        gap_query = gap_query.filter(
            ReliefGapZone.district == scoped_district
        )

    open_incidents = (
        incident_query
        .order_by(Incident.reported_at.desc())
        .all()
    )
    deficit_hubs = hub_query.all()
    available_vols = volunteer_query.all()
    severe_gaps = gap_query.all()

    referenced_incidents = open_incidents[:4]
    ref_codes = [
        incident.reference_code
        for incident in referenced_incidents
    ]

    display_district = "All districts" if is_admin else scoped_district

    provider = get_gemini_provider()

    if provider:
        db_context = {
            "userRole": role,
            "userDistrict": display_district,
            "openIncidentCount": len(open_incidents),
            "sampleOpenIncidents": [
                {
                    "ref": incident.reference_code,
                    "title": incident.title,
                    "district": incident.district,
                    "severity": incident.severity,
                    "status": incident.status,
                }
                for incident in referenced_incidents
            ],
            "deficitHubs": [
                {
                    "name": hub.name,
                    "district": hub.district,
                    "status": hub.readiness_status,
                }
                for hub in deficit_hubs[:5]
            ],
            "availableResponders": len(available_vols),
            "severeGaps": [
                {
                    "district": gap.district,
                    "ward": gap.taluk_or_ward,
                    "shortage": gap.primary_shortage,
                }
                for gap in severe_gaps[:5]
            ],
        }

        prompt = (
            "You are the LIFEGRID AI Operational Copilot. "
            "Answer the user's question concisely using ONLY "
            "the provided live database telemetry. "
            "Never invent incidents or claim automatic dispatch. "
            "State that coordinators must approve any actions.\n"
            f"Telemetry: {db_context}\n"
            f"User Question: {message}"
        )

        try:
            reply_text = provider.generate_text(prompt)

            if reply_text:
                return {
                    "id": f"msg-{uuid.uuid4().hex[:10]}",
                    "sender": "assistant",
                    "text": reply_text,
                    "timestamp": datetime.now(timezone.utc).isoformat(),
                    "referencedIncidentIds": ref_codes,
                }

        except AiProviderError as exc:
            log_provider_fallback(
                "conversational_copilot",
                exc,
            )

    # Safe deterministic fallback when Gemini is unavailable.
    if not open_incidents and not deficit_hubs and not severe_gaps:
        fallback_text = (
            f"Currently there are 0 active incidents and "
            f"0 flagged depot deficits in the database for "
            f"{display_district}. "
            f"Available responders on record: {len(available_vols)}. "
            "All recommendations remain advisory."
        )
    else:
        critical_count = sum(
            1
            for incident in open_incidents
            if incident.severity == "critical"
        )

        parts = [
            (
                f"Database status ({role} view - {display_district}): "
                f"{len(open_incidents)} open incident(s) "
                f"({critical_count} critical)"
            ),
            f"{len(available_vols)} available responder(s)",
            f"{len(deficit_hubs)} depot(s) below nominal threshold",
        ]

        if severe_gaps:
            parts.append(
                f"{len(severe_gaps)} severe relief gap zone(s)"
            )

        fallback_text = (
            "; ".join(parts)
            + ". Coordinators must review and approve any incident "
            "verification, dispatch, or stock transfer."
        )

    return {
        "id": f"msg-{uuid.uuid4().hex[:10]}",
        "sender": "assistant",
        "text": fallback_text,
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "referencedIncidentIds": ref_codes,
    }
