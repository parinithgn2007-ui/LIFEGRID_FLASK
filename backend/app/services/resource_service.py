from app.extensions import db
from app.models import (
    Incident,
    MediaAsset,
    Notification,
    ReliefGapZone,
    ResourceAllocation,
    ResourceRequest,
    SupplyHub,
    SupplyItem,
    SupplyStockTransaction,
    User,
    VolunteerProfile,
)
from app.models.user import utcnow
from app.services.email_service import (
    send_admin_resource_request_alert,
    send_resource_allocation_email,
    send_resource_request_confirmation_email,
    send_resource_request_status_email,
    send_resource_shortage_alert_email,
)
from app.services.recognition_service import award_verified_points
from app.utils.errors import ApiError

ALLOWED_REQUEST_URGENCIES = {"critical", "high", "moderate", "low"}
ALLOWED_REQUEST_REVIEW_STATUSES = {"approved", "fulfilled", "rejected"}
ALLOWED_GAP_SEVERITIES = {"severe", "elevated", "monitored"}
ALLOWED_RESOURCE_CATEGORIES = {
    "food",
    "water",
    "medicine",
    "medical_aid",
    "clothing_shelter",
    "rescue_transport",
    "other",
}
ALLOWED_ALLOCATION_STATUSES = {"allocated", "in_transit", "delivered"}


def _trigger_shortage_alert_if_needed(
    *,
    hub: SupplyHub,
    item: SupplyItem,
    dedup_suffix: str,
) -> None:
    if item.minimum_threshold <= 0 or item.quantity_available >= item.minimum_threshold:
        return
    is_critical = item.quantity_available < item.minimum_threshold * 0.6
    severity_text = "CRITICAL DEFICIT" if is_critical else "LOW STOCK"
    db.session.add(
        Notification(
            target_role="admin",
            title=f"{severity_text}: {item.name} at {hub.name}",
            message=(
                f"{item.quantity_available} {item.unit} remaining (threshold {item.minimum_threshold}) "
                f"in {hub.district}."
            ),
            category="critical_alert" if is_critical else "resource",
            target_page="coordination",
        )
    )
    db.session.commit()
    admins = User.query.filter_by(role="admin", is_active=True).all()
    send_resource_shortage_alert_email(
        hub_id=hub.id,
        hub_name=hub.name,
        district=hub.district,
        sku=item.sku,
        item_name=item.name,
        unit=item.unit,
        quantity_available=item.quantity_available,
        minimum_threshold=item.minimum_threshold,
        admins=admins,
        dedup_suffix=dedup_suffix,
    )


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
        category = (raw_item.get("category") or "other").strip().lower()
        if category not in ALLOWED_RESOURCE_CATEGORIES:
            category = "other"
        expiry_date = (raw_item.get("expiryDate") or "").strip() or None
        qty = int(raw_item.get("quantityAvailable", 0))
        threshold = int(raw_item.get("minimumThreshold", 0))
        if not sku or not item_name or qty < 0 or threshold < 0:
            raise ApiError("Invalid supply item definition.", 400, "validation_error")
        db.session.add(
            SupplyItem(
                hub_id=hub.id,
                sku=sku,
                name=item_name,
                category=category,
                unit=unit,
                quantity_available=qty,
                minimum_threshold=threshold,
                expiry_date=expiry_date,
            )
        )
        if qty > 0:
            db.session.add(
                SupplyStockTransaction(
                    hub_id=hub.id,
                    sku=sku,
                    transaction_type="incoming",
                    quantity_delta=qty,
                    balance_after=qty,
                    notes=f"Initial depot stock seeded for {name}.",
                )
            )

    db.session.flush()
    hub.recompute_readiness()
    db.session.commit()
    return hub.to_dict()


