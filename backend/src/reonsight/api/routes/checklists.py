from uuid import UUID

from fastapi import APIRouter
from pydantic import ValidationError

from reonsight.api import views
from reonsight.api.errors import ApiError
from reonsight.api.schemas.checklists import ChecklistIn, ChecklistView, CorrectionIn, ItemState, ReviewIn
from reonsight.auth.deps import ProfessionalSite, Session
from reonsight.checklists import review, service
from reonsight.db import models
from reonsight.runs import events as run_events
from reonsight.runs import service as runs
from reonsight.sites.service import bump_revision

router = APIRouter(prefix="/sites/{site_id}/checklists", tags=["checklists"])


async def _view(session, row: models.Checklist) -> ChecklistView:
    site = await session.get(models.Site, row.site_id)
    return views.checklist(await service.load_state(session, row), site.revision)


@router.get("")
async def list_checklists(site_id: UUID, _: ProfessionalSite, session: Session) -> list[ChecklistView]:
    return [await _view(session, row) for row in await service.list_for_site(session, site_id)]


@router.post("", status_code=201)
async def create_checklist(
    site_id: UUID, body: ChecklistIn, _: ProfessionalSite, session: Session
) -> ChecklistView:
    try:
        row = await service.instantiate(session, site_id, body.template)
    except ValidationError as exc:
        details = [{"loc": e["loc"], "msg": e["msg"]} for e in exc.errors(include_url=False)]
        raise ApiError(
            422, "invalid_template", "Template does not match checklist.types.ts.", details
        ) from None
    await bump_revision(session, site_id, input_changed=True)
    await session.commit()
    return await _view(session, row)


@router.get("/{checklist_id}")
async def get_checklist(
    site_id: UUID, checklist_id: UUID, _: ProfessionalSite, session: Session
) -> ChecklistView:
    row = await service.get(session, site_id, checklist_id)
    if row is None:
        raise ApiError(404, "not_found", "Not found.")
    return await _view(session, row)


async def _review(session, site_id, checklist_id, item_id, action, body, principal, value=None) -> ItemState:
    try:
        answer, input_changed = await review.review_item(
            session,
            site_id=site_id,
            checklist_id=checklist_id,
            item_id=item_id,
            action=action,
            expected_revision=body.expected_revision,
            user_id=principal.user_id,
            note=body.note,
            value=value,
        )
    except review.StaleRevision as exc:
        raise ApiError(
            409, "stale_revision", "The site changed; reload and try again.", {"revision": exc.args[0]}
        ) from None
    except review.ReviewError as exc:
        raise ApiError(422, "invalid_review", str(exc)) from None
    await session.commit()
    run_events.notify(site_id)
    if input_changed:  # the correction is recorded; dependants are reassessed in the background (D22)
        await runs.start_run(session, site_id, mode="correction", trigger={"items": [item_id]})
    state = await service.load_state(session, await service.get(session, site_id, checklist_id))
    return views.item_state(state.checklist.item(item_id), answer, state.applicability[item_id])


@router.post("/{checklist_id}/items/{item_id}:accept")
async def accept_item(
    site_id: UUID,
    checklist_id: UUID,
    item_id: str,
    body: ReviewIn,
    principal: ProfessionalSite,
    session: Session,
) -> ItemState:
    return await _review(session, site_id, checklist_id, item_id, "accept", body, principal)


@router.post("/{checklist_id}/items/{item_id}:reject")
async def reject_item(
    site_id: UUID,
    checklist_id: UUID,
    item_id: str,
    body: ReviewIn,
    principal: ProfessionalSite,
    session: Session,
) -> ItemState:
    return await _review(session, site_id, checklist_id, item_id, "reject", body, principal)


@router.post("/{checklist_id}/items/{item_id}:correct")
async def correct_item(
    site_id: UUID,
    checklist_id: UUID,
    item_id: str,
    body: CorrectionIn,
    principal: ProfessionalSite,
    session: Session,
) -> ItemState:
    return await _review(session, site_id, checklist_id, item_id, "correct", body, principal, body.value)
