"""Clarification responses (FR-23). A response is reported evidence; it never becomes a fact by itself."""

from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from reonsight.db import models
from reonsight.evidence import service as evidence
from reonsight.vocab import Role


class ResponseError(ValueError):
    def __init__(self, message: str, status_code: int = 422):
        super().__init__(message)
        self.status_code = status_code


async def respond(
    session: AsyncSession,
    *,
    site_id: UUID,
    clarification_id: UUID,
    role: Role,
    user_id: UUID | None,
    choice_ids: list[str],
    text: str | None,
    unknown: bool,
    evidence_ids: list[UUID],
) -> models.Clarification:
    q = await session.scalar(
        select(models.Clarification)
        .where(models.Clarification.id == clarification_id, models.Clarification.site_id == site_id)
        .with_for_update()
    )
    if q is None or (role == "homeowner" and q.target_role != "homeowner"):
        raise ResponseError("Not found.", 404)
    if q.state != "open":
        raise ResponseError("This question was already answered.", 409)
    valid = {o["id"] for o in q.options}
    if unknown_choice := "unknown" in choice_ids:
        unknown = True
    if bad := set(choice_ids) - valid:
        raise ResponseError(f"Unknown choices: {sorted(bad)}")
    if q.kind == "single_choice" and len(choice_ids) > 1:
        raise ResponseError("Choose one option.")
    for evidence_id in evidence_ids:
        row = await session.get(models.Evidence, evidence_id)
        if row is None or row.site_id != site_id or row.clarification_id != q.id:
            raise ResponseError("Attach only files uploaded for this question.")
    if not (choice_ids or (text and text.strip()) or unknown or evidence_ids):
        raise ResponseError("Answer, attach a photo, or choose 'I don't know'.")

    chosen = [o["text"] for o in q.options if o["id"] in choice_ids and o["id"] != "unknown"]
    statement = (
        "unknown"
        if unknown and not chosen and not text
        else "; ".join([*chosen, *([text.strip()] if text else [])])
    )
    if statement:
        # stored as a note so the pipeline reads it as a reported claim, linked to the question
        await evidence.ingest_note(
            session,
            site_id,
            f"Answer to “{q.question}”: {statement}",
            actor=role,
            user_id=user_id,
            clarification_id=q.id,
        )
    q.response = {
        "choice_ids": choice_ids,
        "text": text,
        "unknown": unknown or unknown_choice,
        "evidence_ids": [str(e) for e in evidence_ids],
        "responded_by": role,
        "responded_at": datetime.now(UTC).isoformat(),
    }
    q.state = "answered"
    return q
