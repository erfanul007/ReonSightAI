"""Checklist & Risk Analyst (AGENT_WORKFLOWS §3): one call per checklist segment, context packed by code."""

import json
from dataclasses import dataclass
from uuid import UUID

from reonsight.checklists.model import (
    FILLABLE,
    CheckboxItem,
    ChecklistSegment,
    FreetextItem,
    ImageItem,
    RadioItem,
)
from reonsight.integrations.model import ModelClient, Text
from reonsight.knowledge.graph import SiteKnowledge
from reonsight.knowledge.ontology import segment_types
from reonsight.pipeline import cache, prompts
from reonsight.pipeline.contracts import AnalysisProposal, InvestigationPlan


@dataclass(frozen=True)
class SegmentRef:
    key: str  # b<i>.s<j>
    segment: ChecklistSegment


@dataclass
class AssertionIndex:
    """Model-local refs a<n> ↔ canonical assertion IDs; the model only ever sees the refs."""

    by_ref: dict[str, UUID]
    lines: list[dict]


def index_assertions(knowledge: SiteKnowledge, entity_ids: set[UUID]) -> AssertionIndex:
    by_ref, lines = {}, []
    for a in knowledge.assertions:
        if a.state != "supported" or a.entity_id not in entity_ids or not a.attribute:
            continue
        ref = f"a{len(by_ref) + 1}"
        by_ref[ref] = a.id
        entity = knowledge.entities[a.entity_id]
        sources = []
        for ev in a.evidence:
            loc = ev["locator"]
            if loc["type"] == "transcript_segment":
                sources.append(f'{ev["source_id"]}#{loc["segment"]} "{loc["quote"]}"')
            elif loc["type"] == "video_time":
                sources.append(f"{ev['source_id']}@{loc['t_seconds']:.0f}s")
            else:
                sources.append(ev["source_id"])
        lines.append(
            {
                "ref": ref,
                "entity": f"{entity.type}: {entity.label}",
                "attribute": a.attribute,
                "value": a.value,
                "kind": a.source_kind,
                "sources": sources,
            }
        )
    return AssertionIndex(by_ref, lines)


def _item_line(item, fixed: dict[str, dict]) -> dict:
    line = {"item_id": item.id, "type": item.type, "title": item.title, "description": item.description}
    match item:
        case RadioItem(parts=parts, required=required):
            line |= {"required": required, "options": [{"part_id": p.id, "text": p.text} for p in parts]}
        case CheckboxItem(parts=parts):
            line |= {"options": [{"part_id": p.id, "text": p.text, "required": p.required} for p in parts]}
        case ImageItem(parts=parts):
            line |= {
                "slots": [
                    {
                        "part_id": p.id,
                        "title": p.title,
                        "accepts": p.allowedAttachmentType,
                        "max": p.maxAttachments,
                        "required": p.required,
                    }
                    for p in parts
                ]
            }
        case FreetextItem(required=required, isSingleLine=single):
            line |= {"required": required, "short_answer": single}
    if item.id in fixed:
        line["fixed_by_professional"] = fixed[item.id]  # human decisions are context, never re-proposed
    return line


def build_context(
    segment: SegmentRef,
    knowledge: SiteKnowledge,
    plan: InvestigationPlan | None,
    images: list[dict],
    fixed: dict[str, dict],
    skip_items: set[str],
) -> tuple[str, AssertionIndex, list[str]]:
    """Returns the prompt body, the assertion index and the fillable item IDs asked for."""
    entity_ids = knowledge.neighbourhood(segment_types(segment.segment.name), hops=1)
    index = index_assertions(knowledge, entity_ids)
    items = [i for i in segment.segment.items if isinstance(i, FILLABLE) and i.id not in skip_items]
    context_only = [
        {"type": i.type, "title": getattr(i, "title", "")}
        for i in segment.segment.items
        if not isinstance(i, FILLABLE)
    ]
    body = "\n".join(
        [
            f"<segment name={segment.segment.name!r}>",
            json.dumps(
                {"context": context_only, "items": [_item_line(i, fixed) for i in items]}, ensure_ascii=False
            ),
            "</segment>",
            f"<plan>{plan.model_dump_json() if plan else 'null'}</plan>",
            "<site_knowledge>",
            *(json.dumps(line, ensure_ascii=False) for line in index.lines),
            "</site_knowledge>",
            "<image_evidence>",
            *(json.dumps(i, ensure_ascii=False) for i in images),
            "</image_evidence>",
        ]
    )
    return body, index, [i.id for i in items]


async def analyze_segment(
    model: ModelClient, site_id: UUID, segment: SegmentRef, body: str, model_id: str
) -> AnalysisProposal:
    """Cached by context digest: an unchanged segment context gives the same proposal with no call."""
    version, system = prompts.system("checklist")
    key = cache.cache_key("checklist", cache.digest(body), segment.key, model_id, version)
    if (hit := await cache.get(site_id, key)) is not None:
        return AnalysisProposal.model_validate(hit)
    result = await model.generate(
        task="checklist", key=segment.key, system=system, parts=[Text(body)], schema=AnalysisProposal
    )
    await cache.put(site_id, key, result.model_dump(mode="json"))
    return result
