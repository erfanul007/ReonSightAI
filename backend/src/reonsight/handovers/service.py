"""Handover (FR-20, PRD §8): an immutable approved snapshot. Blocking findings refuse approval; approval
clears nothing and certifies nothing."""

from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from reonsight.api import views
from reonsight.api.schemas.handovers import Manifest
from reonsight.checklists import service as checklists
from reonsight.checklists.export import export_answers
from reonsight.checklists.review import StaleRevision
from reonsight.db import models
from reonsight.evidence import service as evidence_service
from reonsight.runs import events
from reonsight.sites.service import bump_revision

EXPORTED_STATUSES = ("filled",)  # needs_human, conflict and missing values stay in the manifest only


class HandoverBlocked(Exception):
    def __init__(self, finding_ids: list[UUID]):
        super().__init__("Unresolved blocking findings.")
        self.finding_ids = finding_ids


async def build_export(session: AsyncSession, site_id: UUID) -> tuple[models.Checklist, dict]:
    row = await checklists.latest(session, site_id)
    state = await checklists.load_state(session, row)
    site = await session.get(models.Site, site_id)
    exported = {
        k: v for k, v in state.values.items() if v is not None and state.rows[k].status in EXPORTED_STATUSES
    }
    answers = export_answers(state.checklist, exported, state.applicability)
    findings = await session.scalars(select(models.Finding).where(models.Finding.site_id == site_id))
    manifest = Manifest(
        revision=site.revision,
        readiness=state.readiness,
        items=views.checklist(state, site.revision).items,
        findings=[views.finding(f) for f in findings],
        evidence=[views.evidence(e) for e in await evidence_service.list_for_site(session, site_id)],
    )
    return row, {
        "template": row.template,
        "answers": {k: v.model_dump(mode="json") for k, v in answers.items()},
        "manifest": manifest.model_dump(mode="json"),
    }


async def approve(
    session: AsyncSession, *, site_id: UUID, user_id: UUID, expected_revision: int, note: str | None
) -> models.Handover:
    site = await session.scalar(select(models.Site).where(models.Site.id == site_id).with_for_update())
    if site.revision != expected_revision:
        raise StaleRevision(site.revision)
    row, snapshot = await build_export(session, site_id)
    readiness = snapshot["manifest"]["readiness"]
    if readiness["blocking_finding_ids"]:
        raise HandoverBlocked(readiness["blocking_finding_ids"])
    handover = models.Handover(
        site_id=site_id,
        checklist_id=row.id,
        revision=site.revision,
        readiness=readiness,
        snapshot=snapshot,
        note=note,
        approved_by=user_id,
    )
    session.add(handover)
    await session.flush()
    site = await bump_revision(session, site_id)
    events.add(
        session,
        site_id=site_id,
        run_id=None,
        revision=site.input_revision,
        kind="finding.reviewed",
        payload={"handover_id": str(handover.id), "approved": True},
    )
    return handover


async def changed_since(session: AsyncSession, handover: models.Handover) -> list[str]:
    """Item IDs whose exported value differs now from the approved snapshot."""
    _, current = await build_export(session, handover.site_id)
    before, now = handover.snapshot["answers"], current["answers"]
    return sorted(k for k in before.keys() | now.keys() if before.get(k) != now.get(k))
