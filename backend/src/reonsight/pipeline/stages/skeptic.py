"""Skeptic (AGENT_WORKFLOWS §3): judges proposals against original evidence, batched per segment."""

import asyncio
from dataclasses import dataclass

from reonsight.integrations.model import ImageBytes, ModelClient, Text
from reonsight.pipeline import prompts
from reonsight.pipeline.contracts import ReviewBatch, ReviewJudgment
from reonsight.pipeline.retrieval import Source
from reonsight.pipeline.validate import Validated

MAX_IMAGES = 10


@dataclass(frozen=True)
class EvidenceFile:
    source_id: str
    kind: str
    path: object  # Path for photos and keyframes
    content_type: str


def assign_ids(validated: Validated) -> None:
    for n, c in enumerate([*validated.answers.values(), *validated.findings], 1):
        c.proposal_id = f"p{n}"


def needs_review(validated: Validated) -> list:
    """Substantive proposals: answers with a value or a filled claim, and findings with evidence."""
    answers = [c for c in validated.answers.values() if c.value is not None or c.status == "filled"]
    findings = [f for f in validated.findings if f.evidence]
    return [*answers, *findings]


def _claim(c, titles: dict[str, str]) -> dict:
    if hasattr(c, "item_id"):
        return {
            "proposal_id": c.proposal_id,
            "item": titles.get(c.item_id, c.item_id),
            "value": c.value.model_dump(mode="json") if c.value else None,
            "status": c.status,
            "evidence": sorted({e["source_id"] for e in c.evidence}),
        }
    return {
        "proposal_id": c.proposal_id,
        "finding": c.title,
        "detail": c.detail,
        "severity": c.severity,
        "evidence": sorted({e["source_id"] for e in c.evidence}),
    }


def _option_texts(c, items: dict) -> dict:
    """Option texts so the Skeptic judges the meaning, not part IDs."""
    item = items.get(getattr(c, "item_id", None))
    return {p.id: getattr(p, "text", None) or p.title for p in getattr(item, "parts", [])} if item else {}


async def review(
    model: ModelClient,
    segment_key: str,
    validated: Validated,
    *,
    items: dict,
    sources: dict[str, Source],
    files: dict[str, EvidenceFile],
    narration: dict[str, list[dict]],
) -> dict[str, ReviewJudgment]:
    proposals = needs_review(validated)
    if not proposals:
        return {}
    titles = {i: getattr(it, "title", i) for i, it in items.items()}
    claims = []
    for c in proposals:
        claim = _claim(c, titles)
        if options := _option_texts(c, items):
            claim["options"] = options
        claims.append(claim)
    cited: dict[str, set] = {}
    for c in proposals:
        for e in c.evidence:
            loc = e["locator"]
            cited.setdefault(e["source_id"], set()).add(
                loc.get("segment") if loc["type"] == "transcript_segment" else loc.get("t_seconds")
            )
    parts: list = [Text("<proposals>\n" + "\n".join(map(str, claims)) + "\n</proposals>")]
    images = 0
    for source_id, segments in sorted(cited.items()):
        file = files.get(source_id)
        if file and file.kind in ("photo", "keyframe") and images < MAX_IMAGES:
            data = await asyncio.to_thread(file.path.read_bytes)
            parts.append(ImageBytes(data, file.content_type, source_id))
            images += 1
        elif (src := sources.get(source_id)) and src.segments:
            lines = [
                f"#{i} {src.segments[i].speaker}: {src.segments[i].text}"
                for i in sorted(s for s in segments if s is not None and s < len(src.segments))
            ]
            parts.append(Text(f"<source id={source_id!r}>\n" + "\n".join(lines) + "\n</source>"))
        elif source_id in narration:  # a clip: what was said within ± 3 s of each cited second
            seconds = [t for t in segments if t is not None]
            lines = [
                f"@{n['t_seconds']:.0f}s Narrator: {n['text']}"
                for n in narration[source_id]
                if any(abs(n["t_seconds"] - t) <= 3 for t in seconds)
            ]
            parts.append(
                Text(f"<source id={source_id!r} kind='video narration'>\n" + "\n".join(lines) + "\n</source>")
            )
    _, system = prompts.system("skeptic")
    batch = await model.generate(
        task="skeptic", key=segment_key, system=system, parts=parts, schema=ReviewBatch
    )
    known = {c.proposal_id for c in proposals}
    return {j.proposal_id: j for j in batch.judgments if j.proposal_id in known}
