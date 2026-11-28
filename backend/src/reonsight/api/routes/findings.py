from uuid import UUID

from fastapi import APIRouter
from sqlalchemy import select

from reonsight.api import views
from reonsight.api.errors import ApiError
from reonsight.api.schemas.checklists import ReviewIn
from reonsight.api.schemas.findings import Finding
from reonsight.auth.deps import ProfessionalSite, Session
from reonsight.checklists import review
from reonsight.db import models
from reonsight.runs import events as run_events

router = APIRouter(prefix="/sites/{site_id}/findings", tags=["findings"])


@router.get("")
async def list_findings(site_id: UUID, _: ProfessionalSite, session: Session) -> list[Finding]:
    rows = await session.scalars(
        select(models.Finding)
        .where(models.Finding.site_id == site_id)
        .order_by(models.Finding.blocks_readiness.desc(), models.Finding.created_at)
    )
    return [views.finding(r) for r in rows]


async def _review(session, site_id, finding_id, action, body) -> Finding:
    try:
        finding = await review.review_finding(
            session,
            site_id=site_id,
            finding_id=finding_id,
            action=action,
            expected_revision=body.expected_revision,
            note=body.note,
        )
    except review.StaleRevision as exc:
        raise ApiError(
            409, "stale_revision", "The site changed; reload and try again.", {"revision": exc.args[0]}
        ) from None
    except review.ReviewError as exc:
        raise ApiError(404, "not_found", str(exc)) from None
    await session.commit()
    run_events.notify(site_id)
    return views.finding(finding)


@router.post("/{finding_id}:accept")
async def accept_finding(
    site_id: UUID, finding_id: UUID, body: ReviewIn, _: ProfessionalSite, session: Session
) -> Finding:
    return await _review(session, site_id, finding_id, "accept", body)


@router.post("/{finding_id}:dismiss")
async def dismiss_finding(
    site_id: UUID, finding_id: UUID, body: ReviewIn, _: ProfessionalSite, session: Session
) -> Finding:
    return await _review(session, site_id, finding_id, "dismiss", body)
