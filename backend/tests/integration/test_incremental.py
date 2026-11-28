"""D08 / D10 / G5: corrections and new evidence update only affected items; human decisions stay."""

import pytest

from reonsight.checklists.model import load_example
from reonsight.db.session import get_sessionmaker
from reonsight.evidence import service as evidence
from reonsight.integrations.model import ModelUnavailable
from reonsight.runs import service as runs
from tests.conftest import PHOTOS

from .pipeline.helpers import batch, build_site, photo_obs
from .pipeline.test_analysis import REPLACEMENT, TILE, part, refs
from .pipeline.test_publish import judge, script

pytestmark = [pytest.mark.integration, pytest.mark.anyio]

EXAMPLE, _ = load_example()

PATCH2 = {
    "entities": [
        {"ref": "e1", "type": "meter_cabinet", "label": "Meter cabinet", "observation_ids": ["photo-02#o0"]}
    ]
}


def roof_conflict(parts):
    r = refs(parts)
    return {
        "findings": [
            {
                "kind": "conflict",
                "severity": "medium",
                "title": "Roof covering contradicts the correction",
                "detail": "Clip shows corrugated sheets.",
                "item_ids": [TILE.id],
                "assertion_refs": [r["covering"]],
            }
        ]
    }


async def snapshot(client, site):
    detail = (await client.get(f"/api/v1/sites/{site.id}")).json()
    cl = (await client.get(f"/api/v1/sites/{site.id}/checklists/{detail['checklist_id']}")).json()
    return detail, {i["item_id"]: i for i in cl["items"]}


async def settle():
    await runs.wait_idle()


def calls_since(fake, n):
    return sorted(
        {c for c in fake.calls[n:] if c[0] in ("checklist", "skeptic", "vision", "entity_resolution")}
    )


async def test_correction_then_new_photo_change_only_affected_items(db, tmp_path, clips, fake_model, client):
    _, site = await build_site(db, tmp_path, clips["tiny"], photos=1)
    s = script(judge())
    s[("entity_resolution", "graph:electrical")] = [s[("entity_resolution", "graph:electrical")][0], PATCH2]
    s[("checklist", "b0.s2")] = [s[("checklist", "b0.s2")][0], roof_conflict]
    fake_model.script.update(s)
    async with get_sessionmaker()() as session:
        await runs.start_run(session, site.id)
    await settle()
    detail, before = await snapshot(client, site)

    # 1. correct Tile type → only the roof segment is reassessed; the correction is kept and attributed
    n = len(fake_model.calls)
    r = await client.post(
        f"/api/v1/sites/{site.id}/checklists/{detail['checklist_id']}/items/{TILE.id}:correct",
        json={
            "expected_revision": detail["revision"],
            "value": {"type": "Radio", "part_id": part(TILE, "Pantile")},
            "note": "Checked on site: pantiles.",
        },
    )
    assert r.status_code == 200, r.text
    assert r.json()["review_state"] == "corrected" and r.json()["source_kind"] == "human"
    await settle()
    assert calls_since(fake_model, n) == [("checklist", "b0.s2"), ("skeptic", "b0.s2")]
    detail, after = await snapshot(client, site)
    changed = {i for i in before if before[i] != after[i]}
    roof_items = {i.id for i in EXAMPLE.blocks[0].segments[2].items}
    assert TILE.id in changed and changed <= roof_items
    # the clip contradicts the correction → review reopens, the human value is kept
    assert after[TILE.id]["review_state"] == "reopened" and after[TILE.id]["status"] == "conflict"
    assert after[TILE.id]["value"]["part_id"] == part(TILE, "Pantile")

    # 2. a new photo of the meter cabinet → only segments touching the meter cabinet are reassessed
    fake_model.script[("vision", "photo-02")] = [
        batch("photo-02", photo_obs("fuses", "screw-in", "meter_cabinet"))
    ]
    async with get_sessionmaker()() as session:
        await evidence.ingest_file(
            session,
            site.id,
            _chunks(PHOTOS[1].read_bytes()),
            filename="x.jpeg",
            actor="professional",
            user_id=None,
        )
        await session.commit()
    n = len(fake_model.calls)
    before = after
    assert (await client.post(f"/api/v1/sites/{site.id}/runs")).json()["mode"] == "incremental"
    await settle()
    segments = {k for t, k in calls_since(fake_model, n) if t == "checklist"}
    assert segments == {
        "b0.s3",
        "b2.s0",
        "b3.s0",
    }  # meter cabinet: its segment + the two grid-registration ones
    _, after = await snapshot(client, site)
    untouched = {
        i.id
        for b in (0, 1)
        for s in EXAMPLE.blocks[b].segments
        if s.name != "PV: Meter cabinet"
        for i in s.items
    }
    assert all(before[i] == after[i] for i in untouched)
    assert after[REPLACEMENT.id]["review_state"] == "unreviewed"


