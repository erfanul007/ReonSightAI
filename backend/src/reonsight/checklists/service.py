from uuid import UUID

from pydantic import TypeAdapter
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from reonsight.checklists.conditions import evaluate
from reonsight.checklists.model import FILLABLE, Checklist, load_checklist, load_example
from reonsight.checklists.readiness import readiness
from reonsight.checklists.values import AnswerValue
from reonsight.db import models
from reonsight.vocab import Readiness

ANSWER_VALUE = TypeAdapter(AnswerValue)


async def instantiate(session: AsyncSession, site_id: UUID, template: dict | None) -> models.Checklist:
    """Validate the template, store it unchanged, and create one answer row per fillable item."""
    if template is None:
        checklist, template = load_example()
    else:
        checklist = load_checklist(template)
    row = models.Checklist(site_id=site_id, template=template)
    session.add(row)
    await session.flush()
    session.add_all(
        models.ItemAnswer(site_id=site_id, checklist_id=row.id, item_id=item.id)
        for item in checklist.items()
        if isinstance(item, FILLABLE)
    )
    await session.flush()
    return row


async def get(session: AsyncSession, site_id: UUID, checklist_id: UUID) -> models.Checklist | None:
    return await session.scalar(
        select(models.Checklist).where(
            models.Checklist.site_id == site_id, models.Checklist.id == checklist_id
        )
    )


async def list_for_site(session: AsyncSession, site_id: UUID) -> list[models.Checklist]:
    rows = await session.scalars(
        select(models.Checklist)
        .where(models.Checklist.site_id == site_id)
        .order_by(models.Checklist.created_at)
    )
    return list(rows)


async def latest(session: AsyncSession, site_id: UUID) -> models.Checklist:
    """The site's current checklist (a run requires one, see runs.service.start_run)."""
    rows = await list_for_site(session, site_id)
    return rows[-1]


async def answers(session: AsyncSession, checklist_id: UUID) -> dict[str, models.ItemAnswer]:
    rows = await session.scalars(
        select(models.ItemAnswer).where(models.ItemAnswer.checklist_id == checklist_id)
    )
    return {row.item_id: row for row in rows}


async def open_blocking_findings(session: AsyncSession, site_id: UUID) -> list[UUID]:
    rows = await session.scalars(
        select(models.Finding.id).where(
            models.Finding.site_id == site_id,
            models.Finding.blocks_readiness.is_(True),
            # accepted = confirmed and still unresolved; only a dismissal (resolved) unblocks (D24)
            models.Finding.state != "dismissed",
        )
    )
    return list(rows)


class ChecklistState:
    """Template, answers, applicability and readiness of one checklist, computed together."""

    def __init__(self, row: models.Checklist, rows: dict[str, models.ItemAnswer], blocking: list[UUID]):
        self.row = row
        self.checklist: Checklist = load_checklist(row.template)
        self.rows = rows
        self.values = {
            item_id: ANSWER_VALUE.validate_python(r.value) if r.value is not None else None
            for item_id, r in rows.items()
        }
        self.applicability = evaluate(self.checklist, self.values)
        self.readiness: Readiness = readiness(
            self.checklist, {k: r.status for k, r in rows.items()}, self.applicability, blocking
        )


async def load_state(session: AsyncSession, row: models.Checklist) -> ChecklistState:
    return ChecklistState(
        row, await answers(session, row.id), await open_blocking_findings(session, row.site_id)
    )
