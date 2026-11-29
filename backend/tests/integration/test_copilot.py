"""FR-24: the copilot answers from published state with cited evidence and checked UI actions."""

import json

import pytest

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
