from typing import Literal
from uuid import UUID

from pydantic import BaseModel

PromiseStatus = Literal["kept", "missing", "waiting", "noted"]
ReadingKind = Literal["meter_number", "register_1_8_0", "register_2_8_0"]
ReadingCheck = Literal["matches", "differs", "not_in_checklist", "info"]


class KeptEvidence(BaseModel):
    evidence_id: UUID
    source_id: str


class SpokenPromise(BaseModel):
    """A shot the consultant announced out loud, and whether it came home."""

    id: str
    source_id: str
    evidence_id: UUID
    segment: int
    t_seconds: float
    quote: str
    medium: Literal["photo", "video"]
    subject: str
    rule: str | None
    item_ids: list[str]
    item_title: str | None
    status: PromiseStatus
    kept_evidence: list[KeptEvidence]
    shots: int
    homeowner_safe: bool
    request_question: str | None
    finding_id: UUID | None
    clarification_id: UUID | None
    request_state: Literal["open", "answered", "dismissed"] | None
    homeowner_evidence: list[KeptEvidence]


class SpokenReading(BaseModel):
    """A meter number or register reading read aloud, compared with the checklist."""

    id: str
    source_id: str
    evidence_id: UUID
    kind: ReadingKind
    value: str
    unit: str | None
    meter: str | None
    segment: int
    t_seconds: float
    quote: str
    check: ReadingCheck
    item_ids: list[str]
    checklist_value: str | None


class PromiseCounts(BaseModel):
    promised: int
    kept: int
    missing: int
    waiting: int
    noted: int


class PromiseLedger(BaseModel):
    consultant_speaker: str | None
    analysed: bool
    counts: PromiseCounts
    promises: list[SpokenPromise]
    readings: list[SpokenReading]


class PromiseRequestIn(BaseModel):
    expected_revision: int
