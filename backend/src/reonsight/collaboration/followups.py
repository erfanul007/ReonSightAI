"""Homeowner follow-ups (FR-26, D30): template draft, professional approval, SMS with a fresh invite."""

from collections.abc import Callable
from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from reonsight.auth import service as auth
from reonsight.db import models
from reonsight.integrations.vonage import SmsError, SmsSender, VonageSms
from reonsight.settings import get_settings

INVITE_HOURS = 72


class FollowupError(Exception):
    def __init__(self, code: str, message: str, status_code: int):
        super().__init__(message)
        self.code, self.status_code = code, status_code


def _default_sms() -> SmsSender | None:
    s = get_settings()
    if not (s.vonage_api_key and s.vonage_api_secret):
        return None
    return VonageSms(
        s.vonage_api_key.get_secret_value(), s.vonage_api_secret.get_secret_value(), s.vonage_from
    )


sms_factory: Callable[[], SmsSender | None] = _default_sms


def template(installer: str, questions: list[str]) -> str:
    """Code-built text (never the model): nothing from evidence can steer an outward message."""
    lines = "\n".join(f"{i}. {q}" for i, q in enumerate(questions, 1))
    intro = f"Hello, this is {installer} from your home visit. To finish the planning we still need:"
    return f"{intro}\n{lines}\nAnswer here:"


async def draft(
    session: AsyncSession, *, site_id: UUID, user_id: UUID, clarification_ids: list[UUID]
) -> models.Followup:
    query = select(models.Clarification).where(
        models.Clarification.site_id == site_id,
        models.Clarification.target_role == "homeowner",
        models.Clarification.state == "open",
    )
    open_questions = {q.id: q for q in await session.scalars(query.order_by(models.Clarification.created_at))}
    if unknown := set(clarification_ids) - set(open_questions):
        raise FollowupError("not_open", f"Not open homeowner requests: {sorted(map(str, unknown))}", 422)
    chosen = [open_questions[i] for i in clarification_ids] or list(open_questions.values())
    if not chosen:
        raise FollowupError("nothing_to_ask", "There is no open homeowner request to follow up.", 422)
    user = await session.get(models.User, user_id)
    row = models.Followup(
        site_id=site_id,
        clarification_ids=[str(q.id) for q in chosen],
        draft_text=template(user.display_name if user else "your installer", [q.question for q in chosen]),
        created_by=user_id,
    )
    session.add(row)
    await session.flush()
    return row


async def send(
    session: AsyncSession, *, site_id: UUID, followup_id: UUID, user_id: UUID, text: str, phone: str
) -> tuple[models.Followup, str]:
    """Approve and send once. Returns the row and the invite URL (shown to copy when the SMS failed)."""
    row = await session.scalar(
        select(models.Followup)
        .where(models.Followup.id == followup_id, models.Followup.site_id == site_id)
        .with_for_update()
    )
    if row is None:
        raise FollowupError("not_found", "Not found.", 404)
    if row.state != "draft":
        raise FollowupError("already_sent", "This follow-up was already sent.", 409)
    invite, token = await auth.create_invite(session, site_id=site_id, created_by=user_id, hours=INVITE_HOURS)
    url = f"{get_settings().app_base_url.rstrip('/')}/invite/{token}"
    row.sent_text = f"{text.strip()}\n{url}"
    row.invite_id, row.phone_suffix, row.sent_at = invite.id, f"***{phone[-3:]}", datetime.now(UTC)
    sender = sms_factory()
    try:
        if sender is None:
            raise SmsError("vonage_unconfigured")
        row.provider_message_id = await sender.send(phone, row.sent_text)
        row.state = "sent"
    except SmsError as exc:
        row.state, row.error = "failed", str(exc)[:300]
    await session.flush()
    return row, url