async def _chunks(data):
    yield data


async def test_review_commands_and_stale_revision(db, tmp_path, clips, fake_model, client):
    _, site = await build_site(db, tmp_path, clips["tiny"], photos=1)
    fake_model.script.update(script(judge()))
    async with get_sessionmaker()() as session:
        await runs.start_run(session, site.id)
    await settle()
    detail, items = await snapshot(client, site)
    base = f"/api/v1/sites/{site.id}/checklists/{detail['checklist_id']}/items"

    stale = await client.post(
        f"{base}/{REPLACEMENT.id}:accept", json={"expected_revision": detail["revision"] - 1}
    )
    assert stale.status_code == 409 and stale.json()["error"]["code"] == "stale_revision"

    ok = await client.post(f"{base}/{REPLACEMENT.id}:accept", json={"expected_revision": detail["revision"]})
    assert (
        ok.status_code == 200 and ok.json()["review_state"] == "accepted" and ok.json()["status"] == "filled"
    )

    detail, _ = await snapshot(client, site)
    rej = await client.post(
        f"{base}/{TILE.id}:reject", json={"expected_revision": detail["revision"], "note": "No."}
    )
    assert rej.json()["status"] == "missing" and rej.json()["value"] is None

    detail, _ = await snapshot(client, site)
    bad = await client.post(
        f"{base}/{TILE.id}:correct",
        json={"expected_revision": detail["revision"], "value": {"type": "Radio", "part_id": "invented"}},
    )
    assert bad.status_code == 422

    findings = (await client.get(f"/api/v1/sites/{site.id}/findings")).json()
    detail, _ = await snapshot(client, site)
    dismissed = await client.post(
        f"/api/v1/sites/{site.id}/findings/{findings[0]['id']}:dismiss",
        json={"expected_revision": detail["revision"], "note": "Checked: steel board."},
    )
    assert dismissed.json()["state"] == "dismissed"

    # a full re-run keeps every human decision
    async with get_sessionmaker()() as session:
        await runs.start_run(session, site.id, mode="initial")
    await settle()
    _, items = await snapshot(client, site)
    assert items[REPLACEMENT.id]["review_state"] == "accepted"
    assert (
        items[TILE.id]["review_state"] == "rejected" and items[TILE.id]["value"] is None
    )  # same value not re-proposed
    findings = (await client.get(f"/api/v1/sites/{site.id}/findings")).json()
    assert {x["state"] for x in findings} == {"open", "dismissed"}


async def test_failed_segment_is_retried_by_the_next_run(db, tmp_path, clips, fake_model, client):
    """D32: a timed-out segment is re-analysed by the next run; nothing else is called or changed."""
    _, site = await build_site(db, tmp_path, clips["tiny"], photos=1)
    sid = site.id
    s = script(judge())
    s[("checklist", "b0.s2")] = [ModelUnavailable("timeout"), s[("checklist", "b0.s2")][0]]
    fake_model.script.update(s)
    async with get_sessionmaker()() as session:
        first = await runs.start_run(session, sid)
    await settle()
    run = (await client.get(f"/api/v1/sites/{sid}/runs/{first.id}")).json()
    assert run["status"] == "partial"
    _, before = await snapshot(client, site)

    n = len(fake_model.calls)
    second = (await client.post(f"/api/v1/sites/{sid}/runs")).json()
    assert second["mode"] == "incremental"
    await settle()
    assert {k for t, k in calls_since(fake_model, n) if t == "checklist"} == {"b0.s2"}
    assert (await client.get(f"/api/v1/sites/{sid}/runs/{second['id']}")).json()["status"] == "completed"
    _, after = await snapshot(client, site)
    roof = {i.id for i in EXAMPLE.blocks[0].segments[2].items}
    assert {i for i in before if before[i] != after[i]} <= roof
    assert after[TILE.id]["status"] != before[TILE.id]["status"]
