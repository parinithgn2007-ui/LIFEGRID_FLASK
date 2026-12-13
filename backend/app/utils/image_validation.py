from io import BytesIO
import os
from PIL import Image, UnidentifiedImageError
from werkzeug.datastructures import FileStorage
from werkzeug.utils import secure_filename

from app.utils.errors import ApiError

ALLOWED_IMAGE_EXTENSIONS = {"png", "jpg", "jpeg", "webp"}
ALLOWED_IMAGE_MIME_TYPES = {"image/png", "image/jpeg", "image/webp"}
MAX_IMAGE_UPLOAD_BYTES = 5 * 1024 * 1024  # 5 MB


def validate_uploaded_image(file_obj: FileStorage) -> tuple[bytes, str, str, tuple[int, int]]:
    """Validate uploaded image extension, MIME type, size limit, and Pillow integrity."""
    raw_basename = os.path.basename((file_obj.filename or "").strip())
    if not raw_basename or "." not in raw_basename:
        raise ApiError(
            "Uploaded image must have a valid filename and extension.",
            400,
            "validation_error",
        )

    ext = raw_basename.rsplit(".", 1)[-1].lower()
    if ext not in ALLOWED_IMAGE_EXTENSIONS:
        raise ApiError(
            f"Unsupported image file type '.{ext}'. Allowed: png, jpg, jpeg, webp.",
            400,
            "invalid_file_type",
        )

    # Preserve valid extension even when non-ASCII stems (e.g. Kannada) are stripped by secure_filename
    safe_name = secure_filename(raw_basename)
    if not safe_name or "." not in safe_name:
        safe_name = f"upload.{ext}"

    if file_obj.mimetype and file_obj.mimetype.lower() not in ALLOWED_IMAGE_MIME_TYPES:
        raise ApiError("Unsupported image MIME type.", 400, "invalid_file_type")

    raw_bytes = file_obj.read(MAX_IMAGE_UPLOAD_BYTES + 1)
    if not raw_bytes:
        raise ApiError("Uploaded image file is empty.", 400, "validation_error")
    if len(raw_bytes) > MAX_IMAGE_UPLOAD_BYTES:
        raise ApiError("Uploaded image exceeds the 5 MB limit.", 413, "payload_too_large")

    try:
        with Image.open(BytesIO(raw_bytes)) as img:
            img.verify()
        with Image.open(BytesIO(raw_bytes)) as img_reopened:
            fmt = (img_reopened.format or "").upper()
            size = img_reopened.size
    except (UnidentifiedImageError, OSError, ValueError):
        raise ApiError("Uploaded file is not a valid image.", 400, "invalid_image")

    mime_map = {
        "PNG": "image/png",
        "JPEG": "image/jpeg",
        "JPG": "image/jpeg",
        "WEBP": "image/webp",
    }
    if fmt not in mime_map:
        raise ApiError("Unsupported image encoding.", 400, "invalid_file_type")

    return raw_bytes, mime_map[fmt], safe_name, size
