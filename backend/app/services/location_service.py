
import json
import logging
import math
from pathlib import Path
import threading
import time

import requests

from app.utils.errors import ApiError

logger = logging.getLogger(__name__)

NOMINATIM_REVERSE_URL = "https://nominatim.openstreetmap.org/reverse"
USER_AGENT = "LIFEGRID-India-Emergency-Platform/1.0"

_ADMIN_DATA_PATH = (
    Path(__file__).resolve().parent.parent
    / "data"
    / "india_administrative.json"
)

_CACHE: dict[tuple[float, float], dict] = {}
_RATE_LOCK = threading.Lock()
_LAST_REQUEST_TS = 0.0


def get_india_administrative_units() -> dict:
    with _ADMIN_DATA_PATH.open("r", encoding="utf-8") as fh:
        return json.load(fh)


def reverse_geocode_coordinates(latitude: float, longitude: float) -> dict:
    """Reverse-geocode coordinates via OSM Nominatim."""

    if not (math.isfinite(latitude) and math.isfinite(longitude)):
        raise ApiError(
            "Coordinates must be finite numbers.",
            400,
            "validation_error",
        )

    if not (-90.0 <= latitude <= 90.0) or not (
        -180.0 <= longitude <= 180.0
    ):
        raise ApiError(
            "Coordinates out of valid geographic bounds.",
            400,
            "validation_error",
        )

    cache_key = (round(latitude, 4), round(longitude, 4))

    cached = _CACHE.get(cache_key)
    if cached:
        return dict(cached)

    global _LAST_REQUEST_TS

    with _RATE_LOCK:
        elapsed = time.monotonic() - _LAST_REQUEST_TS

        if elapsed < 1.05:
            time.sleep(1.05 - elapsed)

        try:
            resp = requests.get(
                NOMINATIM_REVERSE_URL,
                params={
                    "format": "jsonv2",
                    "lat": f"{latitude:.6f}",
                    "lon": f"{longitude:.6f}",
                    "addressdetails": 1,
                    "zoom": 14,
                    "accept-language": "en",
                },
                headers={
                    "User-Agent": USER_AGENT,
                },
                timeout=10,
            )

            _LAST_REQUEST_TS = time.monotonic()

        except requests.RequestException as exc:
            _LAST_REQUEST_TS = time.monotonic()

            logger.warning(
                "Reverse geocoding request failed: %s",
                type(exc).__name__,
            )

            return {
                "latitude": latitude,
                "longitude": longitude,
                "state": None,
                "district": None,
                "cityOrTown": None,
                "locality": None,
                "formattedAddress": None,
                "source": "unavailable",
                "warning": (
                    "Reverse geocoding service unavailable. "
                    "Enter your state, district, and address manually."
                ),
            }

    if resp.status_code != 200:
        logger.warning(
            "Reverse geocoding returned HTTP %s; "
            "server=%s; retry_after=%s; response=%s",
            resp.status_code,
            resp.headers.get("Server"),
            resp.headers.get("Retry-After"),
            resp.text[:300].replace("\n", " "),
        )

        return {
            "latitude": latitude,
            "longitude": longitude,
            "state": None,
            "district": None,
            "cityOrTown": None,
            "locality": None,
            "formattedAddress": None,
            "source": "unavailable",
            "warning": (
                f"Geocoding service returned HTTP {resp.status_code}. "
                "Enter address details manually."
            ),
        }

    try:
        payload = resp.json()

    except ValueError:
        logger.warning(
            "Reverse geocoding returned invalid JSON."
        )

        return {
            "latitude": latitude,
            "longitude": longitude,
            "state": None,
            "district": None,
            "cityOrTown": None,
            "locality": None,
            "formattedAddress": None,
            "source": "unavailable",
            "warning": (
                "Geocoding response could not be parsed. "
                "Enter address details manually."
            ),
        }

    addr = payload.get("address") if isinstance(payload, dict) else None

    if not isinstance(addr, dict):
        return {
            "latitude": latitude,
            "longitude": longitude,
            "state": None,
            "district": None,
            "cityOrTown": None,
            "locality": None,
            "formattedAddress": None,
            "source": "unavailable",
            "warning": (
                "No address metadata returned for this pin. "
                "Enter address details manually."
            ),
        }

    country = (addr.get("country") or "").strip() or None

    state = (
        addr.get("state")
        or addr.get("state_district")
        or ""
    ).strip() or None

    raw_district = (
        addr.get("state_district")
        or addr.get("county")
        or addr.get("district")
        or addr.get("city")
        or ""
    ).strip()

    if raw_district.lower().endswith(" district"):
        raw_district = raw_district[:-9].strip()

    district = raw_district or None

    city = (
        addr.get("city")
        or addr.get("municipality")
        or ""
    ).strip() or None

    town = (addr.get("town") or "").strip() or None

    village = (
        addr.get("village")
        or addr.get("hamlet")
        or ""
    ).strip() or None

    city_or_town = city or town or village or None

    ward = (
        addr.get("quarter")
        or addr.get("city_district")
        or addr.get("ward")
        or ""
    ).strip() or None

    locality = (
        addr.get("suburb")
        or addr.get("neighbourhood")
        or ward
        or ""
    ).strip() or None

    street = (
        addr.get("road")
        or addr.get("pedestrian")
        or addr.get("residential")
        or ""
    ).strip() or None

    landmark = (
        addr.get("amenity")
        or addr.get("building")
        or addr.get("tourism")
        or addr.get("shop")
        or ""
    ).strip() or None

    postcode = (addr.get("postcode") or "").strip() or None

    formatted = (
        str(payload.get("display_name") or "").strip() or None
    )

    result = {
        "latitude": latitude,
        "longitude": longitude,
        "country": country,
        "state": state,
        "district": district,
        "city": city,
        "town": town,
        "village": village,
        "cityOrTown": city_or_town,
        "ward": ward,
        "locality": locality or ward,
        "street": street,
        "landmark": landmark,
        "postcode": postcode,
        "formattedAddress": formatted,
        "source": "nominatim",
    }

    _CACHE[cache_key] = result

    return dict(result)