def update_hub_inventory(hub_id: str, payload: dict, actor: User | None = None) -> dict:
    if not isinstance(payload, dict):
        raise ApiError("Request body must be JSON.", 400, "invalid_payload")

    hub = db.session.get(SupplyHub, hub_id)
    if not hub:
        raise ApiError("Supply hub not found.", 404, "not_found")

    sku = (payload.get("sku") or "").strip().upper()
    if not sku:
        raise ApiError("sku is required.", 400, "validation_error")

    raw_category = (payload.get("category") or "").strip().lower()
    if raw_category and raw_category not in ALLOWED_RESOURCE_CATEGORIES:
        raise ApiError("Invalid resource category.", 400, "validation_error")
    expiry_date = (payload.get("expiryDate") or "").strip() or None
    notes = (payload.get("notes") or "").strip() or None

    item = SupplyItem.query.filter_by(hub_id=hub.id, sku=sku).first()
    delta = 0
    tx_type = "adjustment"
    if item:
        prev_qty = item.quantity_available
        if "addQuantity" in payload and payload["addQuantity"] is not None:
            add_qty = int(payload["addQuantity"])
            if add_qty <= 0:
                raise ApiError("addQuantity must be positive.", 400, "validation_error")
            item.quantity_available += add_qty
            delta = add_qty
            tx_type = "incoming"
        elif "quantityAvailable" in payload:
            qty = int(payload["quantityAvailable"])
            if qty < 0:
                raise ApiError("quantityAvailable cannot be negative.", 400, "validation_error")
            item.quantity_available = qty
            delta = qty - prev_qty
            tx_type = "incoming" if delta > 0 else "adjustment"
        if "minimumThreshold" in payload:
            threshold = int(payload["minimumThreshold"])
            if threshold < 0:
                raise ApiError("minimumThreshold cannot be negative.", 400, "validation_error")
            item.minimum_threshold = threshold
        if "name" in payload and payload["name"]:
            item.name = str(payload["name"]).strip()
        if "unit" in payload and payload["unit"]:
            item.unit = str(payload["unit"]).strip()
        if raw_category:
            item.category = raw_category
        if "expiryDate" in payload:
            item.expiry_date = expiry_date
    else:
        name = (payload.get("name") or "").strip()
        unit = (payload.get("unit") or "units").strip()
        raw_start = payload.get("addQuantity", payload.get("quantityAvailable", 0))
        qty = int(raw_start)
        threshold = int(payload.get("minimumThreshold", 0))
        if not name or qty < 0 or threshold < 0:
            raise ApiError("Valid name and non-negative quantities are required.", 400, "validation_error")
        item = SupplyItem(
            hub_id=hub.id,
            sku=sku,
            name=name,
            category=raw_category or "other",
            unit=unit,
            quantity_available=qty,
            minimum_threshold=threshold,
            expiry_date=expiry_date,
        )
        db.session.add(item)
        delta = qty
        tx_type = "incoming"

    if delta != 0:
        tx = SupplyStockTransaction(
            hub_id=hub.id,
            sku=sku,
            transaction_type=tx_type,
            quantity_delta=delta,
            balance_after=item.quantity_available,
            notes=notes or f"Inventory updated ({tx_type})",
            actor_id=actor.id if actor else None,
        )
        db.session.add(tx)
        db.session.flush()
        shortage_suffix = tx.id
    else:
        shortage_suffix = f"upd_{item.quantity_available}"

    db.session.flush()
    hub.recompute_readiness()
    db.session.commit()
    _trigger_shortage_alert_if_needed(hub=hub, item=item, dedup_suffix=shortage_suffix)
    return hub.to_dict()


