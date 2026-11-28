from uuid import UUID

from fastapi import APIRouter
from sqlalchemy import select

from reonsight.api import views
from reonsight.api.schemas.sites import Site, SiteDetail, SiteIn, StatusCounts, Visit, VisitIn
from reonsight.auth.deps import Professional, ProfessionalSite, Session, SiteMember
from reonsight.checklists import service as checklists
from reonsight.db import models
from reonsight.sites import service

router = APIRouter(prefix="/sites", tags=["sites"])


@router.get("")
async def list_sites(principal: Professional, session: Session) -> list[Site]:
    return [views.site(s) for s in await service.list_sites_for(session, principal.user_id)]


@router.post("", status_code=201)
async def create_site(body: SiteIn, principal: Professional, session: Session) -> Site:
    site = await service.create_site(
        session, name=body.name, address=body.address, owner_id=principal.user_id
    )
    await session.commit()
    return views.site(site)


@router.get("/{site_id}")
async def get_site(site_id: UUID, principal: SiteMember, session: Session) -> SiteDetail:
    site = await session.get(models.Site, site_id)
    rows = await checklists.list_for_site(session, site_id)
    latest_run = await session.scalar(
        select(models.AnalysisRun)
        .where(models.AnalysisRun.site_id == site_id)
        .order_by(models.AnalysisRun.created_at.desc())
        .limit(1)
    )
    readiness = counts = None
    if rows and principal.role == "professional":
        state = await checklists.load_state(session, rows[-1])
        readiness = state.readiness
        statuses = [r.status for r in state.rows.values()]
        counts = StatusCounts(
            filled=statuses.count("filled"),
            missing=statuses.count("missing"),
            conflict=statuses.count("conflict"),
            needs_human=statuses.count("needs_human"),
            pending=sum(1 for i in state.rows if state.applicability[i] == "pending"),
        )
    return SiteDetail(
        **views.site(site).model_dump(),
        checklist_id=rows[-1].id if rows else None,
        readiness=readiness,
        counts=counts,
        latest_run=views.run(latest_run) if latest_run and principal.role == "professional" else None,
    )


@router.get("/{site_id}/visits")
async def list_visits(site_id: UUID, _: ProfessionalSite, session: Session) -> list[Visit]:
    return [views.visit(v) for v in await service.list_visits(session, site_id)]


@router.post("/{site_id}/visits", status_code=201)
async def create_visit(site_id: UUID, body: VisitIn, _: ProfessionalSite, session: Session) -> Visit:
    visit = await service.create_visit(session, site_id, label=body.label, visited_at=body.visited_at)
    await session.commit()
    return views.visit(visit)
