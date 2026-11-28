"""Investigator entity resolution and code validation of its graph patch (validate_graph)."""

import asyncio
import json
from dataclasses import dataclass, field
from uuid import UUID

from reonsight.integrations.model import ModelClient, ModelError, Text
from reonsight.knowledge.ontology import ENTITY_TYPES, PREDICATES, zone_for
from reonsight.pipeline import cache, prompts
from reonsight.pipeline.contracts import GraphPatch, Observation
from reonsight.pipeline.stages.investigator import Extraction

SOURCE_KIND_RANK = {"visual_observation": 0, "reported": 1, "inferred": 2}


@dataclass(frozen=True)
class ObsRef:
    """An observation with its canonical ID and source, so code (never the model) builds evidence refs."""

    obs_id: str
    source_id: str
    obs: Observation


@dataclass
class ExistingEntity:
    id: UUID
    type: str
    label: str
    identifiers: dict[str, str]


@dataclass
class ValidEntity:
    ref: str
    type: str
    label: str
    zone: str
    identifiers: dict[str, str]
    existing_id: UUID | None = None


@dataclass
class ValidAssertion:
    entity_ref: str
    attribute: str
    value: str
    source_kind: str
    observations: list[ObsRef]


@dataclass
class ValidRelationship:
    predicate: str
    from_ref: str
    to_ref: str
    observations: list[ObsRef]


@dataclass
class ValidPatch:
    entities: dict[str, ValidEntity] = field(default_factory=dict)
    assertions: list[ValidAssertion] = field(default_factory=list)
    relationships: list[ValidRelationship] = field(default_factory=list)
    dropped: list[str] = field(default_factory=list)
    unresolved: list[str] = field(default_factory=list)


def index_observations(extractions: dict[str, Extraction]) -> dict[str, ObsRef]:
    out = {}
    for source_id in sorted(extractions):
        for i, obs in enumerate(extractions[source_id].observations):
            obs_id = f"{source_id}#o{i}"
            out[obs_id] = ObsRef(obs_id, source_id, obs)
    return out


def _prompt_lines(observations: dict[str, ObsRef], existing: list[ExistingEntity]) -> str:
    known = [
        {"ref": f"e{i}", "type": e.type, "label": e.label, "identifiers": e.identifiers}
        for i, e in enumerate(existing, 1)
    ]
    obs = [
        {
            k: v
            for k, v in {
                "id": r.obs_id,
                "kind": r.obs.source_kind,
                "subject": r.obs.subject,
                "type": r.obs.entity_type,
                "attribute": r.obs.attribute,
                "value": r.obs.value,
                "tense": r.obs.tense,
                "note": r.obs.note,
            }.items()
            if v is not None
        }
        for r in observations.values()
    ]
    return (
        f"Entity types: {', '.join(ENTITY_TYPES)}\n"
        f"<existing_entities>\n{json.dumps(known, ensure_ascii=False)}\n</existing_entities>\n"
        "<observations>\n" + "\n".join(json.dumps(o, ensure_ascii=False) for o in obs) + "\n</observations>"
    )


# Resolution runs per area of the house, in parallel: one call over a whole visit's observations took longer
# than the 180 s timeout with gemini-4-neon (measured 2026-11-28). No relationships across areas.
GROUPS: dict[str, set[str]] = {
    "electrical": {
        "meter_cabinet",
        "electricity_meter",
        "service_connection_box",
        "electrical_system",
        "wallbox",
        "pv_system",
    },
    "heating": {
        "heating_system",
        "boiler",
        "hot_water_tank",
        "radiator",
        "heat_pump_location",
        "solar_thermal",
        "space",
    },
    "building": {"site", "building", "roof_surface"},
    "requirements": {"customer_requirement"},
}


def group_of(entity_type: str | None) -> str:
    return next((g for g, types in GROUPS.items() if entity_type in types), "requirements")


