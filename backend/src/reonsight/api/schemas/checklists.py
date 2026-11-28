from datetime import datetime
from typing import Any
from uuid import UUID

from pydantic import BaseModel, Field

from reonsight.checklists.values import AnswerValue
from reonsight.vocab import (
    Actor,
    Applicability,
    ConfidenceLabel,
    EvidenceRef,
    Readiness,
    ReviewState,
    SourceKind,
    Status,
)


class ChecklistIn(BaseModel):
    template: dict[str, Any] | None = Field(
        default=None, description="A checklist.types.ts template; null uses the Reonic example"
    )


class ItemState(BaseModel):
    item_id: str
    item_type: str
    applicability: Applicability
    status: Status | None = Field(description="null for display-only and signature items")
    review_state: ReviewState
    value: AnswerValue | None
    confidence: float | None
    confidence_label: ConfidenceLabel | None
    source_kind: SourceKind | None
    reason: str | None
    next_action: str | None
    evidence: list[EvidenceRef]
    finding_ids: list[UUID]
    updated_by: Actor | None
    updated_at: datetime | None


class ChecklistView(BaseModel):
    id: UUID
    site_id: UUID
    revision: int
    template: dict[str, Any] = Field(description="The original template, unchanged")
    applicability: dict[str, Applicability] = Field(
        description="Blocks and segments by position key: 'b0', 'b0.s2'"
    )
    items: list[ItemState]
    readiness: Readiness


class ReviewIn(BaseModel):
    expected_revision: int
    note: str | None = Field(default=None, max_length=2000)


class CorrectionIn(ReviewIn):
    value: AnswerValue
