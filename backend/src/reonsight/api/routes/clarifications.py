from uuid import UUID

from fastapi import APIRouter
from sqlalchemy import String, cast, select

from reonsight.api import views
from reonsight.api.errors import ApiError
from reonsight.api.schemas.clarifications import (
    Clarification,
    ClarificationDraft,
    ClarificationIn,
    ClarificationResponseIn,
)
from reonsight.auth.deps import ProfessionalSite, Session, SiteMember
from reonsight.checklists import review
from reonsight.collaboration import a2ui, service
from reonsight.db import models
from reonsight.knowledge import graph
from reonsight.runs import events as run_events
from reonsight.runs import service as runs

router = APIRouter(prefix="/sites/{site_id}/clarifications", tags=["clarifications"])


async def _views(session, site_id: UUID, rows: list[models.Clarification]) -> list[Clarification]:
    zones = await graph.clarification_zones(session, site_id, rows)
    return [views.clarification(r, zones[r.id]) for r in rows]


@router.get("")
async def list_clarifications(site_id: UUID, principal: SiteMember, session: Session) -> list[Clarification]:
    query = select(models.Clarification).where(models.Clarification.site_id == site_id)
    if principal.role == "homeowner":
        # Only what a professional chose to ask them (D55): a request made by hand or one in an approved
        # follow-up, plus what they already answered. A question a run merely addressed to the homeowner stays
        # with the professional until it is sent.
        by_run = select(models.RunEvent.payload["clarification_id"].astext).where(
            models.RunEvent.site_id == site_id,
            models.RunEvent.kind == "clarification.required",
            models.RunEvent.run_id.is_not(None),
        )
        sent = {
            UUID(i)
            for ids in await session.scalars(
                select(models.Followup.clarification_ids).where(
                    models.Followup.site_id == site_id, models.Followup.state != "draft"
                )
            )
            for i in ids
        }
        query = query.where(
            models.Clarification.target_role == "homeowner",
            (
                (models.Clarification.state == "open")
                & (cast(models.Clarification.id, String).not_in(by_run) | models.Clarification.id.in_(sent))
            )
            | (
                (models.Clarification.state == "answered")
                & (models.Clarification.response["responded_by"].astext == "homeowner")
            ),
        )
    rows = list(await session.scalars(query.order_by(models.Clarification.created_at)))
    return await _views(session, site_id, rows)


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
    return (await _views(session, site_id, [q]))[0]


@router.post("", status_code=201)
async def create_clarification(
    site_id: UUID, body: ClarificationIn, principal: ProfessionalSite, session: Session
) -> Clarification:
    try:
        await review.check_revision(session, site_id, body.expected_revision)
        q = await service.create(
            session,
            site_id=site_id,
            draft=ClarificationDraft.model_validate(
                body.model_dump(exclude={"expected_revision", "finding_id"})
            ),
            finding_id=body.finding_id,
        )
    except review.StaleRevision as exc:
        raise ApiError(
            409, "stale_revision", "The site changed; reload and try again.", {"revision": exc.args[0]}
        ) from None
    except service.ResponseError as exc:
        code = "unsafe_request" if isinstance(exc, service.UnsafeRequest) else "invalid_request"
        raise ApiError(exc.status_code, code, str(exc)) from None
    await session.commit()
    run_events.notify(site_id)
    return (await _views(session, site_id, [q]))[0]


@router.get("/{clarification_id}/a2ui")
async def clarification_a2ui(
    site_id: UUID, clarification_id: UUID, principal: SiteMember, session: Session
) -> list[dict]:
    """A2UI v0.9 server-to-client messages that render this question (D29)."""
    q = await session.get(models.Clarification, clarification_id)
    if q is None or q.site_id != site_id or (principal.role == "homeowner" and q.target_role != "homeowner"):
        raise ApiError(404, "not_found", "Not found.")
    return a2ui.render(q)
