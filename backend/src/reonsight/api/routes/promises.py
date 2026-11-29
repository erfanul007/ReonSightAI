"""Promise ledger (spec 2026-11-29-promise-ledger): what was said on site, checked against the visit."""

from dataclasses import asdict
from uuid import UUID

from fastapi import APIRouter

from reonsight.api import views
from reonsight.api.errors import ApiError
from reonsight.api.schemas.clarifications import Clarification, ClarificationDraft
from reonsight.api.schemas.promises import PromiseLedger, PromiseRequestIn
from reonsight.auth.deps import ProfessionalSite, Session
from reonsight.checklists import review
from reonsight.collaboration import service
from reonsight.promises import ledger as promise_ledger
from reonsight.runs import events as run_events

router = APIRouter(prefix="/sites/{site_id}/promises", tags=["promises"])


@router.get("")
async def get_promises(site_id: UUID, _: ProfessionalSite, session: Session) -> PromiseLedger:
    ledger = await promise_ledger.build(session, site_id)
    return PromiseLedger(
        consultant_speaker=ledger.consultant_speaker,
        analysed=ledger.analysed,
        counts=ledger.counts,
        promises=[asdict(p) for p in ledger.promises],
        readings=[asdict(r) for r in ledger.readings],
    )


@router.post("/{promise_id}:request", status_code=201)
async def request_promised_photo(
    site_id: UUID, promise_id: str, body: PromiseRequestIn, _: ProfessionalSite, session: Session
) -> Clarification:
    """Ask the homeowner for a promised photo with a safe, fixed question (spec decision 5)."""
    try:
        await review.check_revision(session, site_id, body.expected_revision)
    except review.StaleRevision as exc:
        raise ApiError(
            409, "stale_revision", "The site changed; reload and try again.", {"revision": exc.args[0]}
        ) from None
    ledger = await promise_ledger.build(session, site_id)
    promise = next((p for p in ledger.promises if p.id == promise_id), None)
    if promise is None:
        raise ApiError(404, "not_found", "Not found.")
    if promise.status not in ("missing", "waiting"):
        raise ApiError(409, "already_kept", "This photo is already in the visit.")
    if not promise.homeowner_safe or not promise.request_question:
        raise ApiError(
            422,
            "unsafe_request",
            "Only a professional can take this photo safely: never ask a homeowner to open equipment or "
            "climb a roof.",
        )
    if promise.clarification_id is not None:
        raise ApiError(409, "already_requested", "The homeowner has already been asked for this photo.")
    try:
        q = await service.create(
            session,
            site_id=site_id,
            draft=ClarificationDraft(
                kind="request_photo",
                question=promise.request_question,
                target_role="homeowner",
                item_ids=promise.item_ids,
            ),
            finding_id=promise.finding_id,
        )
    except service.ResponseError as exc:
        code = "unsafe_request" if isinstance(exc, service.UnsafeRequest) else "invalid_request"
        raise ApiError(exc.status_code, code, str(exc)) from None
    await session.commit()
    run_events.notify(site_id)
    return views.clarification(q)
