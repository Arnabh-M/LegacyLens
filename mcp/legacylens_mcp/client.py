"""Read-only HTTP client talking to the LegacyLens FastAPI backend."""

from __future__ import annotations

import os
from typing import Any

import httpx

DEFAULT_API_URL = "http://localhost:8000"


class BackendError(Exception):
    """Raised when the LegacyLens backend is unreachable or returns an HTTP error."""

    def __init__(self, message: str, status: int | None = None) -> None:
        super().__init__(message)
        self.status = status


def api_base_url() -> str:
    return os.environ.get("LEGACYLENS_API_URL", DEFAULT_API_URL).rstrip("/")


async def request_json(
    method: str,
    path: str,
    json_body: dict[str, Any] | None = None,
    params: dict[str, Any] | None = None,
    timeout_s: float = 15.0,
) -> Any:
    """Execute a read-only API call against `/api/*` and return decoded JSON."""
    url = f"{api_base_url()}{path}"
    try:
        async with httpx.AsyncClient(timeout=timeout_s) as client:
            resp = await client.request(method, url, json=json_body, params=params)
    except (httpx.ConnectError, httpx.TimeoutException, httpx.NetworkError) as exc:
        raise BackendError(
            f"LegacyLens backend is unreachable at {api_base_url()} ({type(exc).__name__})."
        ) from exc
    except httpx.HTTPError as exc:
        raise BackendError(f"HTTP error calling LegacyLens: {exc}") from exc

    if resp.status_code >= 400:
        detail = ""
        try:
            payload = resp.json()
            if isinstance(payload, dict) and payload.get("detail"):
                detail = f": {payload['detail']}"
        except ValueError:
            pass
        raise BackendError(
            f"LegacyLens API returned HTTP {resp.status_code}{detail}",
            status=resp.status_code,
        )
    return resp.json()
