from urllib.parse import urlsplit

from starlette.middleware.base import BaseHTTPMiddleware
from starlette.responses import JSONResponse

from reonsight.settings import get_settings

_SAFE = {"GET", "HEAD", "OPTIONS"}


def allowed_origins() -> set[str]:
    """Configured origins plus the app's own (the built SPA is served from APP_BASE_URL)."""
    settings = get_settings()
    parts = urlsplit(settings.app_base_url)
    return set(settings.allowed_origins) | {f"{parts.scheme}://{parts.netloc}"}


class OriginCheckMiddleware(BaseHTTPMiddleware):
    """Rejects mutations from foreign origins (CSRF defence next to SameSite=Lax). Requests without an
    Origin header (curl, server-side) are allowed; browsers always send one on cross-origin POSTs."""

    async def dispatch(self, request, call_next):
        origin = request.headers.get("origin")
        if request.method not in _SAFE and origin and origin not in allowed_origins():
            body = {"error": {"code": "forbidden", "message": "Origin not allowed.", "details": None}}
            return JSONResponse(body, status_code=403)
        return await call_next(request)
