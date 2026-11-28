"""All P0 tables (ARCHITECTURE §3). JSONB for values and payloads, relational for identity and provenance."""

from datetime import datetime
from typing import Any
from uuid import UUID

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    ForeignKey,
    ForeignKeyConstraint,
    Identity,
    Index,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from reonsight.db.base import Base, IdMixin, SiteScoped, utcnow

JSON = dict[str, Any]


def site_fk(cols: list[str], table: str, ondelete: str = "CASCADE") -> ForeignKeyConstraint:
    """Composite (site_id, <col>) → <table>(site_id, id)."""
    return ForeignKeyConstraint(["site_id", *cols], [f"{table}.site_id", f"{table}.id"], ondelete=ondelete)


class User(IdMixin, Base):
    __tablename__ = "users"
    email: Mapped[str] = mapped_column(String(320), unique=True)
    display_name: Mapped[str]
    password_hash: Mapped[str]


class Site(IdMixin, Base):
    __tablename__ = "sites"
    name: Mapped[str]
    address: Mapped[str | None]
    revision: Mapped[int] = mapped_column(default=0)
    input_revision: Mapped[int] = mapped_column(default=0)
    evidence_counter: Mapped[JSON] = mapped_column(JSONB, default=dict)  # kind → last neutral number


class Membership(Base):
    __tablename__ = "memberships"
    user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    site_id: Mapped[UUID] = mapped_column(ForeignKey("sites.id", ondelete="CASCADE"), primary_key=True)


class Invitation(SiteScoped, Base):
    __tablename__ = "invitations"
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    expires_at: Mapped[datetime]
    used_at: Mapped[datetime | None]
    created_by: Mapped[UUID] = mapped_column(ForeignKey("users.id"))


class Visit(SiteScoped, Base):
    __tablename__ = "visits"
    label: Mapped[str]
    visited_at: Mapped[datetime | None]


class Evidence(SiteScoped, Base):
    __tablename__ = "evidence"
    visit_id: Mapped[UUID | None]
    source_id: Mapped[str] = mapped_column(String(40))
    kind: Mapped[str] = mapped_column(String(20))
    filename: Mapped[str | None]
    content_type: Mapped[str]
    size_bytes: Mapped[int] = mapped_column(BigInteger)
    sha256: Mapped[str] = mapped_column(String(64))
    storage_key: Mapped[str | None]  # null for notes (text kept in meta)
    duration_seconds: Mapped[float | None]
    derived_from_id: Mapped[UUID | None]
    derived_t_seconds: Mapped[float | None]
    clarification_id: Mapped[UUID | None]
    uploaded_by: Mapped[str] = mapped_column(String(20))
    uploaded_by_user_id: Mapped[UUID | None] = mapped_column(ForeignKey("users.id"))
    processing: Mapped[str] = mapped_column(String(20), default="pending")
    meta: Mapped[JSON] = mapped_column(JSONB, default=dict)  # transcript segments, note text, dimensions
    __extra_args__ = (
        UniqueConstraint("site_id", "source_id"),
        site_fk(["visit_id"], "visits"),
        site_fk(["derived_from_id"], "evidence"),
        site_fk(["clarification_id"], "clarifications"),
    )


class Entity(SiteScoped, Base):
    __tablename__ = "entities"
    type: Mapped[str] = mapped_column(String(60))
    label: Mapped[str]
    zone: Mapped[str] = mapped_column(String(30), default="unplaced")
    identifiers: Mapped[JSON] = mapped_column(JSONB, default=dict)  # serial, meter number
    updated_at: Mapped[datetime] = mapped_column(default=utcnow, onupdate=utcnow)


class Relationship(SiteScoped, Base):
    __tablename__ = "relationships"
    predicate: Mapped[str] = mapped_column(String(40))
    from_entity_id: Mapped[UUID]
    to_entity_id: Mapped[UUID]
    __extra_args__ = (site_fk(["from_entity_id"], "entities"), site_fk(["to_entity_id"], "entities"))


