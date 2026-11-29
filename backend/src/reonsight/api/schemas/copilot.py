from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, Field

from reonsight.api.schemas.clarifications import ClarificationDraft
from reonsight.checklists.values import AnswerValue
from reonsight.vocab import EvidenceRef


class CopilotIn(BaseModel):
    question: str = Field(min_length=2, max_length=500)


class Transcript(BaseModel):
    text: str


class FocusItem(BaseModel):
    type: Literal["focus_item"] = "focus_item"
    item_id: str


class OpenEvidence(BaseModel):
    type: Literal["open_evidence"] = "open_evidence"
    evidence: EvidenceRef


class HighlightEntity(BaseModel):
    type: Literal["highlight_entity"] = "highlight_entity"
    entity_id: UUID


class ProposeCorrection(BaseModel):
    """Accept → POST …/items/{item_id}:correct with this value."""

    type: Literal["propose_correction"] = "propose_correction"
    item_id: str
    value: AnswerValue


class ProposeClarification(BaseModel):
    """Create → POST …/clarifications with this draft."""

    type: Literal["propose_clarification"] = "propose_clarification"
    draft: ClarificationDraft


class LookupReferences(BaseModel):
    """Look up → POST …/entities/{entity_id}/references."""

    type: Literal["lookup_references"] = "lookup_references"
    entity_id: UUID


CopilotAction = Annotated[
    FocusItem | OpenEvidence | HighlightEntity | ProposeCorrection | ProposeClarification | LookupReferences,
    Field(discriminator="type"),
]


class CopilotReply(BaseModel):
    answer: str
    citations: list[EvidenceRef]
    unknowns: list[str] = Field(description="What the evidence does not show; ask or inspect for these")
    actions: list[CopilotAction]
    suggestions: list[str] = Field(default=[], description="Up to 3 follow-up questions to offer next")
