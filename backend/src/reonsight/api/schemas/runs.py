from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel

RunMode = Literal["initial", "incremental", "correction"]
RunStatus = Literal["queued", "running", "completed", "partial", "failed", "stale", "interrupted"]
EventKind = Literal[
    "analysis.started",
    "stage.started",
    "evidence.processed",
    "finding.proposed",
    "finding.reviewed",
    "answer.published",
    "clarification.required",
    "analysis.completed",
    "analysis.failed",
]


class Run(BaseModel):
    id: UUID
    site_id: UUID
    input_revision: int
    mode: RunMode
    status: RunStatus
    model: str | None
    model_calls: int
    error: str | None
    created_at: datetime
    started_at: datetime | None
    finished_at: datetime | None


class RunEvent(BaseModel):
    """One SSE message: `id` = cursor, `event` = kind, `data` = this object as JSON."""

    cursor: int
    site_id: UUID
    run_id: UUID | None
    revision: int
    kind: EventKind
    payload: dict[str, Any]
    created_at: datetime
