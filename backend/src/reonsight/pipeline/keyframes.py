"""Code, not a model: one still per cited second of a clip (≤ 12 per clip) as derived photo evidence (D12)."""

import asyncio
import tempfile
from pathlib import Path

from reonsight.db import models
from reonsight.db.session import get_sessionmaker
from reonsight.evidence import service as evidence
from reonsight.evidence.videos import extract_frame
from reonsight.pipeline.stages.investigator import Extraction

MAX_KEYFRAMES = 12


def cited_seconds(extraction: Extraction) -> list[int]:
    """Distinct whole seconds cited by visual observations, most cited first, capped."""
    counts: dict[int, int] = {}
    for obs in extraction.observations:
        if obs.source_kind == "visual_observation" and obs.t_seconds is not None:
            second = round(obs.t_seconds)
            counts[second] = counts.get(second, 0) + 1
    ranked = sorted(counts, key=lambda s: (-counts[s], s))[:MAX_KEYFRAMES]
    return sorted(ranked)


async def extract_keyframes(extraction: Extraction) -> dict[int, str]:
    """Returns second → keyframe source ID."""
    source = extraction.source
    out: dict[int, str] = {}
    async with get_sessionmaker()() as session, session.begin():
        video = await session.get(models.Evidence, source.evidence_id)
        with tempfile.TemporaryDirectory() as tmp:
            for second in cited_seconds(extraction):
                t = min(float(second), max((source.duration_seconds or second) - 0.1, 0))
                jpeg = Path(tmp) / f"{second}.jpg"
                await asyncio.to_thread(extract_frame, source.path, t, jpeg)
                data = await asyncio.to_thread(jpeg.read_bytes)
                row = await evidence.add_keyframe(session, video, second, data)
                out[second] = row.source_id
    return out
