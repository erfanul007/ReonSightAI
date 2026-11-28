"""Reonic transcript format: {meetingName, segments: [{timeSeconds, speaker, text}]}.
The segment's array index is its ID (ARCHITECTURE §4)."""

import json
from pathlib import Path

from pydantic import BaseModel, ConfigDict, Field, ValidationError

from reonsight.evidence.errors import EvidenceRejected


class Segment(BaseModel):
    model_config = ConfigDict(extra="ignore")
    timeSeconds: float = Field(ge=0)
    speaker: str = Field(max_length=100)
    text: str


class Transcript(BaseModel):
    model_config = ConfigDict(extra="ignore")
    meetingName: str = ""
    segments: list[Segment] = Field(min_length=1, max_length=20_000)


def looks_like_json(path: Path) -> bool:
    with path.open("rb") as f:
        return f.read(64).lstrip()[:1] in (b"{", b"[")


def parse(path: Path) -> Transcript:
    try:
        return Transcript.model_validate(json.loads(path.read_text(encoding="utf-8")))
    except UnicodeDecodeError, json.JSONDecodeError, ValidationError:
        raise EvidenceRejected(
            "invalid_transcript", "Not a Reonic transcript (meetingName, segments)."
        ) from None
