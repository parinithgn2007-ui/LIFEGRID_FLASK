from io import BytesIO
import logging
import cloudinary.exceptions
import cloudinary.uploader
from flask import current_app
from sqlalchemy import or_
from werkzeug.datastructures import FileStorage

from app.extensions import db
from app.models import Incident, MediaAsset, User, VolunteerProfile
from app.utils.errors import ApiError
from app.utils.image_validation import validate_uploaded_image

logger = logging.getLogger(__name__)

ALLOWED_IMAGE_CATEGORIES = {
    "profiles",
    "incidents",
    "volunteers",
    "resources",
    "admin-uploads",
    "other-uploads",
}

ADMIN_ONLY_CATEGORIES = {"admin-uploads", "resources"}
VOLUNTEER_OR_ADMIN_CATEGORIES = {"volunteers"}


PLACEHOLDER_VALUES = {
    "your-cloud-name",
    "your-cloudinary-api-key",
    "your-cloudinary-api-secret",
}


def _get_cloudinary_auth() -> dict[str, str]:
    cloud_name = (current_app.config.get("CLOUDINARY_CLOUD_NAME") or "").strip()
    api_key = (current_app.config.get("CLOUDINARY_API_KEY") or "").strip()
    api_secret = (current_app.config.get("CLOUDINARY_API_SECRET") or "").strip()

    if (
        not cloud_name
        or not api_key
        or not api_secret
        or cloud_name in PLACEHOLDER_VALUES
        or api_key in PLACEHOLDER_VALUES
        or api_secret in PLACEHOLDER_VALUES
    ):
        raise ApiError(
            "Cloudinary storage credentials are not configured on the server.",
            503,
            "storage_not_configured",
        )
    return {
        "cloud_name": cloud_name,
        "api_key": api_key,
        "api_secret": api_secret,
    }


def _validate_category_permission(user: User, category: str) -> str:
    clean_cat = (category or "").strip().lower()
    if clean_cat not in ALLOWED_IMAGE_CATEGORIES:
        raise ApiError(
            f"Invalid image category. Must be one of: {', '.join(sorted(ALLOWED_IMAGE_CATEGORIES))}.",
            400,
            "validation_error",
        )
    if clean_cat in ADMIN_ONLY_CATEGORIES and user.role != "admin":
        raise ApiError(
            f"Only administrators can upload to '{clean_cat}'.",
            403,
            "forbidden",
        )
    if clean_cat in VOLUNTEER_OR_ADMIN_CATEGORIES and user.role not in {"volunteer", "admin"}:
        raise ApiError(
            "Only volunteers or administrators can upload to 'volunteers'.",
            403,
            "forbidden",
        )
    return clean_cat


def _build_folder(category: str) -> str:
    root = (current_app.config.get("CLOUDINARY_ROOT_FOLDER") or "lifegrid_flask").strip("/")
    return f"{root}/{category}" if root else category


def _cloudinary_upload(
    raw_bytes: bytes, folder: str, filename: str, auth: dict[str, str]
) -> dict:
    try:
        result = cloudinary.uploader.upload(
            BytesIO(raw_bytes),
            filename=filename,
            folder=folder,
            resource_type="image",
            unique_filename=True,
            overwrite=False,
            timeout=25,
            cloud_name=auth["cloud_name"],
            api_key=auth["api_key"],
            api_secret=auth["api_secret"],
        )
    except cloudinary.exceptions.AuthorizationRequired as exc:
        logger.warning("Cloudinary authorization failed: %s", type(exc).__name__)
        raise ApiError(
            "Cloudinary authentication failed. Verify CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET.",
            502,
            "storage_auth_failed",
        ) from exc
    except Exception as exc:
        logger.warning("Cloudinary upload failed: %s", type(exc).__name__)
        raise ApiError("Image upload to Cloudinary failed.", 502, "storage_upload_failed") from exc

    public_id = result.get("public_id")
    secure_url = result.get("secure_url")
    if not public_id or not secure_url:
        raise ApiError(
            "Cloudinary returned an incomplete upload response.",
            502,
            "storage_upload_failed",
        )
    return result


