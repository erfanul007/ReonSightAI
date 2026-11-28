"""Demo persona switch (D31): the navbar dropdown flips one browser between installer and homeowner."""

from datetime import UTC, datetime

from fastapi import APIRouter, Response

from reonsight.api.errors import ApiError
from reonsight.api.routes.auth import set_session_cookie
from reonsight.api.schemas.auth import Me, PersonaIn
from reonsight.auth import service
from reonsight.auth.deps import Session
from reonsight.auth.tokens import COOKIE, issue
from reonsight.sites.service import is_member

router = APIRouter(prefix="/demo", tags=["demo"])


@router.post("/persona")
async def switch_persona(body: PersonaIn, response: Response, session: Session) -> Me:
    user = await service.demo_user(session)
    if user is None:
        raise ApiError(503, "demo_user_missing", "Run make seed to prepare the demo installer.")
    if body.role == "professional":
        response.delete_cookie(COOKIE, path="/")
        return Me(role="professional", user_id=user.id, email=user.email, display_name=user.display_name)
    if body.site_id is None:
        raise ApiError(422, "site_required", "Pick the site the homeowner belongs to.")
    if not await is_member(session, body.site_id, user.id):
        raise ApiError(404, "not_found", "Not found.")
    _, token = await service.create_invite(session, site_id=body.site_id, created_by=user.id, hours=24)
    principal, expires_at = await service.accept_invite(session, token)
    await session.commit()
    max_age = int((expires_at - datetime.now(UTC)).total_seconds())
    set_session_cookie(response, issue(principal, expires_at), max_age)
    return Me(role="homeowner", site_id=principal.site_id)
