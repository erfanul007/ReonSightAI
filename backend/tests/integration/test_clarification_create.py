"""FR-25/FR-06: professionals create typed requests; unsafe homeowner requests are refused, no side effect."""

import pytest
from sqlalchemy import func, select

from reonsight.checklists import service as checklists
from reonsight.db import models
from reonsight.runs import service as runs

from . import factories as f

pytestmark = [pytest.mark.integration, pytest.mark.anyio]


@pytest.fixture
async def world(db, fake_model):
    pro = await f.user(db)
    site = await f.site(db, pro)
    await checklists.instantiate(db, site.id, None)  # an answer starts a run, which needs a checklist
    await db.commit()
    pro_client = f.new_client()
    home = await f.homeowner_client(pro_client, site.id)
    yield site, pro_client, home
    await pro_client.aclose()
    await home.aclose()


async def revision(client, site):
    return (await client.get(f"/api/v1/sites/{site.id}")).json()["revision"]


async def test_create_measurement_answer_and_a2ui(world):
    site, pro, home = world
    base = f"/api/v1/sites/{site.id}/clarifications"
    body = {
        "kind": "measurement",
        "question": "What is the main fuse rating?",
        "unit": "A",
        "target_role": "homeowner",
    }
    r = await pro.post(base, json=body | {"expected_revision": await revision(pro, site)})
    assert r.status_code == 201, r.text
    q = r.json()
    assert q["unit"] == "A" and q["state"] == "open"

    stale = await pro.post(base, json=body | {"expected_revision": 0})
    assert stale.status_code == 409

    events = (await home.get(f"/api/v1/sites/{site.id}/events?follow=false")).text
    assert "clarification.required" in events and q["id"] in events
    listed = (await home.get(base)).json()
    assert [x["id"] for x in listed] == [q["id"]]
    ui = (await home.get(f"{base}/{q['id']}/a2ui")).json()
    assert ui[0]["createSurface"]["surfaceId"] == f"clarification-{q['id']}"

    bad = await home.post(f"{base}/{q['id']}/response", json={"text": "about thirty"})
    assert bad.status_code == 422
    ok = await home.post(f"{base}/{q['id']}/response", json={"text": "35"})
    assert ok.status_code == 200 and ok.json()["state"] == "answered"
    await runs.wait_idle()


async def test_unsafe_homeowner_request_is_refused_without_side_effect(world, db):
    site, pro, home = world
    rev = await revision(pro, site)
    r = await pro.post(
        f"/api/v1/sites/{site.id}/clarifications",
        json={
            "kind": "request_photo",
            "question": "Please open the meter cabinet and photograph the fuses",
            "target_role": "homeowner",
            "expected_revision": rev,
        },
    )
    assert r.status_code == 422 and r.json()["error"]["code"] == "unsafe_request"
    assert await db.scalar(select(func.count()).select_from(models.Clarification)) == 0
    assert await revision(pro, site) == rev
    assert (await home.post(f"/api/v1/sites/{site.id}/clarifications", json={})).status_code in (403, 422)
