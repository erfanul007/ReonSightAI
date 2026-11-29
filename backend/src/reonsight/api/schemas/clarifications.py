from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field

from reonsight.vocab import Actor, Role, Zone

ClarificationKind = Literal[
    "request_photo",
    "single_choice",
    "multiple_choice",
    "free_text",
    "confirm_observation",
    "professional_review",
    "measurement",
]


class ClarificationOption(BaseModel):
    id: str
    text: str


class ClarificationResponse(BaseModel):
    choice_ids: list[str]
    text: str | None
    unknown: bool
    evidence_ids: list[UUID]
    responded_by: Actor
    responded_at: datetime


class Clarification(BaseModel):
    id: UUID
    site_id: UUID
    finding_id: UUID | None
    kind: ClarificationKind
    question: str
    options: list[ClarificationOption]
    unit: str | None = None  # measurement only, e.g. "m" or "A"
    target_role: Role
    item_ids: list[str]
    state: Literal["open", "answered", "dismissed"]
    response: ClarificationResponse | None
    created_at: datetime
    zone: Zone | None = None  # zone its linked entities agree on; None = no link or they disagree


class ClarificationResponseIn(BaseModel):
    choice_ids: list[str] = Field(default_factory=list)
    text: str | None = Field(default=None, max_length=4000)
    unknown: bool = False
    evidence_ids: list[UUID] = Field(default_factory=list)


class ClarificationDraft(BaseModel):
    """A question a professional (or the copilot, D28) proposes; "I don't know" is always added."""

    kind: ClarificationKind
    question: str = Field(min_length=3, max_length=500)
    options: list[str] = Field(default_factory=list, max_length=8)
    unit: str | None = Field(default=None, max_length=12)
    target_role: Role
    item_ids: list[str] = Field(default_factory=list)


class ClarificationIn(ClarificationDraft):
    expected_revision: int
    finding_id: UUID | None = None
