"""Every site route depends on one of these; the backend decides access, never the client."""

from typing import Annotated
from uuid import UUID

from fastapi import Depends, Request
from sqlalchemy.ext.asyncio import AsyncSession

from reonsight.api.errors import ApiError
from reonsight.auth.tokens import COOKIE, Principal, decode
from reonsight.db.session import get_session
from reonsight.sites.service import is_member

Session = Annotated[AsyncSession, Depends(get_session)]


def _not_found() -> ApiError:
    # Other sites look absent rather than forbidden, so IDs reveal nothing.
    return ApiError(404, "not_found", "Not found.")


async def get_principal(request: Request) -> Principal:
    token = request.cookies.get(COOKIE)
    principal = decode(token) if token else None
    if principal is None:
        raise ApiError(401, "unauthorized", "Sign in or open your invitation link.")
    return principal


CurrentPrincipal = Annotated[Principal, Depends(get_principal)]


async def require_professional(principal: CurrentPrincipal) -> Principal:
    if principal.role != "professional":
        raise ApiError(403, "forbidden", "Professionals only.")
    return principal


async def professional_site(site_id: UUID, principal: CurrentPrincipal, session: Session) -> Principal:
    if principal.role == "homeowner":
        if principal.site_id == site_id:
            raise ApiError(403, "forbidden", "Professionals only.")
        raise _not_found()
    if not await is_member(session, site_id, principal.user_id):
        raise _not_found()
    return principal


async def site_member(site_id: UUID, principal: CurrentPrincipal, session: Session) -> Principal:
    """Professionals on their sites, or the homeowner of exactly this site."""
    if principal.role == "homeowner":
        if principal.site_id != site_id:
            raise _not_found()
        return principal
    if not await is_member(session, site_id, principal.user_id):
        raise _not_found()
    return principal


Professional = Annotated[Principal, Depends(require_professional)]
ProfessionalSite = Annotated[Principal, Depends(professional_site)]
SiteMember = Annotated[Principal, Depends(site_member)]
