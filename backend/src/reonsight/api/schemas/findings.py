from datetime import datetime
from uuid import UUID

from pydantic import BaseModel

from reonsight.vocab import EvidenceRef, FindingKind, FindingState, Severity, SourceKind


class Finding(BaseModel):
    id: UUID
    site_id: UUID
    kind: FindingKind
    severity: Severity
    blocks_readiness: bool
    state: FindingState
    established: bool  # false = suspected (FR-16)
    title: str
    detail: str
    next_action: str | None
    source_kind: SourceKind
    item_ids: list[str]
    entity_ids: list[UUID]
    evidence: list[EvidenceRef]
    created_at: datetime
    updated_at: datetime
