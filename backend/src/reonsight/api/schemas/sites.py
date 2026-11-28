from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, Field

from reonsight.api.schemas.runs import Run
from reonsight.vocab import Readiness


class SiteIn(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    address: str | None = Field(default=None, max_length=500)


class Site(BaseModel):
    id: UUID
    name: str
    address: str | None
    revision: int = Field(description="Bumped on every state change; send as expected_revision")
    input_revision: int = Field(description="Bumped when evidence or corrections change analysis input")
    created_at: datetime


class StatusCounts(BaseModel):
    filled: int
    missing: int
    conflict: int
    needs_human: int
    pending: int


class SiteDetail(Site):
    checklist_id: UUID | None
    readiness: Readiness | None = Field(description="null for homeowners")
    counts: StatusCounts | None = Field(description="null for homeowners")
    latest_run: Run | None


class VisitIn(BaseModel):
    label: str = Field(min_length=1, max_length=200)
    visited_at: datetime | None = None


class Visit(BaseModel):
    id: UUID
    site_id: UUID
    label: str
    visited_at: datetime | None
    created_at: datetime
