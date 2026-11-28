from uuid import UUID

from fastapi import APIRouter

from reonsight.api.errors import ApiError
from reonsight.api.schemas.references import ExternalReference
from reonsight.auth.deps import ProfessionalSite, Session
from reonsight.integrations.tavily import SearchError
from reonsight.knowledge import references

router = APIRouter(prefix="/sites/{site_id}/entities/{entity_id}/references", tags=["references"])


def view(r) -> ExternalReference:
    return ExternalReference(
        id=r.id, query=r.query, title=r.title, url=r.url, snippet=r.snippet, fetched_at=r.created_at
    )


@router.get("")
async def list_references(
    site_id: UUID, entity_id: UUID, principal: ProfessionalSite, session: Session
) -> list[ExternalReference]:
    try:
        return [view(r) for r in await references.for_entity(session, site_id, entity_id)]
    except references.LookupFailed as exc:
        raise ApiError(exc.status_code, exc.code, str(exc)) from None


@router.post("")
async def lookup_references(
    site_id: UUID, entity_id: UUID, principal: ProfessionalSite, session: Session
) -> list[ExternalReference]:
    try:
        rows = await references.lookup(session, site_id, entity_id)
    except references.LookupFailed as exc:
        raise ApiError(exc.status_code, exc.code, str(exc)) from None
    except SearchError as exc:
        raise ApiError(503, "search_unavailable", str(exc)) from None
    await session.commit()
    return [view(r) for r in rows]
