"""Read side: the site graph as API view and as a NetworkX MultiDiGraph for retrieval (ARCHITECTURE §6)."""

from collections import defaultdict
from dataclasses import dataclass
from uuid import UUID

import networkx as nx
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from reonsight.db import models


@dataclass
class AssertionView:
    id: UUID
    entity_id: UUID | None
    relationship_id: UUID | None
    attribute: str | None
    value: object
    source_kind: str
    state: str
    evidence: list[dict]  # {evidence_id, source_id, locator}


@dataclass
class SiteKnowledge:
    entities: dict[UUID, models.Entity]
    relationships: dict[UUID, models.Relationship]
    assertions: list[AssertionView]

    def by_entity(self) -> dict[UUID, list[AssertionView]]:
        out: dict[UUID, list[AssertionView]] = defaultdict(list)
        for a in self.assertions:
            if a.entity_id:
                out[a.entity_id].append(a)
        return out

    def disputed(self, entity_id: UUID) -> set[str]:
        """Attributes with competing supported values (shown as conflicts, never auto-resolved)."""
        values: dict[str, set[str]] = defaultdict(set)
        for a in self.by_entity().get(entity_id, []):
            if a.attribute and a.state == "supported":
                values[a.attribute].add(str(a.value).strip().lower())
        return {k for k, v in values.items() if len(v) > 1}

    def nx(self) -> nx.MultiDiGraph:
        g = nx.MultiDiGraph()
        for e in self.entities.values():
            g.add_node(e.id, type=e.type, label=e.label)
        for r in self.relationships.values():
            g.add_edge(r.from_entity_id, r.to_entity_id, key=r.id, predicate=r.predicate)
        return g

    def neighbourhood(self, types: set[str], hops: int = 1) -> set[UUID]:
        """Entities of the given types plus their neighbours up to `hops` (either direction)."""
        g = self.nx().to_undirected(as_view=True)
        seeds = {e.id for e in self.entities.values() if e.type in types}
        out = set(seeds)
        for seed in seeds:
            out |= set(nx.single_source_shortest_path_length(g, seed, cutoff=hops))
        return out


async def load(session: AsyncSession, site_id: UUID) -> SiteKnowledge:
    entities = {
        e.id: e for e in await session.scalars(select(models.Entity).where(models.Entity.site_id == site_id))
    }
    rels = {
        r.id: r
        for r in await session.scalars(
            select(models.Relationship).where(models.Relationship.site_id == site_id)
        )
    }
    rows = (
        await session.execute(
            select(models.AssertionEvidence, models.Evidence.source_id)
            .join(models.Evidence, models.Evidence.id == models.AssertionEvidence.evidence_id)
            .where(models.AssertionEvidence.site_id == site_id)
        )
    ).all()
    evidence: dict[UUID, list[dict]] = defaultdict(list)
    for link, source_id in rows:
        evidence[link.assertion_id].append(
            {"evidence_id": link.evidence_id, "source_id": source_id, "locator": link.locator}
        )
    assertions = [
        AssertionView(
            a.id, a.entity_id, a.relationship_id, a.attribute, a.value, a.source_kind, a.state, evidence[a.id]
        )
        for a in await session.scalars(
            select(models.Assertion)
            .where(models.Assertion.site_id == site_id)
            .order_by(models.Assertion.created_at)
        )
    ]
    return SiteKnowledge(entities, rels, assertions)


async def clarification_zones(
    session: AsyncSession, site_id: UUID, questions: list[models.Clarification]
) -> dict[UUID, str | None]:
    """Zone of the entities each question links to, by the graph's rule (its finding's entities, or
    entities informing its items); None when nothing links it or the linked zones disagree. Findings of
    any state count, so an answered question keeps its place on the house."""
    zones = {
        str(e.id): e.zone
        for e in await session.scalars(select(models.Entity).where(models.Entity.site_id == site_id))
    }
    items: dict[str, set[str]] = defaultdict(set)
    for answer in await session.scalars(
        select(models.ItemAnswer).where(models.ItemAnswer.site_id == site_id)
    ):
        for dep in answer.depends_on:
            items[dep].add(answer.item_id)
    findings = {
        f.id: set(f.entity_ids)
        for f in await session.scalars(select(models.Finding).where(models.Finding.site_id == site_id))
    }
    out: dict[UUID, str | None] = {}
    for q in questions:
        linked = findings.get(q.finding_id, set()) | {e for e in zones if items[e] & set(q.item_ids)}
        found = {zones[e] for e in linked if e in zones}
        out[q.id] = found.pop() if len(found) == 1 else None
    return out
