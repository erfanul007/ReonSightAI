"""Site knowledge: entities, relationships and evidence-backed assertions (ARCHITECTURE §6).
Claims are assertions, never last-write-wins properties."""

from dataclasses import dataclass, field
from uuid import UUID

from sqlalchemy import delete, func, select, type_coerce
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.ext.asyncio import AsyncSession

from reonsight.db import models
from reonsight.pipeline.stages.resolver import ExistingEntity, ObsRef, ValidPatch


@dataclass
class Touched:
    """IDs created or changed by this run (D22)."""

    entity_ids: set[UUID] = field(default_factory=set)
    assertion_ids: set[UUID] = field(default_factory=set)


async def existing_entities(session: AsyncSession, site_id: UUID) -> list[ExistingEntity]:
    rows = await session.scalars(
        select(models.Entity).where(models.Entity.site_id == site_id).order_by(models.Entity.created_at)
    )
    return [ExistingEntity(r.id, r.type, r.label, dict(r.identifiers)) for r in rows]


async def clear_ai_graph(session: AsyncSession, site_id: UUID) -> None:
    """Initial mode rebuilds what the AI asserted; human assertions and their entities stay."""
    ai = select(models.Assertion.id).where(
        models.Assertion.site_id == site_id, models.Assertion.source_kind != "human"
    )
    await session.execute(
        delete(models.AssertionEvidence).where(models.AssertionEvidence.assertion_id.in_(ai))
    )
    await session.execute(delete(models.Assertion).where(models.Assertion.id.in_(ai)))
    await session.execute(delete(models.Relationship).where(models.Relationship.site_id == site_id))
    kept = select(models.Assertion.entity_id).where(models.Assertion.site_id == site_id)
    await session.execute(
        delete(models.Entity).where(models.Entity.site_id == site_id, models.Entity.id.not_in(kept))
    )


def locators(ref: ObsRef, evidence_ids: dict[str, UUID], keyframes: dict[str, dict[int, str]]):
    """(evidence_id, locator) pairs for one observation; code builds these, never the model."""
    obs = ref.obs
    source = evidence_ids[ref.source_id]
    if obs.segment is not None:
        return [(source, {"type": "transcript_segment", "segment": obs.segment, "quote": obs.quote})]
    if obs.t_seconds is not None:
        out = [(source, {"type": "video_time", "t_seconds": obs.t_seconds})]
        frame = keyframes.get(ref.source_id, {}).get(round(obs.t_seconds))
        if obs.source_kind == "visual_observation" and frame in evidence_ids:
            out.insert(0, (evidence_ids[frame], {"type": "whole_image"}))
        return out
    return [(source, {"type": "whole_image"})]


async def apply_patch(
    session: AsyncSession,
    site_id: UUID,
    run_id: UUID,
    patch: ValidPatch,
    evidence_ids: dict[str, UUID],
    keyframes: dict[str, dict[int, str]],
) -> tuple[Touched, dict[str, UUID]]:
    """Persist a validated patch idempotently. Returns touched IDs and patch ref → entity ID."""
    touched = Touched()
    ids: dict[str, UUID] = {}
    for ref, ent in patch.entities.items():
        row = await session.get(models.Entity, ent.existing_id) if ent.existing_id else None
        if row is None:
            # Areas are resolved by separate calls that cannot see each other's entities (D26): the same
            # type and label is the same thing, unless an identifier says otherwise.
            for same in await session.scalars(
                select(models.Entity)
                .where(
                    models.Entity.site_id == site_id,
                    models.Entity.type == ent.type,
                    func.lower(func.trim(models.Entity.label)) == ent.label.strip().lower(),
                )
                .order_by(models.Entity.created_at)
            ):
                if all(same.identifiers.get(k, v) == v for k, v in ent.identifiers.items()):
                    row = same
                    break
        if row is not None:
            merged = {**row.identifiers, **ent.identifiers}
            zone = ent.zone if row.zone == "unplaced" else row.zone
            if merged != row.identifiers or zone != row.zone:
                row.identifiers, row.zone = merged, zone
                touched.entity_ids.add(row.id)
        else:
            row = models.Entity(
                site_id=site_id, type=ent.type, label=ent.label, zone=ent.zone, identifiers=ent.identifiers
            )
            session.add(row)
            await session.flush()
            touched.entity_ids.add(row.id)
        ids[ref] = row.id

    for a in patch.assertions:
        entity_id = ids[a.entity_ref]
        row = await session.scalar(
            select(models.Assertion).where(
                models.Assertion.site_id == site_id,
                models.Assertion.entity_id == entity_id,
                models.Assertion.attribute == a.attribute,
                models.Assertion.value == type_coerce(a.value, JSONB),
                models.Assertion.source_kind == a.source_kind,
            )
        )
        if row is None:
            row = models.Assertion(
                site_id=site_id,
                entity_id=entity_id,
                attribute=a.attribute,
                value=a.value,
                source_kind=a.source_kind,
                run_id=run_id,
            )
            session.add(row)
            await session.flush()
            touched.assertion_ids.add(row.id)
            touched.entity_ids.add(entity_id)
        if await _link(session, site_id, row.id, a.observations, evidence_ids, keyframes):
            touched.assertion_ids.add(row.id)
            touched.entity_ids.add(entity_id)

    for r in patch.relationships:
        from_id, to_id = ids[r.from_ref], ids[r.to_ref]
        rel = await session.scalar(
            select(models.Relationship).where(
                models.Relationship.site_id == site_id,
                models.Relationship.predicate == r.predicate,
                models.Relationship.from_entity_id == from_id,
                models.Relationship.to_entity_id == to_id,
            )
        )
        if rel is None:
            rel = models.Relationship(
                site_id=site_id, predicate=r.predicate, from_entity_id=from_id, to_entity_id=to_id
            )
            session.add(rel)
            await session.flush()
            exists = models.Assertion(
                site_id=site_id,
                relationship_id=rel.id,
                source_kind=r.observations[0].obs.source_kind,
                run_id=run_id,
            )
            session.add(exists)
            await session.flush()
            await _link(session, site_id, exists.id, r.observations, evidence_ids, keyframes)
            touched.entity_ids |= {from_id, to_id}
            touched.assertion_ids.add(exists.id)
    return touched, ids


async def _link(session, site_id, assertion_id, observations, evidence_ids, keyframes) -> bool:
    current = {
        (row.evidence_id, repr(sorted(row.locator.items())))
        for row in await session.scalars(
            select(models.AssertionEvidence).where(models.AssertionEvidence.assertion_id == assertion_id)
        )
    }
    added = False
    for ref in observations:
        for evidence_id, locator in locators(ref, evidence_ids, keyframes):
            key = (evidence_id, repr(sorted(locator.items())))
            if key not in current:
                session.add(
                    models.AssertionEvidence(
                        site_id=site_id, assertion_id=assertion_id, evidence_id=evidence_id, locator=locator
                    )
                )
                current.add(key)
                added = True
    await session.flush()
    return added
