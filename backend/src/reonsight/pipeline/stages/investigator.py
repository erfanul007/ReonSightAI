"""Investigator extraction (AGENT_WORKFLOWS §3): one call per photo, per transcript chunk, per clip.
Code validates every locator; an invalid claim is dropped, never repaired by guessing."""

import asyncio
import json
import re
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field

from pydantic import BaseModel

from reonsight.integrations.model import ImageBytes, ModelClient, Text
from reonsight.pipeline import cache, prompts
from reonsight.pipeline.contracts import Observation, ObservationBatch, VideoExtraction
from reonsight.pipeline.retrieval import Source

# Segments per call. gemini-4-neon needs ~60 s for 50 segments, so chunks of a ~300-segment transcript run in
# parallel (measured 2026-11-28).
TRANSCRIPT_CHUNK = 50


@dataclass
class Extraction:
    """Validated observations of one source (merged across chunks), plus what was dropped and why."""

    source: Source
    observations: list[Observation] = field(default_factory=list)
    narration: list[dict] = field(default_factory=list)
    quality_issues: list[str] = field(default_factory=list)
    limitations: list[str] = field(default_factory=list)
    dropped: list[str] = field(default_factory=list)
    cached: bool = False


def _norm(text: str) -> str:
    return re.sub(r"\W+", " ", text.lower()).strip()


def check_text_locator(obs: Observation, source: Source) -> str | None:
    """Reason to drop, or None. Quotes must appear in the cited segment (TESTING D05)."""
    if obs.segment is None or not obs.quote:
        return "transcript claim without segment and quote"
    if obs.segment >= len(source.segments):
        return f"segment {obs.segment} does not exist"
    if _norm(obs.quote) not in _norm(source.segments[obs.segment].text):
        return f"quote not found in segment {obs.segment}"
    return None


def check_video_locator(obs: Observation, source: Source) -> str | None:
    if obs.t_seconds is None:
        return "video claim without t_seconds"
    if source.duration_seconds is not None and obs.t_seconds > source.duration_seconds:
        return f"t_seconds {obs.t_seconds} beyond clip duration {source.duration_seconds:.1f}"
    return None


def _photo_clean(obs: Observation) -> Observation:
    return obs.model_copy(update={"segment": None, "quote": None, "t_seconds": None})


async def _cached_call(
    *,
    site_id,
    source: Source,
    task: str,
    unit: str,
    model_id: str,
    call: Callable[[], Awaitable[BaseModel]],
    schema: type[BaseModel],
    prompt: str,
) -> tuple[BaseModel, bool]:
    key = cache.cache_key(task, source.sha256, unit, model_id, prompt)
    if (hit := await cache.get(site_id, key)) is not None:
        return schema.model_validate(hit), True
    result = await call()
    await cache.put(site_id, key, result.model_dump(mode="json"))
    return result, False


async def extract_photo(model: ModelClient, site_id, source: Source, model_id: str) -> Extraction:
    version, system = prompts.system("vision")

    async def call():
        image = ImageBytes(source.path.read_bytes(), source.content_type, source.source_id)
        ask = Text(f"Describe {source.source_id}. Use source_id {source.source_id!r}.")
        return await model.generate(
            task="vision", key=source.source_id, system=system, parts=[image, ask], schema=ObservationBatch
        )

    batch, cached = await _cached_call(
        site_id=site_id,
        source=source,
        task="vision",
        unit="whole",
        model_id=model_id,
        call=call,
        schema=ObservationBatch,
        prompt=version,
    )
    return Extraction(
        source=source,
        observations=[_photo_clean(o) for o in batch.observations],
        quality_issues=batch.quality_issues,
        limitations=batch.limitations + ([] if batch.usable else ["photo not usable"]),
        cached=cached,
    )


def _transcript_block(source: Source, start: int, end: int) -> str:
    """Sources are data: delimited JSON lines, never interleaved with instructions."""
    lines = [
        json.dumps(
            {"segment": i, "t": s.timeSeconds, "speaker": s.speaker, "text": s.text}, ensure_ascii=False
        )
        for i, s in enumerate(source.segments[start:end], start)
    ]
    return f"<source id={source.source_id!r} kind={source.kind!r}>\n" + "\n".join(lines) + "\n</source>"


async def extract_text(model: ModelClient, site_id, source: Source, model_id: str) -> Extraction:
    version, system = prompts.system("transcript")

    async def chunk(start: int, end: int) -> tuple[ObservationBatch, bool]:
        async def call():
            ask = Text(f"Extract claims from segments {start}-{end - 1}. Use source_id {source.source_id!r}.")
            return await model.generate(
                task="transcript",
                key=f"{source.source_id}#{start}-{end - 1}",
                system=system,
                parts=[Text(_transcript_block(source, start, end)), ask],
                schema=ObservationBatch,
            )

        return await _cached_call(
            site_id=site_id,
            source=source,
            task="transcript",
            unit=f"{start}-{end}",
            model_id=model_id,
            call=call,
            schema=ObservationBatch,
            prompt=version,
        )

    n = len(source.segments)
    results = await asyncio.gather(
        *(chunk(start, min(start + TRANSCRIPT_CHUNK, n)) for start in range(0, n, TRANSCRIPT_CHUNK))
    )
    out = Extraction(source=source, cached=all(cached for _, cached in results))
    for batch, _ in results:  # chunk order, not completion order
        for obs in batch.observations:
            reason = check_text_locator(obs, source)
            if reason:
                out.dropped.append(reason)
            else:
                out.observations.append(obs.model_copy(update={"t_seconds": None}))
        out.limitations += batch.limitations
    return out


async def extract_video(model: ModelClient, site_id, source: Source, model_id: str) -> Extraction:
    version, system = prompts.system("video")

    async def call():
        video = await model.upload_video(
            key=source.source_id, path=str(source.path), mime_type=source.content_type
        )
        seconds = source.duration_seconds or 0
        ask = Text(f"Describe {source.source_id} ({seconds:.0f} s). Use source_id {source.source_id!r}.")
        return await model.generate(
            task="video", key=source.source_id, system=system, parts=[video, ask], schema=VideoExtraction
        )

    result, cached = await _cached_call(
        site_id=site_id,
        source=source,
        task="video",
        unit="whole",
        model_id=model_id,
        call=call,
        schema=VideoExtraction,
        prompt=version,
    )
    out = Extraction(
        source=source, quality_issues=result.quality_issues, limitations=result.limitations, cached=cached
    )
    for obs in result.observations:
        reason = check_video_locator(obs, source)
        if reason:
            out.dropped.append(reason)
        else:
            out.observations.append(obs.model_copy(update={"segment": None, "quote": None}))
    duration = source.duration_seconds or float("inf")
    out.narration = [n.model_dump() for n in result.narration if n.t_seconds <= duration]
    return out


EXTRACTORS = {
    "photo": extract_photo,
    "transcript": extract_text,
    "note": extract_text,
    "video": extract_video,
}
PROMPT_NAMES = {"photo": "vision", "transcript": "transcript", "note": "transcript", "video": "video"}
