"""FR-12: equipment references from read identifiers only, stored as external, surviving re-runs."""

import pytest

from reonsight.db import models
from reonsight.db.session import get_sessionmaker
from reonsight.knowledge import references
from reonsight.runs import service as runs
from tests.fakes.search import FakeSearch

from . import factories as f
from .pipeline.helpers import build_site
from .pipeline.test_publish import judge, script

pytestmark = [pytest.mark.integration, pytest.mark.anyio]


@pytest.fixture
def search(monkeypatch):
    fake = FakeSearch()
    monkeypatch.setattr(references, "search_factory", lambda: fake)
    return fake


async def entity(db, site, **identifiers):
    row = models.Entity(site_id=site.id, type="meter_cabinet", label="Cabinet", identifiers=identifiers)
    db.add(row)
    await db.commit()
    return row.id


async def test_query_from_identifiers_only_and_snippets_capped(db, client, search):
    site = await f.site(db, await f.user(db))
    eid = await entity(db, site, model="X-200", serial="S1")
    url = f"/api/v1/sites/{site.id}/entities/{eid}/references"
    r = await client.post(url)
    assert r.status_code == 200, r.text
    assert search.queries == ["meter cabinet X-200"]  # no serial, no evidence text
    rows = r.json()
    assert len(rows) == 3 and {x["source_kind"] for x in rows} == {"external"}
    assert all(len(x["snippet"]) <= 500 and x["url"].startswith("https://") for x in rows)
    assert (await client.post(url)).json() == rows  # same results are not duplicated
    assert len((await client.get(url)).json()) == 3


async def test_no_identifier_and_unconfigured(db, client, monkeypatch):
    site = await f.site(db, await f.user(db))
    bare = await entity(db, site)
    r = await client.post(f"/api/v1/sites/{site.id}/entities/{bare}/references")
    assert r.status_code == 422 and r.json()["error"]["code"] == "no_identifier"
    monkeypatch.setattr(references, "search_factory", lambda: None)
    named = await entity(db, site, manufacturer="Hager")
    r = await client.post(f"/api/v1/sites/{site.id}/entities/{named}/references")
    assert r.status_code == 503 and r.json()["error"]["code"] == "tavily_unconfigured"


async def test_references_survive_an_initial_rerun_and_leave_answers_alone(
    db, tmp_path, clips, fake_model, client, search
):
    _, site = await build_site(db, tmp_path, clips["tiny"], photos=1)
    sid = site.id
    s = script(judge())
    resolution = s[("entity_resolution", "graph:electrical")][0]
    resolution["entities"][0]["identifiers"] = [{"name": "model", "value": "X-200"}]
    fake_model.script.update(s)

    async def run():
        async with get_sessionmaker()() as session:
            await runs.start_run(session, sid, mode="initial")
        await runs.wait_idle()

    async def answers():
        detail = (await client.get(f"/api/v1/sites/{sid}")).json()
        return (await client.get(f"/api/v1/sites/{sid}/checklists/{detail['checklist_id']}")).json()["items"]

    await run()
    graph = (await client.get(f"/api/v1/sites/{sid}/graph")).json()
    cabinet = next(e for e in graph["entities"] if e["type"] == "meter_cabinet")
    before = await answers()
    assert (await client.post(f"/api/v1/sites/{sid}/entities/{cabinet['id']}/references")).status_code == 200
    assert await answers() == before

    await run()
    graph = (await client.get(f"/api/v1/sites/{sid}/graph")).json()
    rebuilt = next(e for e in graph["entities"] if e["type"] == "meter_cabinet")
    assert rebuilt["id"] != cabinet["id"] and len(rebuilt["references"]) == 3
