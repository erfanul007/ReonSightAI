"""RunState: one run's coordination only, in memory (AGENT_WORKFLOWS §5). No checkpointer (D2)."""

from typing import TypedDict

from reonsight.knowledge.service import Touched
from reonsight.pipeline.contracts import InvestigationPlan
from reonsight.pipeline.retrieval import Source
from reonsight.pipeline.stages.investigator import Extraction
from reonsight.pipeline.stages.resolver import ObsRef
from reonsight.pipeline.validate import Validated


class RunState(TypedDict, total=False):
    sources: list[Source]
    extractions: dict[str, Extraction]  # by source ID
    keyframes: dict[str, dict[int, str]]  # video source ID → second → keyframe source ID
    failed: dict[str, str]  # source ID → reason; unprocessed, never "absent"
    observations: dict[str, ObsRef]  # canonical observation ID → observation
    touched: Touched
    plan: InvestigationPlan | None
    segments: list[str]  # segment keys analysed in this run
    validated: dict[str, Validated]  # by segment key
    publish_items: dict[str, set[str]] | None  # incremental: per segment, the only items that may change
    outcome: str
