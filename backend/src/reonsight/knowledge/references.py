"""Equipment references (FR-12, D30). The query comes only from identifiers the pipeline read, never from
free text in evidence, and results never enter analysis."""

from collections.abc import Callable
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from reonsight.db import models
from reonsight.integrations.tavily import TavilyClient, WebSearch
from reonsight.settings import get_settings

QUERY_IDENTIFIERS = ("manufacturer", "model", "type_designation")
SNIPPET_MAX = 500


class LookupFailed(Exception):
    def __init__(self, code: str, message: str, status_code: int):
        super().__init__(message)
        self.code, self.status_code = code, status_code


def query_for(entity: models.Entity) -> str | None:
    ids = entity.identifiers or {}
    parts = [str(ids[k]).strip() for k in QUERY_IDENTIFIERS if str(ids.get(k) or "").strip()]
    if not parts:
        return None
    return " ".join([entity.type.replace("_", " "), *parts])[:300]


def _default_search() -> WebSearch | None:
    key = get_settings().tavily_api_key
    return TavilyClient(key.get_secret_value()) if key and key.get_secret_value() else None


search_factory: Callable[[], WebSearch | None] = _default_search


async def _entity(session: AsyncSession, site_id: UUID, entity_id: UUID) -> models.Entity:
    entity = await session.get(models.Entity, entity_id)
    if entity is None or entity.site_id != site_id:
        raise LookupFailed("not_found", "Not found.", 404)
    return entity


async def by_query(session: AsyncSession, site_id: UUID) -> dict[str, list[models.ExternalReference]]:
    out: dict[str, list[models.ExternalReference]] = {}
    for r in await session.scalars(
        select(models.ExternalReference)
        .where(models.ExternalReference.site_id == site_id)
        .order_by(models.ExternalReference.created_at)
    ):
        out.setdefault(r.query, []).append(r)
    return out


async def for_entity(session: AsyncSession, site_id: UUID, entity_id: UUID) -> list[models.ExternalReference]:
    query = query_for(await _entity(session, site_id, entity_id))
    return (await by_query(session, site_id)).get(query, []) if query else []


async def lookup(session: AsyncSession, site_id: UUID, entity_id: UUID) -> list[models.ExternalReference]:
    query = query_for(await _entity(session, site_id, entity_id))
    if query is None:
        raise LookupFailed("no_identifier", "No manufacturer or model was read for this component.", 422)
    search = search_factory()
    if search is None:
        raise LookupFailed("tavily_unconfigured", "Equipment lookup is not configured.", 503)
    for hit in await search.search(query):
        url = str(hit.get("url") or "")
        if not url.startswith(("https://", "http://")):
            continue
        await session.execute(
            insert(models.ExternalReference)
            .values(
                site_id=site_id,
                query=query,
                title=str(hit.get("title") or url)[:300],
                url=url[:2000],
                snippet=" ".join(str(hit.get("content") or "").split())[:SNIPPET_MAX],
            )
            .on_conflict_do_nothing(index_elements=["site_id", "query", "url"])
        )
    return (await by_query(session, site_id)).get(query, [])
