from typing import Any
from uuid import UUID

from pydantic import BaseModel

from reonsight.api.schemas.references import ExternalReference
from reonsight.vocab import EvidenceRef, SourceKind, Status, Zone


class Attribute(BaseModel):
    name: str
    value: Any
    source_kind: SourceKind
    disputed: bool
    evidence: list[EvidenceRef]


class Entity(BaseModel):
    id: UUID
    type: str
    label: str
    zone: Zone
    status: Status | None
    attributes: list[Attribute]
    evidence: list[EvidenceRef]
    item_ids: list[str]
    finding_ids: list[UUID]
    clarification_ids: list[UUID] = []
    references: list[ExternalReference] = []


class Relationship(BaseModel):
    id: UUID
    predicate: str
    from_entity_id: UUID
    to_entity_id: UUID
    source_kind: SourceKind
    evidence: list[EvidenceRef]


class SiteGraph(BaseModel):
    entities: list[Entity]
    relationships: list[Relationship]
