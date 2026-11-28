from datetime import UTC, datetime, timedelta
from uuid import UUID

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from reonsight.auth.tokens import Principal, hash_token, new_invite_token
from reonsight.db.models import Invitation, User

DEMO_EMAIL = "consultant@demo.local"


async def demo_user(session: AsyncSession) -> User | None:
    return await session.scalar(select(User).where(User.email == DEMO_EMAIL))


async def create_invite(
    session: AsyncSession, *, site_id: UUID, created_by: UUID, hours: int
) -> tuple[Invitation, str]:
    token, token_hash = new_invite_token()
    invite = Invitation(
        site_id=site_id,
        token_hash=token_hash,
        expires_at=datetime.now(UTC) + timedelta(hours=hours),
        created_by=created_by,
    )
    session.add(invite)
    await session.flush()
    return invite, token


async def accept_invite(session: AsyncSession, token: str) -> tuple[Principal, datetime] | None:
    """Single use: the atomic UPDATE only succeeds for an unused, unexpired invite."""
    now = datetime.now(UTC)
    row = (
        await session.execute(
            update(Invitation)
            .where(
                Invitation.token_hash == hash_token(token),
                Invitation.used_at.is_(None),
                Invitation.expires_at > now,
            )
            .values(used_at=now)
            .returning(Invitation.id, Invitation.site_id, Invitation.expires_at)
        )
    ).first()
    if row is None:
        return None
    return Principal(role="homeowner", site_id=row.site_id, invitation_id=row.id), row.expires_at
