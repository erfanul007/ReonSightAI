"""Seed demo professionals and one demo site (make seed). Idempotent."""

import asyncio

from pwdlib import PasswordHash
from sqlalchemy import select

from reonsight.checklists import service as checklists
from reonsight.db.models import Site, User
from reonsight.db.session import get_engine, get_sessionmaker
from reonsight.settings import get_settings
from reonsight.sites import service as sites

USERS = [("consultant@demo.local", "Clara Consultant"), ("planner@demo.local", "Paul Planner")]
DEMO_SITE = "Demo house — Sonnenweg 12"


async def seed() -> None:
    password = get_settings().seed_password
    if password is None:
        raise SystemExit("Set SEED_PASSWORD in .env first.")
    hasher = PasswordHash.recommended()
    async with get_sessionmaker()() as session, session.begin():
        users = []
        for email, name in USERS:
            user = await session.scalar(select(User).where(User.email == email))
            if user is None:
                hashed = hasher.hash(password.get_secret_value())
                user = User(email=email, display_name=name, password_hash=hashed)
                session.add(user)
                await session.flush()
            users.append(user)
        if await session.scalar(select(Site).where(Site.name == DEMO_SITE)) is None:
            site = await sites.create_site(session, name=DEMO_SITE, address=None, owner_id=users[0].id)
            for user in users[1:]:
                await sites.add_member(session, site.id, user.id)
            await checklists.instantiate(session, site.id, None)
    await get_engine().dispose()
    print(f"seeded {len(USERS)} users and '{DEMO_SITE}'")


if __name__ == "__main__":
    asyncio.run(seed())
