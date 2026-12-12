import base64
import json
import logging
from typing import Any
from flask import current_app
import requests

logger = logging.getLogger(__name__)


class AiProviderError(Exception):
    """Raised when an external AI provider call fails or returns invalid output."""


class GeminiRestProvider:
    """Configurable REST client for Gemini models without exposing API keys."""

    ENDPOINT_TEMPLATE = (
        "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
    )

    def __init__(self, api_key: str, model: str, timeout_seconds: int = 12):
        self.api_key = api_key
        self.model = model
        self.timeout_seconds = timeout_seconds

    def generate_json(self, prompt: str, image_bytes: bytes | None = None, mime_type: str | None = None) -> dict[str, Any]:
        text = self._call_api(prompt=prompt, image_bytes=image_bytes, mime_type=mime_type, expect_json=True)
        try:
            parsed = json.loads(text)
        except json.JSONDecodeError as exc:
            raise AiProviderError("Provider returned non-JSON response.") from exc
        if not isinstance(parsed, dict):
            raise AiProviderError("Provider JSON response must be an object.")
        return parsed

    def generate_text(self, prompt: str) -> str:
        return self._call_api(prompt=prompt, expect_json=False)

    def _call_api(
        self,
        *,
        prompt: str,
        image_bytes: bytes | None = None,
        mime_type: str | None = None,
        expect_json: bool = False,
    ) -> str:
        url = self.ENDPOINT_TEMPLATE.format(model=self.model)
        parts: list[dict[str, Any]] = [{"text": prompt}]
        if image_bytes and mime_type:
            parts.append(
                {
                    "inline_data": {
                        "mime_type": mime_type,
                        "data": base64.b64encode(image_bytes).decode("ascii"),
                    }
                }
            )

        body: dict[str, Any] = {
            "contents": [{"parts": parts}],
            "generationConfig": {"temperature": 0.2},
        }
        if expect_json:
            body["generationConfig"]["responseMimeType"] = "application/json"

        try:
            response = requests.post(
                url,
                headers={
                    "Content-Type": "application/json",
                    "x-goog-api-key": self.api_key,
                },
                json=body,
                timeout=self.timeout_seconds,
            )
        except requests.RequestException as exc:
            raise AiProviderError("External AI provider request failed.") from exc

        if response.status_code >= 400:
            raise AiProviderError(f"External AI provider returned HTTP {response.status_code}.")

        try:
            payload = response.json()
            candidates = payload.get("candidates") or []
            content_parts = candidates[0]["content"]["parts"]
            return str(content_parts[0]["text"]).strip()
        except (ValueError, KeyError, IndexError, TypeError) as exc:
            raise AiProviderError("Unexpected external AI provider response format.") from exc


def get_gemini_provider() -> GeminiRestProvider | None:
    """Return an active GeminiRestProvider only if explicitly configured via env vars."""
    provider_name = (current_app.config.get("AI_PROVIDER") or "heuristic").strip().lower()
    api_key = (current_app.config.get("GEMINI_API_KEY") or "").strip()
    model = (current_app.config.get("GEMINI_MODEL") or "gemini-2.5-flash").strip()

    if provider_name != "gemini" or not api_key:
        return None
    return GeminiRestProvider(api_key=api_key, model=model)


def log_provider_fallback(operation: str, err: Exception) -> None:
    """Log provider fallback cleanly without exposing sensitive credentials."""
    logger.warning("AI provider fallback triggered for %s: %s", operation, type(err).__name__)
