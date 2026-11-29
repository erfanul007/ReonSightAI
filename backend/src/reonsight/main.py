from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from starlette.exceptions import HTTPException as StarletteHTTPException

from reonsight.api.errors import ERROR_RESPONSES, install_error_handlers
from reonsight.api.origin import OriginCheckMiddleware
from reonsight.api.routes import (
    auth,
    checklists,
    clarifications,
    copilot,
    demo,
    evidence,
    findings,
    followups,
    graph,
    handovers,
    health,
    house,
    invites,
    promises,
    references,
    runs,
    sites,
)
from reonsight.db.session import get_engine
from reonsight.evidence.limits import MAX_UPLOAD_BYTES
from reonsight.runs.service import mark_interrupted
from reonsight.settings import REPO_ROOT, get_settings

API_PREFIX = "/api/v1"
SPA_DIST = REPO_ROOT / "frontend/dist"
ROUTERS = [
    health,
    house,
    auth,
    demo,
    copilot,
    followups,
    references,
    sites,
    evidence,
    graph,
    checklists,
    findings,
    clarifications,
    runs,
    invites,
    handovers,
    promises,
]


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    get_settings()  # fail fast on invalid configuration
    await mark_interrupted()
    yield
    await get_engine().dispose()


def mount_spa(app: FastAPI, dist: Path) -> None:
    """Serve the built React app from the same origin; unknown paths fall back to index.html for client
    routing. /api stays JSON (404s included), and the evidence directory is never under the static root."""
    if not (dist / "index.html").exists():
        return
    app.mount("/assets", StaticFiles(directory=dist / "assets", check_dir=False), name="assets")

    @app.get("/{path:path}", include_in_schema=False)
    def spa(path: str) -> FileResponse:  # sync: FastAPI runs it in the threadpool (file checks)
        if path.startswith("api/") or path == "api":
            raise StarletteHTTPException(404, "Not found.")
        candidate = (dist / path).resolve()
        if path and candidate.is_file() and candidate.is_relative_to(dist.resolve()):
            return FileResponse(candidate)
        return FileResponse(dist / "index.html")


# Uploads are refused while streaming, before the handler: the largest evidence plus multipart overhead.
MAX_BODY_BYTES = MAX_UPLOAD_BYTES + 1024 * 1024


def create_app(max_body_size: int = MAX_BODY_BYTES) -> FastAPI:
    app = FastAPI(title="ReonSight AI", version="0.1.0", lifespan=lifespan, max_body_size=max_body_size)
    install_error_handlers(app)
    app.add_middleware(OriginCheckMiddleware)
    for module in ROUTERS:
        app.include_router(module.router, prefix=API_PREFIX, responses=ERROR_RESPONSES)
    mount_spa(app, SPA_DIST)
    return app


app = create_app()