class Assertion(SiteScoped, Base):
    """One claim about one subject (entity or relationship) with its source kind."""

    __tablename__ = "assertions"
    entity_id: Mapped[UUID | None]
    relationship_id: Mapped[UUID | None]
    attribute: Mapped[str | None] = mapped_column(String(80))  # null: the subject exists
    value: Mapped[Any] = mapped_column(JSONB, nullable=True)
    source_kind: Mapped[str] = mapped_column(String(30))
    state: Mapped[str] = mapped_column(String(20), default="supported")  # supported | rejected | superseded
    run_id: Mapped[UUID | None]
    __extra_args__ = (
        CheckConstraint("(entity_id IS NULL) <> (relationship_id IS NULL)", name="one_subject"),
        site_fk(["entity_id"], "entities"),
        site_fk(["relationship_id"], "relationships"),
    )


class AssertionEvidence(SiteScoped, Base):
    __tablename__ = "assertion_evidence"
    assertion_id: Mapped[UUID]
    evidence_id: Mapped[UUID]
    locator: Mapped[JSON] = mapped_column(JSONB)
    stance: Mapped[str] = mapped_column(String(10), default="supports")  # supports | opposes
    __extra_args__ = (site_fk(["assertion_id"], "assertions"), site_fk(["evidence_id"], "evidence"))


class Checklist(SiteScoped, Base):
    __tablename__ = "checklists"
    template: Mapped[JSON] = mapped_column(JSONB)  # original JSON, unchanged


class ItemAnswer(SiteScoped, Base):
    __tablename__ = "item_answers"
    checklist_id: Mapped[UUID]
    item_id: Mapped[str] = mapped_column(String(80))
    status: Mapped[str] = mapped_column(String(20), default="missing")
    review_state: Mapped[str] = mapped_column(String(20), default="unreviewed")
    value: Mapped[JSON | None] = mapped_column(JSONB)
    confidence: Mapped[float | None]
    source_kind: Mapped[str | None] = mapped_column(String(30))
    reason: Mapped[str | None] = mapped_column(Text)
    next_action: Mapped[str | None] = mapped_column(Text)
    evidence: Mapped[list] = mapped_column(JSONB, default=list)  # EvidenceRef dicts
    depends_on: Mapped[list] = mapped_column(JSONB, default=list)  # entity/assertion/source IDs (D22)
    rejected_value: Mapped[JSON | None] = mapped_column(
        JSONB
    )  # what a professional rejected; not re-proposed
    updated_by: Mapped[str | None] = mapped_column(String(20))
    updated_at: Mapped[datetime | None]
    __extra_args__ = (UniqueConstraint("checklist_id", "item_id"), site_fk(["checklist_id"], "checklists"))


class AnswerHistory(SiteScoped, Base):
    __tablename__ = "answer_history"
    answer_id: Mapped[UUID]
    snapshot: Mapped[JSON] = mapped_column(JSONB)
    actor: Mapped[str] = mapped_column(String(20))
    actor_user_id: Mapped[UUID | None]
    note: Mapped[str | None] = mapped_column(Text)
    __extra_args__ = (site_fk(["answer_id"], "item_answers"),)


class Finding(SiteScoped, Base):
    __tablename__ = "findings"
    kind: Mapped[str] = mapped_column(String(20))
    severity: Mapped[str] = mapped_column(String(10))
    blocks_readiness: Mapped[bool] = mapped_column(default=False)
    state: Mapped[str] = mapped_column(String(10), default="open")
    established: Mapped[bool] = mapped_column(default=False)
    title: Mapped[str]
    detail: Mapped[str] = mapped_column(Text, default="")
    next_action: Mapped[str | None] = mapped_column(Text)
    source_kind: Mapped[str] = mapped_column(String(30))
    item_ids: Mapped[list] = mapped_column(JSONB, default=list)
    entity_ids: Mapped[list] = mapped_column(JSONB, default=list)
    evidence: Mapped[list] = mapped_column(JSONB, default=list)
    fingerprint: Mapped[str] = mapped_column(String(200))  # same issue across runs → same row
    run_id: Mapped[UUID | None]
    updated_at: Mapped[datetime] = mapped_column(default=utcnow, onupdate=utcnow)
    __extra_args__ = (UniqueConstraint("site_id", "fingerprint"),)


class Clarification(SiteScoped, Base):
    __tablename__ = "clarifications"
    finding_id: Mapped[UUID | None]
    kind: Mapped[str] = mapped_column(String(30))
    question: Mapped[str] = mapped_column(Text)
    options: Mapped[list] = mapped_column(JSONB, default=list)
    unit: Mapped[str | None] = mapped_column(String(12))  # measurement questions
    target_role: Mapped[str] = mapped_column(String(20))
    item_ids: Mapped[list] = mapped_column(JSONB, default=list)
    state: Mapped[str] = mapped_column(String(20), default="open")
    response: Mapped[JSON | None] = mapped_column(JSONB)
    __extra_args__ = (site_fk(["finding_id"], "findings"),)


