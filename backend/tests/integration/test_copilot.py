"""FR-24: the copilot answers from published state with cited evidence and checked UI actions."""

import json

import pytest

from reonsight.db import models
from reonsight.db.session import get_sessionmaker
from reonsight.runs import service as runs

from . import factories as f
from .pipeline.helpers import build_site
from .pipeline.test_publish import judge, script

pytestmark = [pytest.mark.integration, pytest.mark.anyio]


def answer_from_context(parts):
    state = json.loads(parts[0].text.split("\n", 1)[1])
    cited = next(i for i in state["checklist"] if i.get("sources"))
    return {
        "answer": f"{cited['title']}: see the evidence.",
        "citations": [cited["sources"][0], "photo-99"],
        "actions": [
            {"type": "focus_item", "item_id": cited["item_id"]},
            {"type": "focus_item", "item_id": "invented"},
        ],
        "suggestions": ["What should I check next?"],
    }


async def test_copilot_cites_published_evidence_and_caches(db, tmp_path, clips, fake_model, client):
    _, site = await build_site(db, tmp_path, clips["tiny"], photos=1)
    fake_model.script.update(script(judge()))
    async with get_sessionmaker()() as session:
        await runs.start_run(session, site.id)
    await runs.wait_idle()
    fake_model.fallback["copilot"] = answer_from_context

    url = f"/api/v1/sites/{site.id}/copilot"
    r = await client.post(url, json={"question": "Is the meter cabinet OK?"})
    assert r.status_code == 200, r.text
    body = r.json()
    assert len(body["citations"]) == 1 and body["citations"][0]["evidence_id"]
    assert [a["type"] for a in body["actions"]] == ["focus_item"]
    assert body["suggestions"] == ["What should I check next?"]

    n = fake_model.count("copilot")
    assert (await client.post(url, json={"question": "is the meter cabinet ok? "})).json() == body
    assert fake_model.count("copilot") == n  # same question, same state → no call


async def test_copilot_is_professional_only(db):
    pro = await f.user(db)
    a = await f.site(db, pro, "A")
    b = await f.site(db, pro, "B")
    async with f.new_client() as pro_client:
        home = await f.homeowner_client(pro_client, a.id)
        assert (await home.post(f"/api/v1/sites/{a.id}/copilot", json={"question": "hi"})).status_code == 403
        assert (await home.post(f"/api/v1/sites/{b.id}/copilot", json={"question": "hi"})).status_code == 404
        await home.aclose()


async def test_copilot_stream_reports_thinking_topics_then_the_reply(db, tmp_path, clips, fake_model, client):
    _, site = await build_site(db, tmp_path, clips["tiny"], photos=1)
    fake_model.script.update(script(judge()))
    async with get_sessionmaker()() as session:
        await runs.start_run(session, site.id)
    await runs.wait_idle()
    fake_model.fallback["copilot"] = answer_from_context
    fake_model.thoughts = ["Reading the meter cabinet", "Checking the sources"]

    url = f"/api/v1/sites/{site.id}/copilot/stream"
    r = await client.post(url, json={"question": "Is the meter cabinet OK?"})
    assert r.status_code == 200, r.text
    lines = [json.loads(line) for line in r.text.splitlines()]
    assert lines[:2] == [
        {"type": "thinking", "topic": "Reading the meter cabinet"},
        {"type": "thinking", "topic": "Checking the sources"},
    ]
    assert lines[2]["type"] == "reply" and len(lines) == 3
    assert (
        lines[2]["reply"]
        == (await client.post(url[:-7], json={"question": "Is the meter cabinet OK?"})).json()
    )

    again = [
        json.loads(line)
        for line in (await client.post(url, json={"question": "Is the meter cabinet OK?"})).text.splitlines()
    ]
    assert [line["type"] for line in again] == ["reply"]  # cached: nothing to think about


async def test_copilot_stream_ends_with_the_error_when_the_model_fails(db, fake_model, client):
    from reonsight.checklists import service as checklists
    from reonsight.integrations.model import ModelUnavailable

    site = await f.site(db, await f.user(db))
    await checklists.instantiate(db, site.id, None)
    await db.commit()
    fake_model.fallback["copilot"] = ModelUnavailable("copilot: 503")
    r = await client.post(f"/api/v1/sites/{site.id}/copilot/stream", json={"question": "Anything?"})
    assert r.status_code == 200
    assert json.loads(r.text.splitlines()[-1])["code"] == "model_unavailable"


async def test_copilot_sees_the_whole_site_state_however_large(db, fake_model, client):
    """D47: no cut. A long note used to push findings and components out of the context."""
    from reonsight.checklists import service as checklists
    from reonsight.pipeline.stages import copilot

    site = await f.site(db, await f.user(db))
    await checklists.instantiate(db, site.id, None)
    db.add_all(
        models.Finding(
            site_id=site.id,
            kind="risk",
            severity="high",
            title=f"Finding {n}",
            detail="x" * 2000,
            source_kind="inferred",
            fingerprint=f"k{n}",
        )
        for n in range(60)
    )
    await db.commit()
    ctx = await copilot.build_context(db, site.id)
    assert len(ctx.body) > 120_000 and len(json.loads(ctx.body)["open_findings"]) == 60
