from datetime import datetime
from typing import Any
from uuid import UUID

from pydantic import BaseModel, Field

from reonsight.api.schemas.checklists import ItemState
from reonsight.api.schemas.evidence import Evidence
from reonsight.api.schemas.findings import Finding
from reonsight.checklists.values import AnswerValue
from reonsight.vocab import Readiness


class InviteIn(BaseModel):
    expires_in_hours: int = Field(default=72, ge=1, le=168)


class InviteOut(BaseModel):
    id: UUID
    url: str = Field(description="Shown once; only its hash is stored")
    expires_at: datetime


class HandoverIn(BaseModel):
    expected_revision: int
    note: str | None = Field(default=None, max_length=2000)


class Handover(BaseModel):
    id: UUID
    site_id: UUID
    checklist_id: UUID
    revision: int
    readiness: Readiness
    note: str | None
    approved_by: UUID
    approved_at: datetime


class Manifest(BaseModel):
    revision: int
    readiness: Readiness
    items: list[ItemState]
    findings: list[Finding]
    evidence: list[Evidence]


class Export(BaseModel):
    handover_id: UUID
    generated_at: datetime
    template: dict[str, Any]
    answers: dict[str, AnswerValue] = Field(description="item ID → value; image answers keyed by part ID")
    manifest: Manifest
    changed_since_approval: list[str] = Field(description="Item IDs whose value changed after approval")
