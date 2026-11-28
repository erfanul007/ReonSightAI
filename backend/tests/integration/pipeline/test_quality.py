"""FR-06: photo-quality issues from the vision stage become one stable, non-blocking quality finding."""

import pytest
from sqlalchemy import select

from reonsight.db import models
from reonsight.db.session import get_sessionmaker
from reonsight.runs import service as runs

from .helpers import build_site
from .test_publish import judge, script

pytestmark = [pytest.mark.integration, pytest.mark.anyio]


async def quality_rows(db):
    db.expire_all()
    return list(await db.scalars(select(models.Finding).where(models.Finding.kind == "quality")))


async def run(site_id, mode=None):
    async with get_sessionmaker()() as session:
        await runs.start_run(session, site_id, **({"mode": mode} if mode else {}))
    await runs.wait_idle()


async def test_blurry_photo_gives_one_stable_quality_finding(db, tmp_path, clips, fake_model, client):
    _, site = await build_site(db, tmp_path, clips["tiny"], photos=1)
    sid = site.id
    s = script(judge())
    s[("vision", "photo-01")] = [s[("vision", "photo-01")][0] | {"quality_issues": ["Blur", "blur", "glare"]}]
    fake_model.script.update(s)
    await run(sid)

    [row] = await quality_rows(db)
    assert row.severity == "info" and not row.blocks_readiness and row.next_action == "Request a retake"
    assert row.fingerprint.startswith("quality|photo-01|") and "blur, glare" in row.title
    assert row.evidence[0]["source_id"] == "photo-01"

    await run(sid, mode="initial")  # cached extraction → re-proposed, not retracted or duplicated
    assert [r.id for r in await quality_rows(db)] == [row.id]

    retake = await client.post(
        f"/api/v1/sites/{sid}/clarifications",
        json={
            "kind": "request_photo",
            "question": "Please send a sharper photo of the meter area from a step back.",
            "target_role": "homeowner",
            "finding_id": str(row.id),
            "expected_revision": (await client.get(f"/api/v1/sites/{sid}")).json()["revision"],
        },
    )
    assert retake.status_code == 201 and retake.json()["finding_id"] == str(row.id)


async def test_clean_photo_gives_no_quality_finding(db, tmp_path, clips, fake_model):
    _, site = await build_site(db, tmp_path, clips["tiny"], photos=1)
    fake_model.script.update(script(judge()))
    await run(site.id)
    assert await quality_rows(db) == []
