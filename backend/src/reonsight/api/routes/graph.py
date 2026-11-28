from collections import defaultdict
from uuid import UUID

from fastapi import APIRouter
from sqlalchemy import select

from reonsight.api.routes.references import view
from reonsight.api.schemas.graph import Attribute, Entity, Relationship, SiteGraph
from reonsight.auth.deps import ProfessionalSite, Session
from reonsight.db import models
from reonsight.knowledge import graph, references
from reonsight.vocab import EvidenceRef

router = APIRouter(prefix="/sites/{site_id}", tags=["knowledge"])


@router.get("/graph")
async def get_graph(site_id: UUID, _: ProfessionalSite, session: Session) -> SiteGraph:
    knowledge = await graph.load(session, site_id)
    by_entity = knowledge.by_entity()
    items: dict[str, list[str]] = defaultdict(list)
    for answer in await session.scalars(
        select(models.ItemAnswer).where(models.ItemAnswer.site_id == site_id)
    ):
        for dep in answer.depends_on:
            items[dep].append(answer.item_id)
    findings: dict[str, list[UUID]] = defaultdict(list)
    open_findings = await session.scalars(
        select(models.Finding).where(models.Finding.site_id == site_id, models.Finding.state == "open")
    )
    for finding in open_findings:
        for entity_id in finding.entity_ids:
            findings[entity_id].append(finding.id)
    open_questions = list(
        await session.scalars(
            select(models.Clarification).where(
                models.Clarification.site_id == site_id, models.Clarification.state == "open"
            )
        )
    )
    refs_by_query = await references.by_query(session, site_id)

    def questions(entity_id: UUID, item_ids: set[str]) -> list[UUID]:
        mine = set(findings.get(str(entity_id), []))
        return [q.id for q in open_questions if q.finding_id in mine or item_ids & set(q.item_ids)]

    def refs(assertions) -> list[EvidenceRef]:
        seen, out = set(), []
        for a in assertions:
            for ev in a.evidence:
                key = (ev["evidence_id"], str(ev["locator"]))
                if key not in seen:
                    seen.add(key)
                    out.append(EvidenceRef.model_validate(ev))
        return out

    entities = []
    for entity in knowledge.entities.values():
        assertions = [a for a in by_entity.get(entity.id, []) if a.state == "supported"]
        disputed = knowledge.disputed(entity.id)
        status = "conflict" if disputed else "needs_human" if findings.get(str(entity.id)) else None
        entities.append(
            Entity(
                id=entity.id,
                type=entity.type,
                label=entity.label,
                zone=entity.zone,
                status=status,
                attributes=[
                    Attribute(
                        name=a.attribute,
                        value=a.value,
                        source_kind=a.source_kind,
                        disputed=a.attribute in disputed,
                        evidence=refs([a]),
                    )
                    for a in assertions
                    if a.attribute
                ],
                evidence=refs(assertions),
                item_ids=sorted(set(items.get(str(entity.id), []))),
                finding_ids=findings.get(str(entity.id), []),
                clarification_ids=questions(entity.id, set(items.get(str(entity.id), []))),
                references=[view(r) for r in refs_by_query.get(references.query_for(entity) or "", [])],
            )
        )
    rel_assertions = defaultdict(list)
    for a in knowledge.assertions:
        if a.relationship_id:
            rel_assertions[a.relationship_id].append(a)
    relationships = [
        Relationship(
            id=r.id,
            predicate=r.predicate,
            from_entity_id=r.from_entity_id,
            to_entity_id=r.to_entity_id,
            source_kind=rel_assertions[r.id][0].source_kind if rel_assertions[r.id] else "inferred",
            evidence=refs(rel_assertions[r.id]),
        )
        for r in knowledge.relationships.values()
    ]
    return SiteGraph(entities=entities, relationships=relationships)
