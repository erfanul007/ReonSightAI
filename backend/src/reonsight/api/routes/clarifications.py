from uuid import UUID

from fastapi import APIRouter
from sqlalchemy import select

from reonsight.api import views
from reonsight.api.errors import ApiError
from reonsight.api.schemas.clarifications import Clarification, ClarificationResponseIn
from reonsight.auth.deps import Session, SiteMember
from reonsight.collaboration import service
from reonsight.db import models
from reonsight.runs import events as run_events
from reonsight.runs import service as runs

router = APIRouter(prefix="/sites/{site_id}/clarifications", tags=["clarifications"])


@router.get("")
async def list_clarifications(site_id: UUID, principal: SiteMember, session: Session) -> list[Clarification]:
    query = select(models.Clarification).where(models.Clarification.site_id == site_id)
    if principal.role == "homeowner":  # only what is asked of them, and only while it is open
        query = query.where(
            models.Clarification.target_role == "homeowner", models.Clarification.state == "open"
        )
    return [
        views.clarification(r) for r in await session.scalars(query.order_by(models.Clarification.created_at))
    ]


@router.post("/{clarification_id}/response")
async def respond(
    site_id: UUID,
    clarification_id: UUID,
    body: ClarificationResponseIn,
    principal: SiteMember,
    session: Session,
) -> Clarification:
    try:
        q = await service.respond(
            session,
            site_id=site_id,
            clarification_id=clarification_id,
            role=principal.role,
            user_id=principal.user_id,
            choice_ids=body.choice_ids,
            text=body.text,
            unknown=body.unknown,
            evidence_ids=body.evidence_ids,
        )
    except service.ResponseError as exc:
        raise ApiError(exc.status_code, "invalid_response", str(exc)) from None
    await session.commit()
    run_events.notify(site_id)
    # the answer is new reported evidence: reassess what it touches in the background (D22)
    await runs.start_run(session, site_id)
    return views.clarification(q)