def _cloudinary_destroy(public_id: str, resource_type: str, auth: dict[str, str]) -> None:
    try:
        cloudinary.uploader.destroy(
            public_id,
            resource_type=resource_type or "image",
            invalidate=True,
            cloud_name=auth["cloud_name"],
            api_key=auth["api_key"],
            api_secret=auth["api_secret"],
        )
    except Exception as exc:
        logger.warning("Cloudinary destroy failed for %s: %s", public_id, type(exc).__name__)


def _can_view_asset(user: User, asset: MediaAsset) -> bool:
    if user.role == "admin" or asset.owner_id == user.id:
        return True
    if asset.category == "admin-uploads":
        return False
    if not asset.is_sensitive:
        return True
    if asset.entity_type == "incident" and asset.entity_id:
        incident = db.session.get(Incident, asset.entity_id)
        if incident and incident.can_view_sensitive_media(user):
            return True
    return False


def upload_media_asset(
    user: User,
    file_obj: FileStorage | None,
    *,
    category: str,
    entity_type: str | None = None,
    entity_id: str | None = None,
    is_sensitive: bool = False,
) -> dict:
    if file_obj is None:
        raise ApiError("Image file ('image') is required.", 400, "validation_error")

    clean_category = _validate_category_permission(user, category)
    clean_entity_type = (entity_type or "").strip().lower() or None
    clean_entity_id = (entity_id or "").strip() or None

    linked_incident: Incident | None = None
    if clean_entity_type == "incident" and clean_entity_id:
        linked_incident = db.session.get(Incident, clean_entity_id)
        if not linked_incident:
            raise ApiError("Linked incident not found.", 404, "not_found")
        is_assigned_volunteer = False
        if user.role == "volunteer" and linked_incident.assigned_volunteer_id:
            vol_prof = VolunteerProfile.query.filter_by(user_id=user.id).first()
            if vol_prof and vol_prof.id == linked_incident.assigned_volunteer_id:
                is_assigned_volunteer = True
        if (
            user.role != "admin"
            and linked_incident.reporter_id != user.id
            and not is_assigned_volunteer
        ):
            raise ApiError(
                "You can only attach photos to incidents you reported or are assigned to.",
                403,
                "forbidden",
            )

    raw_bytes, mime_type, safe_name, (width, height) = validate_uploaded_image(file_obj)
    auth = _get_cloudinary_auth()
    folder = _build_folder(clean_category)
    cloud_res = _cloudinary_upload(raw_bytes, folder, safe_name, auth)

    asset = MediaAsset(
        owner_id=user.id,
        category=clean_category,
        folder=f"{clean_category}/",
        public_id=str(cloud_res["public_id"]),
        secure_url=str(cloud_res["secure_url"]),
        resource_type=str(cloud_res.get("resource_type") or "image"),
        mime_type=mime_type,
        original_filename=safe_name,
        bytes_size=int(cloud_res.get("bytes") or len(raw_bytes)),
        width=int(cloud_res.get("width") or width),
        height=int(cloud_res.get("height") or height),
        entity_type=clean_entity_type or ("profile" if clean_category in {"profiles", "volunteers"} else None),
        entity_id=clean_entity_id or (user.id if clean_category in {"profiles", "volunteers"} else None),
        is_sensitive=bool(is_sensitive),
    )

    try:
        db.session.add(asset)
        db.session.flush()

        if clean_category in {"profiles", "volunteers"} and (
            clean_entity_type in (None, "profile", "volunteer")
        ):
            user.avatar_url = asset.secure_url
            user.avatar_asset_id = asset.id

        if linked_incident is not None:
            linked_incident.image_url = asset.secure_url
            linked_incident.image_asset_id = asset.id
            linked_incident.is_sensitive_media = asset.is_sensitive

        db.session.commit()
    except Exception:
        db.session.rollback()
        _cloudinary_destroy(asset.public_id, asset.resource_type, auth)
        raise

    return asset.to_dict()


