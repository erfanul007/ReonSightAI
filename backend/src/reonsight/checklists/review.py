"""Professional review commands (FR-18): accept, reject, correct answers; accept or dismiss findings.
Each carries the expected site revision; a stale one is refused (409)."""

from datetime import UTC, datetime
from typing import Literal
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from reonsight.checklists import service as checklists
from reonsight.checklists.model import FILLABLE, load_checklist
from reonsight.checklists.validation import AnswerError, validate_answer
from reonsight.checklists.values import AnswerValue
from reonsight.db import models
from reonsight.runs import events
from reonsight.sites.service import bump_revision


class StaleRevision(Exception):
    pass


class ReviewError(ValueError):
    pass


async def _check_revision(session: AsyncSession, site_id: UUID, expected: int) -> models.Site:
    site = await session.scalar(select(models.Site).where(models.Site.id == site_id).with_for_update())
    if site.revision != expected:
        raise StaleRevision(site.revision)
    return site


def _snapshot(row: models.ItemAnswer) -> dict:
    return {
        k: getattr(row, k) for k in ("status", "value", "confidence", "source_kind", "reason", "review_state")
    }


async def review_item(
    session: AsyncSession,
    *,
    site_id: UUID,
    checklist_id: UUID,
    item_id: str,
    action: Literal["accept", "reject", "correct"],
    expected_revision: int,
    user_id: UUID,
    note: str | None,
    value: AnswerValue | None = None,
) -> tuple[models.ItemAnswer, bool]:
    """Returns the answer and whether analysis input changed (a correction starts a run)."""
    await _check_revision(session, site_id, expected_revision)
    checklist = await checklists.get(session, site_id, checklist_id)
    answer = (await checklists.answers(session, checklist_id)).get(item_id) if checklist else None
    if answer is None:
        raise ReviewError("Item not found or not fillable.")
    item = load_checklist(checklist.template).item(item_id)
    if not isinstance(item, FILLABLE):
        raise ReviewError("This item is never filled.")
    history = models.AnswerHistory(
        site_id=site_id,
        answer_id=answer.id,
        snapshot=_snapshot(answer),
        actor="professional",
        actor_user_id=user_id,
        note=f"{action}: {note or ''}",
    )
    session.add(history)
    match action:
        case "accept":
            if answer.value is None:
                raise ReviewError("Nothing to accept: the item has no value. Correct it instead.")
            answer.review_state, answer.status = "accepted", "filled"
        case "reject":
            answer.rejected_value = answer.value
            answer.review_state, answer.status, answer.value = "rejected", "missing", None
            answer.reason = note or "Rejected by a professional."
            answer.next_action = "Correct the value or add evidence."
        case "correct":
            evidence = await session.execute(
                select(models.Evidence.id, models.Evidence.kind).where(models.Evidence.site_id == site_id)
            )
            try:
                validate_answer(item, value, dict(evidence.all()))
            except AnswerError as exc:
                raise ReviewError(str(exc)) from None
            answer.value = value.model_dump(mode="json")
            answer.review_state, answer.status, answer.source_kind = "corrected", "filled", "human"
            answer.confidence, answer.reason, answer.next_action = (
                1.0,
                note or "Corrected by a professional.",
                None,
            )
            answer.evidence = []
    answer.updated_by, answer.updated_at = "professional", datetime.now(UTC)
    input_changed = action == "correct"
    site = await bump_revision(session, site_id, input_changed=input_changed)
    events.add(
        session,
        site_id=site_id,
        run_id=None,
        revision=site.input_revision,
        kind="answer.published",
        payload={"item_id": item_id, "status": answer.status, "review_state": answer.review_state},
    )
    return answer, input_changed


async def review_finding(
    session: AsyncSession,
    *,
    site_id: UUID,
    finding_id: UUID,
    action: Literal["accept", "dismiss"],
    expected_revision: int,
    note: str | None,
) -> models.Finding:
    await _check_revision(session, site_id, expected_revision)
    finding = await session.get(models.Finding, finding_id)
    if finding is None or finding.site_id != site_id:
        raise ReviewError("Finding not found.")
    finding.state = "accepted" if action == "accept" else "dismissed"
    if note:
        finding.detail = f"{finding.detail}\n\nProfessional: {note}".strip()
    site = await bump_revision(session, site_id)
    events.add(
        session,
        site_id=site_id,
        run_id=None,
        revision=site.input_revision,
        kind="finding.reviewed",
        payload={"finding_id": str(finding_id), "state": finding.state},
    )
    return finding