class AnalysisRun(SiteScoped, Base):
    __tablename__ = "analysis_runs"
    input_revision: Mapped[int]
    mode: Mapped[str] = mapped_column(String(20))
    status: Mapped[str] = mapped_column(String(20), default="queued")
    model: Mapped[str | None]
    prompt_versions: Mapped[JSON] = mapped_column(JSONB, default=dict)
    model_calls: Mapped[int] = mapped_column(default=0)
    trigger: Mapped[JSON] = mapped_column(JSONB, default=dict)  # changed source/item IDs for incremental
    error: Mapped[str | None] = mapped_column(Text)
    started_at: Mapped[datetime | None]
    finished_at: Mapped[datetime | None]


class RunEvent(Base):
    __tablename__ = "run_events"
    cursor: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    site_id: Mapped[UUID] = mapped_column(ForeignKey("sites.id", ondelete="CASCADE"))
    run_id: Mapped[UUID | None]
    revision: Mapped[int]
    kind: Mapped[str] = mapped_column(String(40))
    payload: Mapped[JSON] = mapped_column(JSONB, default=dict)
    audience: Mapped[str] = mapped_column(String(20), default="professional")  # or homeowner
    created_at: Mapped[datetime] = mapped_column(default=utcnow)
    __table_args__ = (
        Index("ix_run_events_site_cursor", "site_id", "cursor"),
        ForeignKeyConstraint(["site_id", "run_id"], ["analysis_runs.site_id", "analysis_runs.id"]),
    )


class ExtractionCache(Base):
    """Keyed by (site, source hash, model, prompt version, schema version)."""

    __tablename__ = "extraction_cache"
    site_id: Mapped[UUID] = mapped_column(ForeignKey("sites.id", ondelete="CASCADE"), primary_key=True)
    cache_key: Mapped[str] = mapped_column(String(200), primary_key=True)
    result: Mapped[JSON] = mapped_column(JSONB)
    created_at: Mapped[datetime] = mapped_column(default=utcnow)


class Handover(SiteScoped, Base):
    __tablename__ = "handovers"
    checklist_id: Mapped[UUID]
    revision: Mapped[int]
    readiness: Mapped[JSON] = mapped_column(JSONB)
    snapshot: Mapped[JSON] = mapped_column(JSONB)  # the full export, immutable
    note: Mapped[str | None] = mapped_column(Text)
    approved_by: Mapped[UUID] = mapped_column(ForeignKey("users.id"))
    approved_at: Mapped[datetime] = mapped_column(default=utcnow)
    __extra_args__ = (site_fk(["checklist_id"], "checklists"),)


class ExternalReference(SiteScoped, Base):
    """Web references for identified equipment (FR-12, D30). Keyed by query, not entity ID: initial runs
    rebuild entities with new IDs, and a matching query re-attaches them."""

    __tablename__ = "external_references"
    query: Mapped[str] = mapped_column(String(300))
    title: Mapped[str] = mapped_column(Text)
    url: Mapped[str] = mapped_column(Text)
    snippet: Mapped[str] = mapped_column(Text)
    __extra_args__ = (UniqueConstraint("site_id", "query", "url"),)


class Followup(SiteScoped, Base):
    """Homeowner follow-up (FR-26, D30): drafted from a template, sent only on approval. The phone number is
    never stored, only its last 3 digits."""

    __tablename__ = "followups"
    clarification_ids: Mapped[list] = mapped_column(JSONB, default=list)
    draft_text: Mapped[str] = mapped_column(Text)
    sent_text: Mapped[str | None] = mapped_column(Text)
    state: Mapped[str] = mapped_column(String(10), default="draft")
    phone_suffix: Mapped[str | None] = mapped_column(String(8))
    provider_message_id: Mapped[str | None] = mapped_column(String(80))
    error: Mapped[str | None] = mapped_column(Text)
    invite_id: Mapped[UUID | None]
    created_by: Mapped[UUID] = mapped_column(ForeignKey("users.id"))
    sent_at: Mapped[datetime | None]