async def resolve(
    model: ModelClient,
    site_id: UUID,
    observations: dict[str, ObsRef],
    existing: list[ExistingEntity],
    model_id: str,
) -> list[tuple[str, dict[str, ObsRef], list[ExistingEntity], GraphPatch | Exception]]:
    """One call per area that has observations; a failed area returns its exception, the others continue."""
    version, system = prompts.system("entity_resolution")
    groups: dict[str, dict[str, ObsRef]] = {}
    for obs_id, ref in observations.items():
        groups.setdefault(group_of(ref.obs.entity_type), {})[obs_id] = ref

    async def one(group: str, group_obs: dict[str, ObsRef]):
        known = [e for e in existing if group_of(e.type) == group]
        body = _prompt_lines(group_obs, known)
        key = cache.cache_key("entity_resolution", cache.digest(body), group, model_id, version)
        if (hit := await cache.get(site_id, key)) is not None:
            return group, group_obs, known, GraphPatch.model_validate(hit)
        try:
            patch = await model.generate(
                task="entity_resolution",
                key=f"graph:{group}",
                system=system,
                parts=[Text(body)],
                schema=GraphPatch,
            )
        except ModelError as exc:
            return group, group_obs, known, exc
        await cache.put(site_id, key, patch.model_dump(mode="json"))
        return group, group_obs, known, patch

    return list(await asyncio.gather(*(one(g, o) for g, o in sorted(groups.items()))))


def validate(
    patch: GraphPatch, observations: dict[str, ObsRef], existing: list[ExistingEntity]
) -> ValidPatch:
    """Types, predicates, references and evidence are checked by code; invalid parts are dropped with why."""
    out = ValidPatch(unresolved=patch.unresolved)
    existing_by_ref = {f"e{i}": e for i, e in enumerate(existing, 1)}
    for ent in patch.entities:
        if ent.type not in ENTITY_TYPES:
            out.dropped.append(f"entity {ent.ref}: unknown type {ent.type}")
            continue
        identifiers = {i.name: i.value for i in ent.identifiers}
        existing_id = None
        if ent.ref.startswith("e"):
            known = existing_by_ref.get(ent.ref)
            if known is None:
                out.dropped.append(f"entity {ent.ref}: not an existing entity")
                continue
            clash = any(k in known.identifiers and known.identifiers[k] != v for k, v in identifiers.items())
            if known.type != ent.type or clash:  # different device: never merged
                out.dropped.append(f"entity {ent.ref}: type or identifier differs from the existing entity")
                continue
            existing_id = known.id
        out.entities[ent.ref] = ValidEntity(
            ent.ref, ent.type, ent.label[:200], zone_for(ent.type, ent.zone), identifiers, existing_id
        )

    def cited(ids: list[str], what: str) -> list[ObsRef] | None:
        refs = [observations[i] for i in dict.fromkeys(ids) if i in observations]
        if not refs:
            out.dropped.append(f"{what}: no valid evidence")
            return None
        return refs

    claimed: set[str] = set()
    for ent in patch.entities:
        if ent.ref not in out.entities:
            continue
        refs = cited([i for i in ent.observation_ids if i not in claimed], f"entity {ent.ref}")
        if refs is None:
            continue
        claimed |= {r.obs_id for r in refs}  # an observation supports one entity only
        # one assertion per (attribute, value, source kind): seen, said and inferred stay separate (D13)
        grouped: dict[tuple[str, str, str], list[ObsRef]] = {}
        for r in refs:
            attribute = (r.obs.attribute or "description").strip().lower().replace(" ", "_")[:80]
            value = (r.obs.value or r.obs.subject).strip()
            grouped.setdefault((attribute, value, r.obs.source_kind), []).append(r)
        for (attribute, value, kind), obs_refs in sorted(
            grouped.items(), key=lambda kv: SOURCE_KIND_RANK[kv[0][2]]
        ):
            out.assertions.append(ValidAssertion(ent.ref, attribute, value, kind, obs_refs))
    for rel in patch.relationships:
        if rel.predicate not in PREDICATES:
            out.dropped.append(f"relationship: unknown predicate {rel.predicate}")
            continue
        if rel.from_ref not in out.entities or rel.to_ref not in out.entities or rel.from_ref == rel.to_ref:
            out.dropped.append(f"relationship {rel.predicate}: invalid endpoints")
            continue
        refs = cited(rel.observation_ids, f"relationship {rel.predicate}")
        if refs is not None:
            out.relationships.append(ValidRelationship(rel.predicate, rel.from_ref, rel.to_ref, refs))
    # an entity no valid assertion or relationship mentions has no evidence: excluded
    used = (
        {a.entity_ref for a in out.assertions}
        | {r.from_ref for r in out.relationships}
        | {r.to_ref for r in out.relationships}
    )
    for ref in list(out.entities):
        if ref not in used:
            out.dropped.append(f"entity {ref}: no supported attribute or relationship")
            del out.entities[ref]
    return out
