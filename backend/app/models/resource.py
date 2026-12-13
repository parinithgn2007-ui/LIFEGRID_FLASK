import uuid

from app.extensions import db
from app.models.user import utcnow


class SupplyHub(db.Model):
    __tablename__ = "supply_hubs"

    id = db.Column(db.String(64), primary_key=True, default=lambda: str(uuid.uuid4()))
    name = db.Column(db.String(160), nullable=False)
    district = db.Column(db.String(100), nullable=False, index=True)
    address = db.Column(db.String(255), nullable=False)
    latitude = db.Column(db.Float, nullable=False)
    longitude = db.Column(db.Float, nullable=False)
    coordinator_name = db.Column(db.String(120), nullable=False)
    contact_phone = db.Column(db.String(32), nullable=False)
    readiness_status = db.Column(
        db.String(32), nullable=False, default="nominal", index=True
    )
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at = db.Column(
        db.DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow
    )

    items = db.relationship(
        "SupplyItem",
        backref="hub",
        lazy="selectin",
        cascade="all, delete-orphan",
        order_by="SupplyItem.sku.asc()",
    )

    def recompute_readiness(self) -> None:
        if not self.items:
            self.readiness_status = "nominal"
            return
        if any(i.quantity_available < i.minimum_threshold * 0.6 for i in self.items):
            self.readiness_status = "critical_deficit"
        elif any(i.quantity_available < i.minimum_threshold for i in self.items):
            self.readiness_status = "low_stock"
        else:
            self.readiness_status = "nominal"

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "name": self.name,
            "district": self.district,
            "address": self.address,
            "latitude": self.latitude,
            "longitude": self.longitude,
            "coordinatorName": self.coordinator_name,
            "contactPhone": self.contact_phone,
            "readinessStatus": self.readiness_status,
            "items": [item.to_dict() for item in self.items],
        }


