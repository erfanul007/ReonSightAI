from datetime import UTC, datetime
from uuid import UUID

from fastapi import APIRouter
from sqlalchemy import select

from reonsight.api import views
from reonsight.api.errors import ApiError
from reonsight.api.schemas.handovers import Export, Handover, HandoverIn
from reonsight.auth.deps import ProfessionalSite, Session
from reonsight.checklists import service as checklists
from reonsight.checklists.review import StaleRevision
from reonsight.db import models
from reonsight.handovers import service
from reonsight.runs import events as run_events

router = APIRouter(prefix="/sites/{site_id}/handovers", tags=["handovers"])


@router.get("")
async def list_handovers(site_id: UUID, _: ProfessionalSite, session: Session) -> list[Handover]:
    rows = await session.scalars(
        select(models.Handover)
        .where(models.Handover.site_id == site_id)
        .order_by(models.Handover.approved_at)
    )
    return [views.handover(r) for r in rows]


@router.post("", status_code=201)
async def approve_handover(
    site_id: UUID, body: HandoverIn, principal: ProfessionalSite, session: Session
) -> Handover:
    if not await checklists.list_for_site(session, site_id):
        raise ApiError(409, "no_checklist", "Choose a checklist and run the analysis first.")
    try:
        row = await service.approve(
            session,
            site_id=site_id,
            user_id=principal.user_id,
            expected_revision=body.expected_revision,
            note=body.note,
        )
    except StaleRevision as exc:
        raise ApiError(
            409, "stale_revision", "The site changed; reload and try again.", {"revision": exc.args[0]}
        ) from None
    except service.HandoverBlocked as exc:
        raise ApiError(
            409,
            "handover_blocked",
            "Resolve the blocking findings first.",
            {"finding_ids": [str(i) for i in exc.finding_ids]},
        ) from None
    await session.commit()
    run_events.notify(site_id)
    return views.handover(row)


@router.get("/{handover_id}/export")
async def export_handover(site_id: UUID, handover_id: UUID, _: ProfessionalSite, session: Session) -> Export:
    row = await session.get(models.Handover, handover_id)
    if row is None or row.site_id != site_id:
        raise ApiError(404, "not_found", "Not found.")
    return Export(
        handover_id=row.id,
        generated_at=datetime.now(UTC),
        changed_since_approval=await service.changed_since(session, row),
        **row.snapshot,
    )
