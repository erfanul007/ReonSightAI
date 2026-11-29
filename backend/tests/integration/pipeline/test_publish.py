import pytest
from sqlalchemy import select

from reonsight.db import models
from reonsight.db.session import get_sessionmaker
from reonsight.integrations.model import ModelUnavailable
from reonsight.runs import service as runs
from tests.integration.factories import parse_sse

from .helpers import batch, build_site, photo_obs
from .test_analysis import (
    CABINET_PHOTOS,
    GRAPH,
    REPLACEMENT,
    ROOF_VIDEO,
    TILE,
    meter_segment,
    part,
    roof_segment,
)

pytestmark = [pytest.mark.integration, pytest.mark.anyio]


def judge(**by_item_judgment):
    """Skeptic fake: judgment per proposal, chosen by the claim's item title or finding title."""

    def respond(parts):
        text = parts[0].text
        out = []
        for line in text.splitlines()[1:-1]:
            claim = eval(line)  # noqa: S307 — our own repr of a dict, in a test
            name = claim.get("item") or claim.get("finding")
            out.append(
                {
                    "proposal_id": claim["proposal_id"],
                    "judgment": by_item_judgment.get(name, "supported"),
                    "reason": "checked",
                }
            )
        return {"judgments": out}

    return respond


def script(skeptic_meter, skeptic_roof=None):
    return {
        ("vision", "photo-01"): [
            batch("photo-01", photo_obs("meter cabinet", "wood", "meter_cabinet", attribute="board_material"))
        ],
        ("transcript", "transcript-01#0-4"): [batch("transcript-01")],
        **{k: [v] for k, v in (ROOF_VIDEO | GRAPH).items()},
        ("checklist", "b0.s3"): [meter_segment],
        ("checklist", "b0.s2"): [roof_segment],
        ("skeptic", "b0.s3"): [skeptic_meter],
        ("skeptic", "b0.s2"): [skeptic_roof or judge()],
    }


async def run(site):
    async with get_sessionmaker()() as session:
        r = await runs.start_run(session, site.id)
    await runs.wait_idle()
    async with get_sessionmaker()() as session:
        return await session.get(models.AnalysisRun, r.id)


async def view(client, site):
    detail = (await client.get(f"/api/v1/sites/{site.id}")).json()
    checklist = (await client.get(f"/api/v1/sites/{site.id}/checklists/{detail['checklist_id']}")).json()
    return detail, {i["item_id"]: i for i in checklist["items"]}, checklist


async def test_v1_like_run_publishes_supported_answers_flags_and_events(
    db, tmp_path, clips, fake_model, client
):
    _, site = await build_site(db, tmp_path, clips["tiny"], photos=1)
    fake_model.script.update(script(judge()))
    r = await run(site)
    assert r.status == "completed", r.error
    detail, items, checklist = await view(client, site)

    replacement = items[REPLACEMENT.id]
    assert replacement["status"] == "needs_human"
    assert replacement["value"] == {"type": "Radio", "part_id": part(REPLACEMENT, "Not sure")}
    assert replacement["evidence"][0]["source_id"] == "photo-01"
    assert replacement["confidence_label"] == "medium" and replacement["updated_by"] == "ai"
    assert items[CABINET_PHOTOS.id]["status"] == "filled"
    assert (
        items[TILE.id]["value"]["part_id"] == part(TILE, "Other")
        and items[TILE.id]["status"] == "needs_human"
    )

    findings = (await client.get(f"/api/v1/sites/{site.id}/findings")).json()
    assert {x["title"] for x in findings} == {
        "Meter cabinet replacement likely",
        "Possible asbestos-containing fibre cement",
    }
    assert all(x["blocks_readiness"] for x in findings)
    assert checklist["readiness"]["ready"] is False
    assert set(checklist["readiness"]["blocking_finding_ids"]) == {x["id"] for x in findings}

    clar = (await client.get(f"/api/v1/sites/{site.id}/clarifications")).json()
    assert [c["question"] for c in clar] == ["Is there a second meter?"]

    kinds = [
        e["event"] for e in parse_sse((await client.get(f"/api/v1/sites/{site.id}/events?follow=false")).text)
    ]
    assert kinds[0] == "analysis.started" and kinds[-1] == "analysis.completed"
    assert {"evidence.processed", "answer.published", "finding.proposed", "clarification.required"} <= set(
        kinds
    )
    # D45: every stage is announced as it starts, in pipeline order
    stages = [
        e["data"]["payload"]["stage"]
        for e in parse_sse((await client.get(f"/api/v1/sites/{site.id}/events?follow=false")).text)
        if e["event"] == "stage.started"
    ]
    assert stages == ["extracting", "linking", "analysing", "verifying", "publishing"]
    assert detail["revision"] > 0


async def test_unreviewed_and_rejected_proposals_are_never_filled(db, tmp_path, clips, fake_model, client):
    _, site = await build_site(db, tmp_path, clips["tiny"], photos=1)
    s = script(
        judge(
            **{
                "Photos of the meter cabinet": "incorrect_association",
                "Meter cabinet replacement likely": "contradicted",
            }
        )
    )
    s[("skeptic", "b0.s2")] = [ModelUnavailable("review down")]
    fake_model.script.update(s)
    r = await run(site)
    assert r.status == "partial" and "review b0.s2" in r.error
    _, items, _ = await view(client, site)
    assert items[CABINET_PHOTOS.id]["status"] == "missing" and items[CABINET_PHOTOS.id]["value"] is None
    # roof review failed: nothing there may be filled
    assert items[TILE.id]["status"] != "filled"
    roof_photos = next(
        i
        for i in items.values()
        if i["item_type"] == "Image" and i["evidence"] and i["evidence"][0]["source_id"] == "video-01@1s"
    )
    assert roof_photos["status"] != "filled"
    findings = (await client.get(f"/api/v1/sites/{site.id}/findings")).json()
    assert [x["title"] for x in findings] == [
        "Possible asbestos-containing fibre cement"
    ]  # contradicted dropped


async def test_publish_is_rejected_when_the_revision_moved(db, tmp_path, fake_model, monkeypatch):
    _, site = await build_site(db, tmp_path, photos=1)
    fake_model.script.update(
        {
            ("vision", "photo-01"): [batch("photo-01")],
            ("transcript", "transcript-01#0-4"): [batch("transcript-01")],
        }
    )
    from reonsight.pipeline import graph
    from reonsight.sites.service import bump_revision

    original = graph.verify

    async def verify_then_upload(state, config):  # new evidence arrives while the run is verifying
        out = await original(state, config)
        if not getattr(verify_then_upload, "done", False):
            verify_then_upload.done = True
            async with get_sessionmaker()() as session, session.begin():
                await bump_revision(session, site.id, input_changed=True)
        return out

    monkeypatch.setattr(graph, "verify", verify_then_upload)
    graph.compiled.cache_clear()
    try:
        await run(site)
    finally:
        graph.compiled.cache_clear()
    statuses = [
        s
        for (s,) in (
            await db.execute(select(models.AnalysisRun.status).order_by(models.AnalysisRun.created_at))
        ).all()
    ]
    assert statuses == ["stale", "completed"]