class SupplyItem(db.Model):
    __tablename__ = "supply_items"
    __table_args__ = (
        db.UniqueConstraint("hub_id", "sku", name="uq_supply_item_hub_sku"),
    )

    id = db.Column(db.String(64), primary_key=True, default=lambda: str(uuid.uuid4()))
    hub_id = db.Column(
        db.String(64),
        db.ForeignKey("supply_hubs.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    sku = db.Column(db.String(64), nullable=False)
    name = db.Column(db.String(160), nullable=False)
    category = db.Column(db.String(40), nullable=False, default="other")
    unit = db.Column(db.String(40), nullable=False)
    quantity_available = db.Column(db.Integer, nullable=False, default=0)
    minimum_threshold = db.Column(db.Integer, nullable=False, default=0)
    expiry_date = db.Column(db.String(32), nullable=True)

    def to_dict(self) -> dict:
        return {
            "sku": self.sku,
            "name": self.name,
            "category": self.category or "other",
            "unit": self.unit,
            "quantityAvailable": self.quantity_available,
            "minimumThreshold": self.minimum_threshold,
            "expiryDate": self.expiry_date,
        }


class ResourceRequest(db.Model):
    __tablename__ = "resource_requests"

    id = db.Column(db.String(64), primary_key=True, default=lambda: str(uuid.uuid4()))
    requester_id = db.Column(db.String(64), db.ForeignKey("users.id"), nullable=False, index=True)
    incident_id = db.Column(db.String(64), db.ForeignKey("incidents.id"), nullable=True, index=True)
    hub_id = db.Column(db.String(64), db.ForeignKey("supply_hubs.id"), nullable=True)
    sku = db.Column(db.String(64), nullable=False)
    item_name = db.Column(db.String(160), nullable=False)
    category = db.Column(db.String(40), nullable=False, default="other")
    quantity_requested = db.Column(db.Integer, nullable=False)
    target_district = db.Column(db.String(100), nullable=False, index=True)
    delivery_address = db.Column(db.String(255), nullable=True)
    urgency = db.Column(db.String(20), nullable=False, default="high")
    status = db.Column(db.String(20), nullable=False, default="pending", index=True)
    notes = db.Column(db.Text, nullable=True)
    reviewed_by_id = db.Column(db.String(64), db.ForeignKey("users.id"), nullable=True)
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at = db.Column(
        db.DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow
    )

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "requesterId": self.requester_id,
            "incidentId": self.incident_id,
            "hubId": self.hub_id,
            "sku": self.sku,
            "itemName": self.item_name,
            "category": self.category or "other",
            "quantityRequested": self.quantity_requested,
            "targetDistrict": self.target_district,
            "deliveryAddress": self.delivery_address,
            "urgency": self.urgency,
            "status": self.status,
            "notes": self.notes,
            "reviewedById": self.reviewed_by_id,
            "createdAt": self.created_at.isoformat() if self.created_at else None,
            "updatedAt": self.updated_at.isoformat() if self.updated_at else None,
        }


class ResourceAllocation(db.Model):
    __tablename__ = "resource_allocations"

    id = db.Column(db.String(64), primary_key=True, default=lambda: str(uuid.uuid4()))
    hub_id = db.Column(db.String(64), db.ForeignKey("supply_hubs.id"), nullable=False, index=True)
    sku = db.Column(db.String(64), nullable=False)
    quantity = db.Column(db.Integer, nullable=False)
    target_district = db.Column(db.String(100), nullable=False, index=True)
    delivery_location = db.Column(db.String(255), nullable=True)
    incident_id = db.Column(db.String(64), db.ForeignKey("incidents.id"), nullable=True)
    allocated_by_id = db.Column(db.String(64), db.ForeignKey("users.id"), nullable=True)
    assigned_volunteer_id = db.Column(
        db.String(64), db.ForeignKey("volunteers.id"), nullable=True, index=True
    )
    status = db.Column(db.String(32), nullable=False, default="allocated", index=True)
    distributed_quantity = db.Column(db.Integer, nullable=True)
    completion_asset_id = db.Column(db.String(64), nullable=True)
    notes = db.Column(db.Text, nullable=True)
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at = db.Column(
        db.DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow
    )
    delivered_at = db.Column(db.DateTime(timezone=True), nullable=True)

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "hubId": self.hub_id,
            "sku": self.sku,
            "quantity": self.quantity,
            "targetDistrict": self.target_district,
            "deliveryLocation": self.delivery_location,
            "incidentId": self.incident_id,
            "allocatedById": self.allocated_by_id,
            "assignedVolunteerId": self.assigned_volunteer_id,
            "status": self.status or "allocated",
            "distributedQuantity": self.distributed_quantity,
            "completionAssetId": self.completion_asset_id,
            "notes": self.notes,
            "createdAt": self.created_at.isoformat() if self.created_at else None,
            "updatedAt": self.updated_at.isoformat() if self.updated_at else None,
            "deliveredAt": self.delivered_at.isoformat() if self.delivered_at else None,
        }


class SupplyStockTransaction(db.Model):
    __tablename__ = "supply_stock_transactions"

    id = db.Column(db.String(64), primary_key=True, default=lambda: str(uuid.uuid4()))
    hub_id = db.Column(db.String(64), db.ForeignKey("supply_hubs.id"), nullable=False, index=True)
    sku = db.Column(db.String(64), nullable=False, index=True)
    transaction_type = db.Column(db.String(32), nullable=False)
    quantity_delta = db.Column(db.Integer, nullable=False)
    balance_after = db.Column(db.Integer, nullable=False)
    notes = db.Column(db.Text, nullable=True)
    actor_id = db.Column(db.String(64), db.ForeignKey("users.id"), nullable=True)
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow)

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "hubId": self.hub_id,
            "sku": self.sku,
            "transactionType": self.transaction_type,
            "quantityDelta": self.quantity_delta,
            "balanceAfter": self.balance_after,
            "notes": self.notes,
            "actorId": self.actor_id,
            "createdAt": self.created_at.isoformat() if self.created_at else None,
        }
