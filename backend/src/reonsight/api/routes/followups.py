from uuid import UUID

from fastapi import APIRouter
from sqlalchemy import select

from reonsight.api.errors import ApiError
from reonsight.api.schemas.followups import Followup, FollowupIn, FollowupSendIn
from reonsight.auth.deps import ProfessionalSite, Session
from reonsight.collaboration import followups
from reonsight.db import models

router = APIRouter(prefix="/sites/{site_id}/followups", tags=["followups"])


def view(row: models.Followup, invite_url: str | None = None) -> Followup:
    return Followup(
        id=row.id,
        site_id=row.site_id,
        clarification_ids=row.clarification_ids,
        draft_text=row.draft_text,
        sent_text=row.sent_text,
        state=row.state,
        phone_suffix=row.phone_suffix,
        provider_message_id=row.provider_message_id,
        error=row.error,
        invite_url=invite_url,
        created_at=row.created_at,
        sent_at=row.sent_at,
    )


@router.get("")
async def list_followups(site_id: UUID, principal: ProfessionalSite, session: Session) -> list[Followup]:
    rows = await session.scalars(
        select(models.Followup).where(models.Followup.site_id == site_id).order_by(models.Followup.created_at)
    )
    return [view(r) for r in rows]


@router.post("", status_code=201)
async def draft_followup(
    site_id: UUID, body: FollowupIn, principal: ProfessionalSite, session: Session
) -> Followup:
    try:
        row = await followups.draft(
            session, site_id=site_id, user_id=principal.user_id, clarification_ids=body.clarification_ids
        )
    except followups.FollowupError as exc:
        raise ApiError(exc.status_code, exc.code, str(exc)) from None
    await session.commit()
    return view(row)


@router.post("/{followup_id}:send")
async def send_followup(
    site_id: UUID, followup_id: UUID, body: FollowupSendIn, principal: ProfessionalSite, session: Session
) -> Followup:
    try:
        row, url = await followups.send(
            session,
            site_id=site_id,
            followup_id=followup_id,
            user_id=principal.user_id,
            text=body.text,
            phone=body.phone,
        )
    except followups.FollowupError as exc:
        raise ApiError(exc.status_code, exc.code, str(exc)) from None
    await session.commit()
    return view(row, url)
