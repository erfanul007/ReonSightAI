from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel

from reonsight.vocab import Actor

EvidenceKind = Literal["photo", "video", "transcript", "note", "keyframe"]


class DerivedFrom(BaseModel):
    evidence_id: UUID
    t_seconds: float


class Evidence(BaseModel):
    id: UUID
    site_id: UUID
    visit_id: UUID | None
    source_id: str
    kind: EvidenceKind
    filename: str | None
    content_type: str
    size_bytes: int
    sha256: str
    duration_seconds: float | None
    derived_from: DerivedFrom | None
    clarification_id: UUID | None
    uploaded_by: Actor
    processing: Literal["pending", "processed", "failed"]
    created_at: datetime