def allocate_supply(admin_user: User, payload: dict) -> dict:
    if not isinstance(payload, dict):
        raise ApiError("Request body must be JSON.", 400, "invalid_payload")

    hub_id = (payload.get("hubId") or "").strip()
    sku = (payload.get("sku") or "").strip().upper()
    target_district = (payload.get("targetDistrict") or "").strip()
    delivery_location = (payload.get("deliveryLocation") or "").strip() or None
    incident_id = (payload.get("incidentId") or "").strip() or None
    assigned_volunteer_id = (payload.get("assignedVolunteerId") or "").strip() or None
    notes = (payload.get("notes") or "").strip() or None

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

    assigned_vol: VolunteerProfile | None = None
    if assigned_volunteer_id:
        assigned_vol = db.session.get(VolunteerProfile, assigned_volunteer_id)
        if not assigned_vol:
            raise ApiError("Assigned volunteer profile not found.", 404, "not_found")

    item.quantity_available -= quantity
    db.session.flush()
    hub.recompute_readiness()

    allocation = ResourceAllocation(
        hub_id=hub.id,
        sku=sku,
        quantity=quantity,
        target_district=target_district,
        delivery_location=delivery_location,
        incident_id=incident_id,
        allocated_by_id=admin_user.id,
        assigned_volunteer_id=assigned_volunteer_id,
        status="allocated",
        notes=notes,
    )
    db.session.add(allocation)
    db.session.add(
        SupplyStockTransaction(
            hub_id=hub.id,
            sku=sku,
            transaction_type="outgoing_allocation",
            quantity_delta=-quantity,
            balance_after=item.quantity_available,
            notes=notes or f"Allocated {quantity} {item.unit} to {delivery_location or target_district}",
            actor_id=admin_user.id,
        )
    )
    db.session.flush()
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
    if assigned_vol and assigned_vol.user_id:
        db.session.add(
            Notification(
                user_id=assigned_vol.user_id,
                title=f"Supply Delivery Assigned: {quantity} {item.unit} ({sku})",
                message=f"Collect from {hub.name} for {delivery_location or target_district}.",
                category="resource",
                linked_incident_id=incident_id,
                target_page="coordination",
            )
        )
    else:
        db.session.add(
            Notification(
                target_role="volunteer",
                title=f"Supplies Dispatched to {target_district}",
                message=f"{quantity} {item.unit} ({sku}) allocated from {hub.name} for {target_district}.",
                category="resource",
                linked_incident_id=incident_id,
                target_page="coordination",
            )
        )

    db.session.commit()

    admins = User.query.filter_by(role="admin", is_active=True).all()
    linked_inc = db.session.get(Incident, incident_id) if incident_id else None
    vol_user = (
        db.session.get(User, assigned_vol.user_id)
        if assigned_vol and assigned_vol.user_id
        else None
    )
    send_resource_allocation_email(
        allocation_id=allocation.id,
        hub_name=hub.name,
        sku=sku,
        quantity=quantity,
        unit=item.unit,
        target_district=target_district,
        admins=admins,
        incident_reference=linked_inc.reference_code if linked_inc else None,
        delivery_location=delivery_location,
        assigned_volunteer=assigned_vol,
        assigned_volunteer_user=vol_user,
    )
    _trigger_shortage_alert_if_needed(hub=hub, item=item, dedup_suffix=allocation.id)

    if linked_inc and linked_inc.assigned_volunteer_id:
        vol = db.session.get(VolunteerProfile, linked_inc.assigned_volunteer_id)
        if vol and vol.user_id:
            award_verified_points(
                user_id=vol.user_id,
                volunteer_id=vol.id,
                source_type="resource_distribution",
                source_id=allocation.id,
                points_delta=25,
                reason=f"Supported supply allocation ({quantity} {item.unit} {sku}) for {linked_inc.reference_code}",
            )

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
    category = (payload.get("category") or "other").strip().lower()
    if category not in ALLOWED_RESOURCE_CATEGORIES:
        raise ApiError("Invalid resource category.", 400, "validation_error")
    target_district = (payload.get("targetDistrict") or user.district).strip()
    delivery_address = (payload.get("deliveryAddress") or "").strip() or None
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
        category=category,
        quantity_requested=quantity_requested,
        target_district=target_district,
        delivery_address=delivery_address,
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

    linked_inc = db.session.get(Incident, incident_id) if incident_id else None
    inc_ref = linked_inc.reference_code if linked_inc else None
    admins = User.query.filter_by(role="admin", is_active=True).all()
    send_resource_request_confirmation_email(req, user, incident_reference=inc_ref)
    send_admin_resource_request_alert(req, user, admins, incident_reference=inc_ref)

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
    assigned_volunteer_id = (payload.get("assignedVolunteerId") or "").strip() or None
    fulfilled_item: SupplyItem | None = None
    fulfilled_hub: SupplyHub | None = None
    fulfilled_alloc: ResourceAllocation | None = None
    if new_status == "fulfilled":
        if not hub_id:
            raise ApiError("hubId is required to fulfill a resource request.", 400, "validation_error")
        if req.status == "fulfilled":
            raise ApiError("Resource request is already fulfilled.", 409, "conflict")
        hub = db.session.get(SupplyHub, hub_id)
        if not hub:
            raise ApiError("Supply hub not found.", 404, "not_found")
        item = SupplyItem.query.filter_by(hub_id=hub.id, sku=req.sku).first()
        if not item:
            raise ApiError(f"SKU '{req.sku}' not found in supply hub.", 404, "not_found")
        if item.quantity_available < req.quantity_requested:
            raise ApiError("Insufficient stock in hub to fulfill request.", 400, "insufficient_stock")
        if assigned_volunteer_id and not db.session.get(VolunteerProfile, assigned_volunteer_id):
            raise ApiError("Assigned volunteer profile not found.", 404, "not_found")
        item.quantity_available -= req.quantity_requested
        db.session.flush()
        hub.recompute_readiness()
        alloc = ResourceAllocation(
            hub_id=hub.id,
            sku=req.sku,
            quantity=req.quantity_requested,
            target_district=req.target_district,
            delivery_location=req.delivery_address,
            incident_id=req.incident_id,
            allocated_by_id=admin_user.id,
            assigned_volunteer_id=assigned_volunteer_id,
            status="allocated",
            notes=payload.get("notes") or req.notes,
        )
        db.session.add(alloc)
        db.session.add(
            SupplyStockTransaction(
                hub_id=hub.id,
                sku=req.sku,
                transaction_type="outgoing_fulfillment",
                quantity_delta=-req.quantity_requested,
                balance_after=item.quantity_available,
                notes=f"Fulfilled request {req.id} for {req.target_district}",
                actor_id=admin_user.id,
            )
        )
        req.hub_id = hub.id
        fulfilled_item = item
        fulfilled_hub = hub
        fulfilled_alloc = alloc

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

    if fulfilled_hub and fulfilled_item and fulfilled_alloc:
        _trigger_shortage_alert_if_needed(
            hub=fulfilled_hub, item=fulfilled_item, dedup_suffix=fulfilled_alloc.id
        )

    requester = db.session.get(User, req.requester_id) if req.requester_id else None
    linked_inc = db.session.get(Incident, req.incident_id) if req.incident_id else None
    send_resource_request_status_email(
        req,
        requester,
        incident_reference=linked_inc.reference_code if linked_inc else None,
    )

    if new_status == "fulfilled" and requester and requester.role == "volunteer":
        vol = VolunteerProfile.query.filter_by(user_id=requester.id).first()
        award_verified_points(
            user_id=requester.id,
            volunteer_id=vol.id if vol else None,
            source_type="resource_distribution",
            source_id=req.id,
            points_delta=25,
            reason=f"Coordinated fulfilled supply delivery ({req.sku}) in {req.target_district}",
        )

    return req.to_dict()


