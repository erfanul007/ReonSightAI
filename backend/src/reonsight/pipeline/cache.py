"""Extraction cache keyed by (site, source hash, task, model, prompt version, schema version)."""

import hashlib
from uuid import UUID

from sqlalchemy.dialects.postgresql import insert

from reonsight.db import models
from reonsight.db.session import get_sessionmaker
from reonsight.pipeline.contracts import SCHEMA_VERSION


def cache_key(task: str, sha256: str, unit: str, model: str, prompt_version: str) -> str:
    return f"{task}|{sha256}|{unit}|{model}|{prompt_version}|s{SCHEMA_VERSION}"


async def get(site_id: UUID, key: str) -> dict | None:
    async with get_sessionmaker()() as session:
        row = await session.get(models.ExtractionCache, (site_id, key))
        return row.result if row else None


async def put(site_id: UUID, key: str, result: dict) -> None:
    async with get_sessionmaker()() as session, session.begin():
        await session.execute(
            insert(models.ExtractionCache)
            .values(site_id=site_id, cache_key=key, result=result)
            .on_conflict_do_update(index_elements=["site_id", "cache_key"], set_={"result": result})
        )


def digest(text: str) -> str:
    return hashlib.sha256(text.encode()).hexdigest()
