"""Scope Planner (AGENT_WORKFLOWS §3): scope and priorities from checklist and stated intent, no answers."""

import json
from uuid import UUID

from reonsight.integrations.model import ModelClient, Text
from reonsight.pipeline import cache, prompts
from reonsight.pipeline.contracts import InvestigationPlan
from reonsight.pipeline.stages.resolver import ObsRef


def _body(checklist_outline: list[str], observations: dict[str, ObsRef]) -> str:
    said = [
        {"id": r.obs_id, "subject": r.obs.subject, "value": r.obs.value, "tense": r.obs.tense}
        for r in observations.values()
        if r.obs.source_kind == "reported"
    ][:150]
    seen = sorted(
        {
            r.obs.entity_type or r.obs.subject
            for r in observations.values()
            if r.obs.source_kind == "visual_observation"
        }
    )[:80]
    return (
        "<checklist_segments>\n" + "\n".join(checklist_outline) + "\n</checklist_segments>\n"
        f"<reported>\n{json.dumps(said, ensure_ascii=False)}\n</reported>\n"
        f"<visible_subjects>\n{json.dumps(seen, ensure_ascii=False)}\n</visible_subjects>"
    )


async def plan(
    model: ModelClient, site_id: UUID, outline: list[str], observations: dict[str, ObsRef], model_id: str
) -> InvestigationPlan:
    version, system = prompts.system("planner")
    body = _body(outline, observations)
    key = cache.cache_key("planner", cache.digest(body), "all", model_id, version)
    if (hit := await cache.get(site_id, key)) is not None:
        return InvestigationPlan.model_validate(hit)
    result = await model.generate(
        task="planner", key="plan", system=system, parts=[Text(body)], schema=InvestigationPlan
    )
    await cache.put(site_id, key, result.model_dump(mode="json"))
    return result
