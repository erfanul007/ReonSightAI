"""D09 / E04 at API level: blocking findings refuse approval; the export is template + manifest; the
approved snapshot is immutable and later changes show as a diff."""

from uuid import UUID

import pytest
from pydantic import TypeAdapter

from reonsight.checklists.model import load_checklist
from reonsight.checklists.validation import validate_answer
from reonsight.checklists.values import AnswerValue
from reonsight.db.session import get_sessionmaker
from reonsight.runs import service as runs

from . import factories as f
from .pipeline.helpers import build_site
from .pipeline.test_analysis import CABINET_PHOTOS, REPLACEMENT, part
from .pipeline.test_publish import judge, script

pytestmark = [pytest.mark.integration, pytest.mark.anyio]


async def test_blocked_then_approved_export_and_immutable_snapshot(db, tmp_path, clips, fake_model, client):
    _, site = await build_site(db, tmp_path, clips["tiny"], photos=1)
    fake_model.script.update(script(judge()))
    async with get_sessionmaker()() as session:
        await runs.start_run(session, site.id)
    await runs.wait_idle()
    await f.login(client)
    base = f"/api/v1/sites/{site.id}"

    detail = (await client.get(base)).json()
    blocked = await client.post(f"{base}/handovers", json={"expected_revision": detail["revision"]})
    assert blocked.status_code == 409 and blocked.json()["error"]["code"] == "handover_blocked"
    assert len(blocked.json()["error"]["details"]["finding_ids"]) == 2

    for finding in (await client.get(f"{base}/findings")).json():
        detail = (await client.get(base)).json()
        accepted = await client.post(
            f"{base}/findings/{finding['id']}:accept", json={"expected_revision": detail["revision"]}
        )
        assert accepted.status_code == 200
    detail = (await client.get(base)).json()
    still = await client.post(f"{base}/handovers", json={"expected_revision": detail["revision"]})
    assert still.status_code == 409  # accepted = confirmed, not resolved

    for finding in (await client.get(f"{base}/findings")).json():
        detail = (await client.get(base)).json()
        await client.post(
            f"{base}/findings/{finding['id']}:dismiss",
            json={"expected_revision": detail["revision"], "note": "Resolved on site."},
        )
    detail = (await client.get(base)).json()
    approved = await client.post(
        f"{base}/handovers", json={"expected_revision": detail["revision"], "note": "OK"}
    )
    assert approved.status_code == 201, approved.text
    hid = approved.json()["id"]

    export = (await client.get(f"{base}/handovers/{hid}/export")).json()
    checklist = load_checklist(export["template"])
    adapter = TypeAdapter(AnswerValue)
    evidence_kinds = {UUID(e["id"]): e["kind"] for e in export["manifest"]["evidence"]}
    for item_id, value in export["answers"].items():
        validate_answer(checklist.item(item_id), adapter.validate_python(value), evidence_kinds)
    assert CABINET_PHOTOS.id in export["answers"]  # filled after review
    assert REPLACEMENT.id not in export["answers"]  # needs_human: manifest only
    manifest_items = {i["item_id"]: i for i in export["manifest"]["items"]}
    assert manifest_items[REPLACEMENT.id]["status"] == "needs_human"
    assert export["changed_since_approval"] == []

    # a later correction does not touch the snapshot; it shows as a diff
    detail = (await client.get(base)).json()
    r = await client.post(
        f"{base}/checklists/{detail['checklist_id']}/items/{REPLACEMENT.id}:correct",
        json={
            "expected_revision": detail["revision"],
            "value": {"type": "Radio", "part_id": part(REPLACEMENT, "Yes")},
        },
    )
    assert r.status_code == 200
    await runs.wait_idle()
    later = (await client.get(f"{base}/handovers/{hid}/export")).json()
    assert later["answers"] == export["answers"] and later["manifest"] == export["manifest"]
    assert later["changed_since_approval"] == [REPLACEMENT.id]


async def test_approve_without_checklist_is_a_clear_409(db, client):
    user = await f.user(db)
    site = await f.site(db, user)
    await f.login(client)
    r = await client.post(f"/api/v1/sites/{site.id}/handovers", json={"expected_revision": 0})
    assert r.status_code == 409 and r.json()["error"]["code"] == "no_checklist"
