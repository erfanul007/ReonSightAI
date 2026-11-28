"""Read-side context for the pipeline. Stages read through here, never through the session directly."""

from dataclasses import dataclass, field
from pathlib import Path
from uuid import UUID

from sqlalchemy import select

from reonsight.db import models
from reonsight.db.session import get_sessionmaker
from reonsight.evidence import storage
from reonsight.evidence.transcripts import Segment, parse

EXTRACTED_KINDS = ("photo", "video", "transcript", "note")


@dataclass(frozen=True)
class Source:
    evidence_id: UUID
    source_id: str
    kind: str
    sha256: str
    content_type: str
    path: Path | None = None
    duration_seconds: float | None = None
    segments: list[Segment] = field(default_factory=list)  # transcripts; a note is one segment
    uploaded_by: str = "professional"
    pending: bool = False  # not yet processed by any run: new input for incremental mode


def _source(row: models.Evidence) -> Source:
    path = storage.path_for(row.storage_key) if row.storage_key else None
    segments: list[Segment] = []
    if row.kind == "transcript":
        segments = parse(path).segments
    elif row.kind == "note":
        segments = [Segment(timeSeconds=0, speaker=row.uploaded_by, text=row.meta["text"])]
    return Source(
        evidence_id=row.id,
        source_id=row.source_id,
        kind=row.kind,
        sha256=row.sha256,
        content_type=row.content_type,
        path=path,
        duration_seconds=row.duration_seconds,
        segments=segments,
        uploaded_by=row.uploaded_by,
        pending=row.processing == "pending",
    )


async def load_sources(site_id: UUID) -> list[Source]:
    async with get_sessionmaker()() as session:
        rows = await session.scalars(
            select(models.Evidence)
            .where(models.Evidence.site_id == site_id, models.Evidence.kind.in_(EXTRACTED_KINDS))
            .order_by(models.Evidence.created_at)
        )
        return [_source(r) for r in rows]
