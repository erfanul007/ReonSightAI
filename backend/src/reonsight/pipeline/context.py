"""What a run hands the pipeline: server-created IDs only (the model never supplies a site ID)."""

from dataclasses import dataclass, field
from typing import Literal
from uuid import UUID

from reonsight.integrations.model import ModelClient
from reonsight.pipeline.routing import Routing

Outcome = Literal["completed", "partial", "stale", "failed"]


@dataclass
class RunContext:
    run_id: UUID
    site_id: UUID
    input_revision: int
    mode: Literal["initial", "incremental", "correction"]
    trigger: dict
    model: ModelClient
    routing: Routing


@dataclass
class RunResult:
    outcome: Outcome
    model_calls: int = 0
    error: str | None = None
    prompt_versions: dict[str, str] = field(default_factory=dict)
    failed_segments: list[str] = field(default_factory=list)  # retried by the next run (D32)
