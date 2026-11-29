import asyncio

import pytest
from sqlalchemy import select, update

from reonsight.checklists import service as checklists
from reonsight.db import models
from reonsight.db.session import get_sessionmaker
from reonsight.pipeline import graph
from reonsight.pipeline.context import RunResult
from reonsight.runs import events
from reonsight.runs import service as runs

from . import factories as f
from .factories import parse_sse

pytestmark = [pytest.mark.integration, pytest.mark.anyio]


@pytest.fixture
async def setup(db, fake_model):
    user = await f.user(db)
    site = await f.site(db, user)
    await checklists.instantiate(db, site.id, None)
    await db.commit()
    client = f.new_client()
    yield {"client": client, "site": site, "db": db}
    await runs.wait_idle()
    await client.aclose()


async def run_statuses(db, site_id):
    rows = await db.scalars(
        select(models.AnalysisRun)
        .where(models.AnalysisRun.site_id == site_id)
        .order_by(models.AnalysisRun.created_at)
    )
    return [(r.input_revision, r.status) for r in rows]


async def test_run_emits_started_and_completed_over_sse(setup):
    client, site = setup["client"], setup["site"]
    r = await client.post(f"/api/v1/sites/{site.id}/runs")
    assert r.status_code == 202 and r.json()["status"] == "queued"
    await runs.wait_idle()
    run = (await client.get(f"/api/v1/sites/{site.id}/runs/{r.json()['id']}")).json()
    assert run["status"] == "completed" and run["model"] == "fake-model"

    stream = await client.get(f"/api/v1/sites/{site.id}/events?follow=false")
    assert stream.headers["content-type"].startswith("text/event-stream")
    received = parse_sse(stream.text)
    # stage.started events (D45) sit between the two; their order is asserted in test_publish
    assert [e["event"] for e in received if e["event"] != "stage.started"] == [
        "analysis.started",
        "analysis.completed",
    ]
    assert received[0]["data"]["run_id"] == run["id"]

    replay = await client.get(
        f"/api/v1/sites/{site.id}/events?follow=false", headers={"last-event-id": str(received[0]["id"])}
    )
    assert [e["event"] for e in parse_sse(replay.text)][-1] == "analysis.completed"


async def test_run_without_checklist_is_rejected(db, fake_model):
    user = await f.user(db)
    site = await f.site(db, user)
    async with f.new_client() as client:
        r = await client.post(f"/api/v1/sites/{site.id}/runs")
    assert r.status_code == 409 and r.json()["error"]["code"] == "run_rejected"


async def test_runs_on_one_site_are_serialised(setup, monkeypatch):
    active, peak = 0, 0

    async def slow(ctx):
        nonlocal active, peak
        active += 1
        peak = max(peak, active)
        await asyncio.sleep(0.05)
        active -= 1
        return RunResult(outcome="completed")

    monkeypatch.setattr(graph, "run_pipeline", slow)
    site = setup["site"]
    for _ in range(3):
        assert (await setup["client"].post(f"/api/v1/sites/{site.id}/runs")).status_code == 202
    await runs.wait_idle()
    assert peak == 1
    assert [s for _, s in await run_statuses(setup["db"], site.id)] == ["completed"] * 3


async def test_stale_publish_hands_over_to_a_run_for_the_latest_revision(setup, monkeypatch):
    site, db = setup["site"], setup["db"]
    calls = []

    async def pipeline(ctx):
        calls.append(ctx.input_revision)
        if len(calls) == 1:  # evidence arrived while running → publish guard says stale
            async with get_sessionmaker()() as other, other.begin():
                await other.execute(update(models.Site).values(input_revision=models.Site.input_revision + 1))
            return RunResult(outcome="stale")
        return RunResult(outcome="completed")

    monkeypatch.setattr(graph, "run_pipeline", pipeline)
    await setup["client"].post(f"/api/v1/sites/{site.id}/runs")
    await runs.wait_idle()
    await db.rollback()
    assert await run_statuses(db, site.id) == [(0, "stale"), (1, "completed")]
    assert calls == [0, 1]


async def test_failed_pipeline_is_recorded_and_emitted(setup, monkeypatch):
    async def boom(ctx):
        raise RuntimeError("provider down")

    monkeypatch.setattr(graph, "run_pipeline", boom)
    site = setup["site"]
    await setup["client"].post(f"/api/v1/sites/{site.id}/runs")
    await runs.wait_idle()
    stream = await setup["client"].get(f"/api/v1/sites/{site.id}/events?follow=false")
    last = parse_sse(stream.text)[-1]
    assert last["event"] == "analysis.failed" and "provider down" in last["data"]["payload"]["error"]


async def test_startup_marks_unfinished_runs_interrupted(setup):
    db, site = setup["db"], setup["site"]
    db.add(models.AnalysisRun(site_id=site.id, input_revision=0, mode="initial", status="running"))
    await db.commit()
    assert await runs.mark_interrupted() == 1
    assert await run_statuses(db, site.id) == [(0, "interrupted")]


async def test_homeowner_stream_only_carries_homeowner_events(setup):
    site = setup["site"]
    await events.emit(site.id, None, 0, "clarification.required", {"x": 1}, audience="homeowner")
    await events.emit(site.id, None, 0, "finding.proposed", {"secret": 1})
    home = await f.homeowner_client(setup["client"], site.id)
    try:
        stream = await home.get(f"/api/v1/sites/{site.id}/events?follow=false")
    finally:
        await home.aclose()
    assert [e["event"] for e in parse_sse(stream.text)] == ["clarification.required"]


async def test_follow_stream_wakes_on_new_event(setup):
    site = setup["site"]
    received = []

    async def consume():
        async for row in events.stream(site.id, "professional", 0, keepalive=5):
            if row is not None:
                received.append(row.kind)
                return

    task = asyncio.create_task(consume())
    await asyncio.sleep(0.05)
    await events.emit(site.id, None, 0, "evidence.processed", {})
    await asyncio.wait_for(task, 2)
    assert received == ["evidence.processed"]
