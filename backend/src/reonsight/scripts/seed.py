"""Seed the demo installer and one demo site (make seed). Idempotent."""

import asyncio

from sqlalchemy import select

from reonsight.auth.service import DEMO_EMAIL, demo_user
from reonsight.checklists import service as checklists
from reonsight.db.models import Site, User
from reonsight.db.session import get_engine, get_sessionmaker
from reonsight.sites import service as sites

DEMO_SITE = "Demo house — Sonnenweg 12"


async def seed() -> None:
    async with get_sessionmaker()() as session, session.begin():
        user = await demo_user(session)
        if user is None:
            user = User(email=DEMO_EMAIL, display_name="Clara Consultant", password_hash="-")  # noqa: S106 - unused legacy column
            session.add(user)
            await session.flush()
        if await session.scalar(select(Site).where(Site.name == DEMO_SITE)) is None:
            site = await sites.create_site(session, name=DEMO_SITE, address=None, owner_id=user.id)
            await checklists.instantiate(session, site.id, None)
    await get_engine().dispose()
    print(f"seeded {DEMO_EMAIL} and '{DEMO_SITE}'")


if __name__ == "__main__":
    asyncio.run(seed())