def list_resource_allocations(user: User) -> list[dict]:
    query = ResourceAllocation.query
    if user.role == "volunteer":
        vol = VolunteerProfile.query.filter_by(user_id=user.id).first()
        if vol:
            query = query.filter(
                (ResourceAllocation.assigned_volunteer_id == vol.id)
                | (ResourceAllocation.target_district == user.district)
            )
        else:
            query = query.filter(ResourceAllocation.target_district == user.district)
    elif user.role == "citizen":
        inc_ids = [i.id for i in Incident.query.filter_by(reporter_id=user.id).all()]
        if not inc_ids:
            return []
        query = query.filter(ResourceAllocation.incident_id.in_(inc_ids))

    rows = query.order_by(ResourceAllocation.created_at.desc()).limit(60).all()
    hubs_map = {h.id: h.name for h in SupplyHub.query.all()}
    vols_map = {v.id: f"{v.full_name} ({v.call_sign})" for v in VolunteerProfile.query.all()}
    result = []
    for row in rows:
        item = row.to_dict()
        item["hubName"] = hubs_map.get(row.hub_id, "Supply Depot")
        if row.assigned_volunteer_id:
            item["assignedVolunteerName"] = vols_map.get(row.assigned_volunteer_id)
        result.append(item)
    return result


def update_allocation_distribution(user: User, allocation_id: str, payload: dict) -> dict:
    if not isinstance(payload, dict):
        raise ApiError("Request body must be JSON.", 400, "invalid_payload")

    alloc = db.session.get(ResourceAllocation, allocation_id)
    if not alloc:
        raise ApiError("Resource allocation not found.", 404, "not_found")

    if user.role == "volunteer":
        vol = VolunteerProfile.query.filter_by(user_id=user.id).first()
        if not vol or (alloc.assigned_volunteer_id and alloc.assigned_volunteer_id != vol.id):
            raise ApiError(
                "You can only update distribution tasks assigned to your volunteer unit.",
                403,
                "forbidden",
            )
        if not alloc.assigned_volunteer_id:
            alloc.assigned_volunteer_id = vol.id
    elif user.role != "admin":
        raise ApiError("Only volunteers and admins can update distribution progress.", 403, "forbidden")

    new_status = (payload.get("status") or "").strip().lower()
    if new_status not in ALLOWED_ALLOCATION_STATUSES:
        raise ApiError(
            f"status must be one of: {', '.join(sorted(ALLOWED_ALLOCATION_STATUSES))}.",
            400,
            "validation_error",
        )

    if "distributedQuantity" in payload and payload["distributedQuantity"] is not None:
        qty = int(payload["distributedQuantity"])
        if qty < 0 or qty > alloc.quantity:
            raise ApiError(
                f"distributedQuantity must be between 0 and allocated quantity ({alloc.quantity}).",
                400,
                "validation_error",
            )
        alloc.distributed_quantity = qty
    elif new_status == "delivered" and alloc.distributed_quantity is None:
        alloc.distributed_quantity = alloc.quantity

    comp_asset_id = (payload.get("completionAssetId") or "").strip() or None
    if comp_asset_id:
        asset = db.session.get(MediaAsset, comp_asset_id)
        if not asset:
            raise ApiError("Completion media asset not found.", 404, "not_found")
        if user.role != "admin" and asset.owner_id != user.id:
            raise ApiError("You cannot attach another user's media asset.", 403, "forbidden")
        alloc.completion_asset_id = comp_asset_id

    if payload.get("notes"):
        alloc.notes = str(payload["notes"]).strip()

    was_delivered = alloc.status == "delivered"
    alloc.status = new_status
    if new_status == "delivered" and not was_delivered:
        alloc.delivered_at = utcnow()

    db.session.add(
        Notification(
            target_role="admin",
            title=f"Distribution {new_status.replace('_', ' ').title()}: {alloc.sku}",
            message=f"{user.full_name} updated delivery of {alloc.quantity}x {alloc.sku} ({alloc.target_district}) to {new_status}.",
            category="resource",
            linked_incident_id=alloc.incident_id,
            target_page="coordination",
        )
    )
    db.session.commit()

    if new_status == "delivered" and not was_delivered and alloc.assigned_volunteer_id:
        vol = db.session.get(VolunteerProfile, alloc.assigned_volunteer_id)
        if vol and vol.user_id:
            award_verified_points(
                user_id=vol.user_id,
                volunteer_id=vol.id,
                source_type="resource_distribution",
                source_id=f"dist:{alloc.id}",
                points_delta=25,
                reason=f"Delivered {alloc.distributed_quantity or alloc.quantity}x {alloc.sku} in {alloc.target_district}",
            )

    hub = db.session.get(SupplyHub, alloc.hub_id)
    out = alloc.to_dict()
    out["hubName"] = hub.name if hub else "Supply Depot"
    return out


def list_stock_transactions(hub_id: str | None = None) -> list[dict]:
    query = SupplyStockTransaction.query
    if hub_id:
        query = query.filter(SupplyStockTransaction.hub_id == hub_id.strip())
    rows = query.order_by(SupplyStockTransaction.created_at.desc()).limit(60).all()
    hubs_map = {h.id: h.name for h in SupplyHub.query.all()}
    return [{**r.to_dict(), "hubName": hubs_map.get(r.hub_id, "Supply Depot")} for r in rows]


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
