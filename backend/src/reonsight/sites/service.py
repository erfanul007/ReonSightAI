from uuid import UUID

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from reonsight.db.models import Membership, Site, Visit


async def create_site(session: AsyncSession, *, name: str, address: str | None, owner_id: UUID) -> Site:
    site = Site(name=name, address=address)
    session.add(site)
    await session.flush()
    session.add(Membership(user_id=owner_id, site_id=site.id))
    await session.flush()
    return site


async def add_member(session: AsyncSession, site_id: UUID, user_id: UUID) -> None:
    session.add(Membership(user_id=user_id, site_id=site_id))
    await session.flush()


async def list_sites_for(session: AsyncSession, user_id: UUID) -> list[Site]:
    rows = await session.scalars(
        select(Site).join(Membership).where(Membership.user_id == user_id).order_by(Site.created_at)
    )
    return list(rows)


async def is_member(session: AsyncSession, site_id: UUID, user_id: UUID) -> bool:
    found = await session.scalar(
        select(Membership).where(Membership.site_id == site_id, Membership.user_id == user_id)
    )
    return found is not None


async def bump_revision(session: AsyncSession, site_id: UUID, *, input_changed: bool = False) -> Site:
    """Every state change bumps `revision`; analysis input changes also bump `input_revision`."""
    values = {"revision": Site.revision + 1}
    if input_changed:
        values["input_revision"] = Site.input_revision + 1
    await session.execute(update(Site).where(Site.id == site_id).values(**values))
    site = await session.get(Site, site_id, populate_existing=True)
    assert site is not None
    return site


async def create_visit(session: AsyncSession, site_id: UUID, *, label: str, visited_at=None) -> Visit:
    visit = Visit(site_id=site_id, label=label, visited_at=visited_at)
    session.add(visit)
    await session.flush()
    return visit


async def list_visits(session: AsyncSession, site_id: UUID) -> list[Visit]:
    rows = await session.scalars(select(Visit).where(Visit.site_id == site_id).order_by(Visit.created_at))
    return list(rows)


async def still_current(session: AsyncSession, site_id: UUID, revision: int) -> bool:
    """Publish guard: lock the site row and compare revisions inside the publishing transaction."""
    site = await session.scalar(select(Site).where(Site.id == site_id).with_for_update())
    return site.input_revision == revision