def list_media_assets(
    user: User,
    *,
    category: str | None = None,
    entity_type: str | None = None,
    entity_id: str | None = None,
) -> list[dict]:
    query = MediaAsset.query
    if category:
        query = query.filter(MediaAsset.category == category.strip().lower())
    if entity_type:
        query = query.filter(MediaAsset.entity_type == entity_type.strip().lower())
    if entity_id:
        query = query.filter(MediaAsset.entity_id == entity_id.strip())

    if user.role != "admin":
        query = query.filter(
            or_(
                MediaAsset.owner_id == user.id,
                (MediaAsset.is_sensitive.is_(False) & (MediaAsset.category != "admin-uploads")),
                (MediaAsset.entity_type == "incident"),
            )
        )

    rows = query.order_by(MediaAsset.created_at.desc()).all()
    return [row.to_dict() for row in rows if _can_view_asset(user, row)]


def get_media_asset(user: User, asset_id: str) -> dict:
    asset = db.session.get(MediaAsset, asset_id)
    if not asset:
        raise ApiError("Media asset not found.", 404, "not_found")
    if not _can_view_asset(user, asset):
        raise ApiError("You are not authorized to view this media asset.", 403, "forbidden")
    return asset.to_dict()


def replace_media_asset(
    user: User,
    asset_id: str,
    file_obj: FileStorage | None,
    *,
    is_sensitive: bool | None = None,
) -> dict:
    asset = db.session.get(MediaAsset, asset_id)
    if not asset:
        raise ApiError("Media asset not found.", 404, "not_found")

    if user.role != "admin" and asset.owner_id != user.id:
        raise ApiError("Only the image owner or an admin can replace this image.", 403, "forbidden")

    if file_obj is None:
        raise ApiError("Replacement image file ('image') is required.", 400, "validation_error")

    raw_bytes, mime_type, safe_name, (width, height) = validate_uploaded_image(file_obj)
    auth = _get_cloudinary_auth()
    folder = _build_folder(asset.category)
    cloud_res = _cloudinary_upload(raw_bytes, folder, safe_name, auth)

    old_public_id = asset.public_id
    old_resource_type = asset.resource_type

    asset.public_id = str(cloud_res["public_id"])
    asset.secure_url = str(cloud_res["secure_url"])
    asset.resource_type = str(cloud_res.get("resource_type") or "image")
    asset.mime_type = mime_type
    asset.original_filename = safe_name
    asset.bytes_size = int(cloud_res.get("bytes") or len(raw_bytes))
    asset.width = int(cloud_res.get("width") or width)
    asset.height = int(cloud_res.get("height") or height)
    if is_sensitive is not None:
        asset.is_sensitive = bool(is_sensitive)

    # Sync linked User avatars and Incidents
    for linked_user in User.query.filter_by(avatar_asset_id=asset.id).all():
        linked_user.avatar_url = asset.secure_url

    for linked_inc in Incident.query.filter_by(image_asset_id=asset.id).all():
        linked_inc.image_url = asset.secure_url
        if is_sensitive is not None:
            linked_inc.is_sensitive_media = asset.is_sensitive

    try:
        db.session.commit()
    except Exception:
        db.session.rollback()
        _cloudinary_destroy(asset.public_id, asset.resource_type, auth)
        raise

    if old_public_id != asset.public_id:
        _cloudinary_destroy(old_public_id, old_resource_type, auth)

    return asset.to_dict()


def delete_media_asset(user: User, asset_id: str) -> dict:
    asset = db.session.get(MediaAsset, asset_id)
    if not asset:
        raise ApiError("Media asset not found.", 404, "not_found")

    if user.role != "admin" and asset.owner_id != user.id:
        raise ApiError("Only the image owner or an admin can delete this image.", 403, "forbidden")

    auth = _get_cloudinary_auth()
    _cloudinary_destroy(asset.public_id, asset.resource_type, auth)

    for linked_user in User.query.filter_by(avatar_asset_id=asset.id).all():
        linked_user.avatar_url = None
        linked_user.avatar_asset_id = None

    for linked_inc in Incident.query.filter_by(image_asset_id=asset.id).all():
        linked_inc.image_url = None
        linked_inc.image_asset_id = None
        linked_inc.is_sensitive_media = False

    deleted_id = asset.id
    db.session.delete(asset)
    db.session.commit()
    return {"deleted": True, "id": deleted_id}
