"""Persisted run events (the only SSE vocabulary, ARCHITECTURE §8) and an in-process wake-up bus."""

import asyncio
import contextlib
from collections.abc import AsyncIterator
from typing import Any
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from reonsight.db import models
from reonsight.db.session import get_sessionmaker
from reonsight.vocab import Role

_waiters: dict[UUID, asyncio.Event] = {}


def notify(site_id: UUID) -> None:
    """Call after committing event rows; wakes every stream of that site."""
    if event := _waiters.pop(site_id, None):
        event.set()


async def _wait(site_id: UUID, seconds: float) -> None:
    event = _waiters.setdefault(site_id, asyncio.Event())
    with contextlib.suppress(TimeoutError):
        await asyncio.wait_for(event.wait(), seconds)


def add(
    session: AsyncSession,
    *,
    site_id: UUID,
    run_id: UUID | None,
    revision: int,
    kind: str,
    payload: dict[str, Any] | None = None,
    audience: Role = "professional",
) -> None:
    """Stage an event in the caller's transaction. `homeowner` events are visible to both roles."""
    session.add(
        models.RunEvent(
            site_id=site_id,
            run_id=run_id,
            revision=revision,
            kind=kind,
            payload=payload or {},
            audience=audience,
        )
    )


async def emit(
    site_id: UUID, run_id: UUID | None, revision: int, kind: str, payload=None, audience="professional"
):
    """Commit one event in its own transaction (progress events outside publish) and wake streams."""
    async with get_sessionmaker()() as session, session.begin():
        add(
            session,
            site_id=site_id,
            run_id=run_id,
            revision=revision,
            kind=kind,
            payload=payload,
            audience=audience,
        )
    notify(site_id)


async def after(session: AsyncSession, site_id: UUID, cursor: int, role: Role, limit: int = 200):
    query = select(models.RunEvent).where(models.RunEvent.site_id == site_id, models.RunEvent.cursor > cursor)
    if role == "homeowner":
        query = query.where(models.RunEvent.audience == "homeowner")
    return list(await session.scalars(query.order_by(models.RunEvent.cursor).limit(limit)))


async def stream(
    site_id: UUID, role: Role, cursor: int, *, follow: bool = True, keepalive: float = 15.0
) -> AsyncIterator[models.RunEvent | None]:
    """Yields events after `cursor`; with `follow`, waits for new ones and yields None as a keep-alive."""
    while True:
        async with get_sessionmaker()() as session:
            rows = await after(session, site_id, cursor, role)
        for row in rows:
            cursor = row.cursor
            yield row
        if not follow:
            return
        if not rows:
            await _wait(site_id, keepalive)
            yield None
