"""Model output contracts (AGENT_WORKFLOWS §4). They double as Gemini response schemas, which reject
bounds and long descriptions ("too many states"), so limits are enforced by validators instead."""

from typing import Literal

from pydantic import BaseModel, field_validator

SCHEMA_VERSION = "2"  # extraction schemas; resolution is keyed by its prompt version
MAX_OBSERVATIONS = 80

ObservedKind = Literal["visual_observation", "reported", "inferred"]
Tense = Literal["current", "historical", "planned", "unknown"]


def _clamp(value: float) -> float:
    return min(max(float(value), 0.0), 1.0)


class Observation(BaseModel):
    """One claim from one source. Photo: no locator. Transcript: segment + exact quote. Video: t_seconds."""

    subject: str
    entity_type: str | None = None
    attribute: str | None = None
    value: str | None = None
    source_kind: ObservedKind
    tense: Tense = "current"
    confidence: float
    segment: int | None = None
    quote: str | None = None
    t_seconds: float | None = None
    speaker: str | None = None
    note: str | None = None

    @field_validator("confidence")
    @classmethod
    def _confidence(cls, v: float) -> float:
        return _clamp(v)

    @field_validator("segment")
    @classmethod
    def _segment(cls, v: int | None) -> int | None:
        return v if v is None or v >= 0 else None

    @field_validator("t_seconds")
    @classmethod
    def _seconds(cls, v: float | None) -> float | None:
        return v if v is None or v >= 0 else None


def _cap(items: list, n: int = MAX_OBSERVATIONS) -> list:
    return items[:n]


class ObservationBatch(BaseModel):
    source_id: str
    observations: list[Observation]
    quality_issues: list[str] = []
    limitations: list[str] = []
    usable: bool = True

    @field_validator("observations")
    @classmethod
    def _obs(cls, v: list) -> list:
        return _cap(v)


class NarrationSegment(BaseModel):
    t_seconds: float
    text: str


class VideoExtraction(BaseModel):
    source_id: str
    observations: list[Observation]
    narration: list[NarrationSegment] = []
    quality_issues: list[str] = []
    limitations: list[str] = []

    @field_validator("observations")
    @classmethod
    def _obs(cls, v: list) -> list:
        return _cap(v)

    @field_validator("narration")
    @classmethod
    def _narr(cls, v: list) -> list:
        return _cap(v, 200)


class Identifier(BaseModel):
    name: str
    value: str


class PatchEntity(BaseModel):
    """A thing and the observations about it. Code turns each observation into an assertion, so the model
    never restates a value (smaller, faster output; evidence can't drift from the claim)."""

    ref: str  # existing "e<n>" as given, or new "n<n>"
    type: str
    label: str
    zone: str | None = None
    identifiers: list[Identifier] = []
    observation_ids: list[str] = []


class PatchRelationship(BaseModel):
    predicate: str
    from_ref: str
    to_ref: str
    observation_ids: list[str]


class GraphPatch(BaseModel):
    entities: list[PatchEntity]
    relationships: list[PatchRelationship] = []
    unresolved: list[str] = []


class InvestigationPlan(BaseModel):
    scope: list[str]  # pv, battery, heat_pump, wallbox, ...
    property_type_hypothesis: str | None = None
    priorities: list[str] = []
    expected_evidence: list[str] = []
    ambiguities: list[str] = []


class ProposedAnswer(BaseModel):
    item_id: str
    part_ids: list[str] = []  # Radio: at most one; Checkbox: every option that applies
    text: str | None = None  # Freetext
    status: Literal["filled", "missing", "conflict", "needs_human"]
    confidence: float
    assertion_refs: list[str] = []
    reason: str
    next_action: str | None = None

    @field_validator("confidence")
    @classmethod
    def _confidence(cls, v: float) -> float:
        return _clamp(v)


class ProposedImage(BaseModel):
    item_id: str
    part_id: str
    source_ids: list[str]
    reason: str


class ProposedFinding(BaseModel):
    kind: Literal["missing", "conflict", "risk", "quality"]
    severity: Literal["high", "medium", "info"]
    trigger: str | None = None  # one of the listed triggers, else null
    title: str
    detail: str
    item_ids: list[str] = []
    assertion_refs: list[str] = []
    established: bool = False
    next_action: str | None = None


class ProposedClarification(BaseModel):
    kind: Literal[
        "request_photo",
        "single_choice",
        "multiple_choice",
        "free_text",
        "confirm_observation",
        "professional_review",
        "measurement",
    ]
    question: str
    options: list[str] = []
    unit: str | None = None  # measurement only
    target_role: Literal["professional", "homeowner"]
    item_ids: list[str] = []


class AnalysisProposal(BaseModel):
    answers: list[ProposedAnswer] = []
    image_assignments: list[ProposedImage] = []
    findings: list[ProposedFinding] = []
    clarifications: list[ProposedClarification] = []
    examined_item_ids: list[str] = []


Judgment = Literal[
    "supported",
    "partially_supported",
    "contradicted",
    "insufficient_evidence",
    "incorrect_association",
    "requires_expert",
]


class ReviewJudgment(BaseModel):
    proposal_id: str
    judgment: Judgment
    reason: str
    evidence_refs: list[str] = []  # source IDs the judgment rests on


class ReviewBatch(BaseModel):
    judgments: list[ReviewJudgment]


# Site copilot (D28). Flat action shape keeps the provider schema small; code builds the typed actions.
class ProposedAction(BaseModel):
    type: Literal[
        "focus_item",
        "open_evidence",
        "highlight_entity",
        "propose_correction",
        "propose_clarification",
        "lookup_references",
    ]
    item_id: str | None = None
    source: str | None = None  # a source string exactly as listed in the context
    entity: str | None = None  # e<n>
    part_ids: list[str] = []  # propose_correction: Radio (one) / Checkbox
    text: str | None = None  # propose_correction: Freetext
    clarification: ProposedClarification | None = None


class CopilotProposal(BaseModel):
    answer: str
    citations: list[str] = []  # source strings exactly as listed in the context
    unknowns: list[str] = []
    actions: list[ProposedAction] = []
    suggestions: list[str] = []  # follow-up questions; code trims, dedupes and caps them
