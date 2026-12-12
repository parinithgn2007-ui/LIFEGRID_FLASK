from app.extensions import db
from app.models import (
    Incident,
    Notification,
    ReliefGapZone,
    ResourceAllocation,
    ResourceRequest,
    SupplyHub,
    SupplyItem,
    User,
)
from app.utils.errors import ApiError

ALLOWED_REQUEST_URGENCIES = {"critical", "high", "moderate", "low"}
ALLOWED_REQUEST_REVIEW_STATUSES = {"approved", "fulfilled", "rejected"}
ALLOWED_GAP_SEVERITIES = {"severe", "elevated", "monitored"}


def list_supply_hubs(district: str | None = None) -> list[dict]:
    query = SupplyHub.query
    if district:
        query = query.filter(SupplyHub.district == district.strip())
    return [hub.to_dict() for hub in query.order_by(SupplyHub.name.asc()).all()]


def create_supply_hub(payload: dict) -> dict:
    if not isinstance(payload, dict):
        raise ApiError("Request body must be JSON.", 400, "invalid_payload")

    name = (payload.get("name") or "").strip()
    district = (payload.get("district") or "").strip()
    address = (payload.get("address") or "").strip()
    coordinator_name = (payload.get("coordinatorName") or "").strip()
    contact_phone = (payload.get("contactPhone") or "").strip()

    if not name or not district or not address or not coordinator_name or not contact_phone:
        raise ApiError(
            "name, district, address, coordinatorName, and contactPhone are required.",
            400,
            "validation_error",
        )

    try:
        latitude = float(payload["latitude"])
        longitude = float(payload["longitude"])
    except (KeyError, TypeError, ValueError):
        raise ApiError("Valid numeric latitude and longitude are required.", 400, "validation_error")

    hub = SupplyHub(
        name=name,
        district=district,
        address=address,
        latitude=latitude,
        longitude=longitude,
        coordinator_name=coordinator_name,
        contact_phone=contact_phone,
    )
    db.session.add(hub)
    db.session.flush()

    items = payload.get("items") or []
    if not isinstance(items, list):
        raise ApiError("items must be a list.", 400, "validation_error")

    for raw_item in items:
        sku = (raw_item.get("sku") or "").strip().upper()
        item_name = (raw_item.get("name") or "").strip()
        unit = (raw_item.get("unit") or "units").strip()
        qty = int(raw_item.get("quantityAvailable", 0))
        threshold = int(raw_item.get("minimumThreshold", 0))
        if not sku or not item_name or qty < 0 or threshold < 0:
            raise ApiError("Invalid supply item definition.", 400, "validation_error")
        db.session.add(
            SupplyItem(
                hub_id=hub.id,
                sku=sku,
                name=item_name,
                unit=unit,
                quantity_available=qty,
                minimum_threshold=threshold,
            )
        )

    db.session.flush()
    hub.recompute_readiness()
    db.session.commit()
    return hub.to_dict()


def update_hub_inventory(hub_id: str, payload: dict) -> dict:
    if not isinstance(payload, dict):
        raise ApiError("Request body must be JSON.", 400, "invalid_payload")

    hub = db.session.get(SupplyHub, hub_id)
    if not hub:
        raise ApiError("Supply hub not found.", 404, "not_found")

    sku = (payload.get("sku") or "").strip().upper()
    if not sku:
        raise ApiError("sku is required.", 400, "validation_error")

    item = SupplyItem.query.filter_by(hub_id=hub.id, sku=sku).first()
    if item:
        if "quantityAvailable" in payload:
            qty = int(payload["quantityAvailable"])
            if qty < 0:
                raise ApiError("quantityAvailable cannot be negative.", 400, "validation_error")
            item.quantity_available = qty
        if "minimumThreshold" in payload:
            threshold = int(payload["minimumThreshold"])
            if threshold < 0:
                raise ApiError("minimumThreshold cannot be negative.", 400, "validation_error")
            item.minimum_threshold = threshold
        if "name" in payload and payload["name"]:
            item.name = str(payload["name"]).strip()
        if "unit" in payload and payload["unit"]:
            item.unit = str(payload["unit"]).strip()
    else:
        name = (payload.get("name") or "").strip()
        unit = (payload.get("unit") or "units").strip()
        qty = int(payload.get("quantityAvailable", 0))
        threshold = int(payload.get("minimumThreshold", 0))
        if not name or qty < 0 or threshold < 0:
            raise ApiError("Valid name and non-negative quantities are required.", 400, "validation_error")
        item = SupplyItem(
            hub_id=hub.id,
            sku=sku,
            name=name,
            unit=unit,
            quantity_available=qty,
            minimum_threshold=threshold,
        )
        db.session.add(item)

    db.session.flush()
    hub.recompute_readiness()
    db.session.commit()
    return hub.to_dict()


