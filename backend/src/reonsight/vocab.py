"""Shared enums and value types (spec decision 5, D24; AGENT_WORKFLOWS §4)."""

from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, Field

Role = Literal["professional", "homeowner"]
Status = Literal["filled", "missing", "conflict", "needs_human"]
Applicability = Literal["shown", "hidden", "pending"]
ReviewState = Literal["unreviewed", "accepted", "corrected", "rejected", "reopened"]
ConfidenceLabel = Literal["high", "medium", "low"]
SourceKind = Literal["visual_observation", "reported", "inferred", "external", "human"]
Severity = Literal["high", "medium", "info"]
FindingKind = Literal["missing", "conflict", "risk", "quality"]
FindingState = Literal["open", "accepted", "dismissed"]
Actor = Literal["ai", "professional", "homeowner"]
Zone = Literal[
    "roof", "attic", "living", "basement", "utility_room", "outside", "grid_connection", "unplaced"
]


class WholeImage(BaseModel):
    type: Literal["whole_image"] = "whole_image"


class TranscriptSpan(BaseModel):
    type: Literal["transcript_segment"] = "transcript_segment"
    segment: int = Field(ge=0)
    quote: str


class VideoTime(BaseModel):
    type: Literal["video_time"] = "video_time"
    t_seconds: float = Field(ge=0)


Locator = Annotated[WholeImage | TranscriptSpan | VideoTime, Field(discriminator="type")]


class EvidenceRef(BaseModel):
    evidence_id: UUID
    source_id: str = Field(description="Neutral ID shown to users and the model, e.g. photo-07, video-01")
    locator: Locator


class Readiness(BaseModel):
    ready: bool
    blocking_finding_ids: list[UUID]
    unresolved_required_item_ids: list[str]


def confidence_label(
    confidence: float | None, high: float = 0.8, medium: float = 0.5
) -> ConfidenceLabel | None:
    """D16 thresholds (config defaults ≥ 0.8 / ≥ 0.5)."""
    if confidence is None:
        return None
    return "high" if confidence >= high else "medium" if confidence >= medium else "low"
