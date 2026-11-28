from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field

from reonsight.vocab import Actor, Role

ClarificationKind = Literal[
    "request_photo",
    "single_choice",
    "multiple_choice",
    "free_text",
    "confirm_observation",
    "professional_review",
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
    target_role: Role
    item_ids: list[str]
    state: Literal["open", "answered", "dismissed"]
    response: ClarificationResponse | None
    created_at: datetime


class ClarificationResponseIn(BaseModel):
    choice_ids: list[str] = Field(default_factory=list)
    text: str | None = Field(default=None, max_length=4000)
    unknown: bool = False
    evidence_ids: list[UUID] = Field(default_factory=list)