def allocate_supply(admin_user: User, payload: dict) -> dict:
    if not isinstance(payload, dict):
        raise ApiError("Request body must be JSON.", 400, "invalid_payload")

    hub_id = (payload.get("hubId") or "").strip()
    sku = (payload.get("sku") or "").strip().upper()
    target_district = (payload.get("targetDistrict") or "").strip()
    incident_id = (payload.get("incidentId") or "").strip() or None

    try:
        quantity = int(payload["quantity"])
    except (KeyError, TypeError, ValueError):
        raise ApiError("Valid integer quantity is required.", 400, "validation_error")

    if not hub_id or not sku or not target_district or quantity <= 0:
        raise ApiError(
            "hubId, sku, targetDistrict, and positive quantity are required.",
            400,
            "validation_error",
        )

    hub = db.session.get(SupplyHub, hub_id)
    if not hub:
        raise ApiError("Supply hub not found.", 404, "not_found")

    item = SupplyItem.query.filter_by(hub_id=hub.id, sku=sku).first()
    if not item:
        raise ApiError(f"SKU '{sku}' not found in supply hub.", 404, "not_found")

    if item.quantity_available < quantity:
        raise ApiError(
            f"Insufficient stock for {sku}: {item.quantity_available} available, {quantity} requested.",
            400,
            "insufficient_stock",
        )

    if incident_id and not db.session.get(Incident, incident_id):
        raise ApiError("Referenced incident not found.", 404, "not_found")

    item.quantity_available -= quantity
    db.session.flush()
    hub.recompute_readiness()

    allocation = ResourceAllocation(
        hub_id=hub.id,
        sku=sku,
        quantity=quantity,
        target_district=target_district,
        incident_id=incident_id,
        allocated_by_id=admin_user.id,
    )
    db.session.add(allocation)
    db.session.add(
        Notification(
            target_role="admin",
            title=f"Supply Allocation Dispatched to {target_district}",
            message=f"{quantity} {item.unit} ({sku}) dispatched from {hub.name}.",
            category="resource",
            linked_incident_id=incident_id,
            target_page="coordination",
        )
    )

    db.session.commit()
    return hub.to_dict()


def list_resource_requests(user: User, status: str | None = None) -> list[dict]:
    query = ResourceRequest.query
    if user.role == "citizen":
        query = query.filter(ResourceRequest.requester_id == user.id)
    elif user.role == "volunteer":
        query = query.filter(
            (ResourceRequest.requester_id == user.id)
            | (ResourceRequest.target_district == user.district)
        )

    if status:
        query = query.filter(ResourceRequest.status == status.strip().lower())

    return [r.to_dict() for r in query.order_by(ResourceRequest.created_at.desc()).all()]


def create_resource_request(user: User, payload: dict) -> dict:
    if not isinstance(payload, dict):
        raise ApiError("Request body must be JSON.", 400, "invalid_payload")

    sku = (payload.get("sku") or "").strip().upper()
    item_name = (payload.get("itemName") or "").strip()
    target_district = (payload.get("targetDistrict") or user.district).strip()
    urgency = (payload.get("urgency") or "high").strip().lower()
    incident_id = (payload.get("incidentId") or "").strip() or None
    hub_id = (payload.get("hubId") or "").strip() or None
    notes = (payload.get("notes") or "").strip() or None

    try:
        quantity_requested = int(payload["quantityRequested"])
    except (KeyError, TypeError, ValueError):
        raise ApiError("Valid integer quantityRequested is required.", 400, "validation_error")

    if not sku or not item_name or not target_district or quantity_requested <= 0:
        raise ApiError(
            "sku, itemName, targetDistrict, and positive quantityRequested are required.",
            400,
            "validation_error",
        )
    if urgency not in ALLOWED_REQUEST_URGENCIES:
        raise ApiError("Invalid urgency level.", 400, "validation_error")
    if incident_id and not db.session.get(Incident, incident_id):
        raise ApiError("Referenced incident not found.", 404, "not_found")
    if hub_id and not db.session.get(SupplyHub, hub_id):
        raise ApiError("Referenced supply hub not found.", 404, "not_found")

    req = ResourceRequest(
        requester_id=user.id,
        incident_id=incident_id,
        hub_id=hub_id,
        sku=sku,
        item_name=item_name,
        quantity_requested=quantity_requested,
        target_district=target_district,
        urgency=urgency,
        status="pending",
        notes=notes,
    )
    db.session.add(req)
    db.session.add(
        Notification(
            target_role="admin",
            title=f"Resource Request: {quantity_requested}x {item_name}",
            message=f"{user.full_name} requested {quantity_requested} ({sku}) for {target_district}.",
            category="resource",
            linked_incident_id=incident_id,
            target_page="coordination",
        )
    )
    db.session.commit()
    return req.to_dict()


