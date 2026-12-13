from flask import Blueprint, jsonify, request
from flask_jwt_extended import jwt_required

from app.services.resource_service import (
    allocate_supply,
    create_resource_request,
    create_supply_hub,
    list_resource_allocations,
    list_resource_requests,
    list_stock_transactions,
    list_supply_hubs,
    review_resource_request,
    update_allocation_distribution,
    update_hub_inventory,
)
from app.utils.authz import get_current_user, require_roles

resources_bp = Blueprint("resources", __name__, url_prefix="/resources")


@resources_bp.get("/hubs")
@jwt_required()
def get_hubs():
    hubs = list_supply_hubs(district=request.args.get("district"))
    return jsonify(hubs), 200


@resources_bp.post("/hubs")
@require_roles("admin")
def add_hub():
    payload = request.get_json(silent=True) or {}
    created = create_supply_hub(payload)
    return jsonify(created), 201


@resources_bp.patch("/hubs/<hub_id>/inventory")
@require_roles("admin")
def patch_hub_inventory(hub_id: str):
    admin_user = get_current_user()
    payload = request.get_json(silent=True) or {}
    updated = update_hub_inventory(hub_id, payload, actor=admin_user)
    return jsonify(updated), 200


@resources_bp.post("/allocate")
@require_roles("admin")
def allocate():
    admin_user = get_current_user()
    payload = request.get_json(silent=True) or {}
    updated_hub = allocate_supply(admin_user, payload)
    return jsonify(updated_hub), 200


@resources_bp.get("/allocations")
@jwt_required()
def get_allocations():
    user = get_current_user()
    return jsonify(list_resource_allocations(user)), 200


@resources_bp.patch("/allocations/<allocation_id>")
@require_roles("volunteer", "admin")
def patch_allocation(allocation_id: str):
    user = get_current_user()
    payload = request.get_json(silent=True) or {}
    updated = update_allocation_distribution(user, allocation_id, payload)
    return jsonify(updated), 200


@resources_bp.get("/transactions")
@require_roles("admin")
def get_stock_transactions():
    get_current_user()
    return jsonify(list_stock_transactions(hub_id=request.args.get("hubId"))), 200


@resources_bp.get("/requests")
@jwt_required()
def get_requests():
    user = get_current_user()
    requests = list_resource_requests(user, status=request.args.get("status"))
    return jsonify(requests), 200


@resources_bp.post("/requests")
@jwt_required()
def submit_request():
    user = get_current_user()
    payload = request.get_json(silent=True) or {}
    created = create_resource_request(user, payload)
    return jsonify(created), 201


@resources_bp.patch("/requests/<request_id>/review")
@require_roles("admin")
def review_request(request_id: str):
    admin_user = get_current_user()
    payload = request.get_json(silent=True) or {}
    updated = review_resource_request(admin_user, request_id, payload)
    return jsonify(updated), 200
