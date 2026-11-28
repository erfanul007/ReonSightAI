from datetime import UTC, datetime
from uuid import UUID

from fastapi import APIRouter, Response

from reonsight.api.errors import ApiError
from reonsight.api.routes.auth import set_session_cookie
from reonsight.api.schemas.auth import Me
from reonsight.api.schemas.handovers import InviteIn, InviteOut
from reonsight.auth import service
from reonsight.auth.deps import ProfessionalSite, Session
from reonsight.auth.tokens import issue
from reonsight.settings import get_settings

router = APIRouter(tags=["invites"])


@router.post("/sites/{site_id}/invites", status_code=201)
async def create_invite(
    site_id: UUID, body: InviteIn, principal: ProfessionalSite, session: Session
) -> InviteOut:
    invite, token = await service.create_invite(
        session, site_id=site_id, created_by=principal.user_id, hours=body.expires_in_hours
    )
    await session.commit()
    url = f"{get_settings().app_base_url.rstrip('/')}/invite/{token}"
    return InviteOut(id=invite.id, url=url, expires_at=invite.expires_at)


@router.post("/invites/{token}/accept")
async def accept_invite(token: str, response: Response, session: Session) -> Me:
    accepted = await service.accept_invite(session, token)
    if accepted is None:
        raise ApiError(404, "invite_invalid", "This link is invalid, already used or expired.")
    principal, expires_at = accepted
    await session.commit()
    max_age = int((expires_at - datetime.now(UTC)).total_seconds())
    set_session_cookie(response, issue(principal, expires_at), max_age)
    return Me(role="homeowner", site_id=principal.site_id)