def review_resource_request(admin_user: User, request_id: str, payload: dict) -> dict:
    if not isinstance(payload, dict):
        raise ApiError("Request body must be JSON.", 400, "invalid_payload")

    req = db.session.get(ResourceRequest, request_id)
    if not req:
        raise ApiError("Resource request not found.", 404, "not_found")

    new_status = (payload.get("status") or "").strip().lower()
    if new_status not in ALLOWED_REQUEST_REVIEW_STATUSES:
        raise ApiError(
            f"status must be one of: {', '.join(sorted(ALLOWED_REQUEST_REVIEW_STATUSES))}.",
            400,
            "validation_error",
        )

    hub_id = (payload.get("hubId") or req.hub_id or "").strip() or None
    if new_status == "fulfilled":
        if not hub_id:
            raise ApiError("hubId is required to fulfill a resource request.", 400, "validation_error")
        hub = db.session.get(SupplyHub, hub_id)
        if not hub:
            raise ApiError("Supply hub not found.", 404, "not_found")
        item = SupplyItem.query.filter_by(hub_id=hub.id, sku=req.sku).first()
        if not item:
            raise ApiError(f"SKU '{req.sku}' not found in supply hub.", 404, "not_found")
        if item.quantity_available < req.quantity_requested:
            raise ApiError("Insufficient stock in hub to fulfill request.", 400, "insufficient_stock")
        item.quantity_available -= req.quantity_requested
        db.session.flush()
        hub.recompute_readiness()
        db.session.add(
            ResourceAllocation(
                hub_id=hub.id,
                sku=req.sku,
                quantity=req.quantity_requested,
                target_district=req.target_district,
                incident_id=req.incident_id,
                allocated_by_id=admin_user.id,
            )
        )
        req.hub_id = hub.id

    req.status = new_status
    req.reviewed_by_id = admin_user.id
    if payload.get("notes"):
        req.notes = str(payload["notes"]).strip()

    db.session.add(
        Notification(
            user_id=req.requester_id,
            title=f"Resource Request {new_status.capitalize()}",
            message=f"Request for {req.quantity_requested}x {req.item_name} ({req.target_district}) is {new_status}.",
            category="resource",
            linked_incident_id=req.incident_id,
            target_page="coordination",
        )
    )

    db.session.commit()
    return req.to_dict()


def list_relief_gaps(district: str | None = None) -> list[dict]:
    query = ReliefGapZone.query
    if district:
        query = query.filter(ReliefGapZone.district == district.strip())
    rows = query.order_by(ReliefGapZone.supply_coverage_percent.asc()).all()
    return [row.to_dict() for row in rows]


def create_relief_gap(payload: dict) -> dict:
    if not isinstance(payload, dict):
        raise ApiError("Request body must be JSON.", 400, "invalid_payload")

    district = (payload.get("district") or "").strip()
    taluk_or_ward = (payload.get("talukOrWard") or "").strip()
    primary_shortage = (payload.get("primaryShortage") or "").strip()
    recommended_action = (payload.get("recommendedAction") or "").strip()
    gap_severity = (payload.get("gapSeverity") or "monitored").strip().lower()

    if not district or not taluk_or_ward or not primary_shortage or not recommended_action:
        raise ApiError(
            "district, talukOrWard, primaryShortage, and recommendedAction are required.",
            400,
            "validation_error",
        )
    if gap_severity not in ALLOWED_GAP_SEVERITIES:
        raise ApiError("Invalid gapSeverity.", 400, "validation_error")

    try:
        latitude = float(payload["latitude"])
        longitude = float(payload["longitude"])
    except (KeyError, TypeError, ValueError):
        raise ApiError("Valid numeric latitude and longitude are required.", 400, "validation_error")

    gap = ReliefGapZone(
        district=district,
        taluk_or_ward=taluk_or_ward,
        population_at_risk=int(payload.get("populationAtRisk", 0)),
        active_incidents=int(payload.get("activeIncidents", 0)),
        nearest_hub_distance_km=float(payload.get("nearestHubDistanceKm", 0.0)),
        response_latency_minutes=int(payload.get("responseLatencyMinutes", 0)),
        supply_coverage_percent=int(payload.get("supplyCoveragePercent", 100)),
        gap_severity=gap_severity,
        primary_shortage=primary_shortage,
        recommended_action=recommended_action,
        latitude=latitude,
        longitude=longitude,
    )
    db.session.add(gap)
    db.session.commit()
    return gap.to_dict()
