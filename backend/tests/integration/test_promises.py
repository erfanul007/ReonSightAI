"""Promise ledger end to end (spec 2026-11-29-promise-ledger): waiting before analysis, missing after it, kept
once a slot holds the photo; findings follow; homeowner requests are safe and asked once."""

from pathlib import Path

import pytest
from sqlalchemy import select

from reonsight.checklists import service as checklists
from reonsight.checklists.model import ImageItem, load_example
from reonsight.db import models
from reonsight.db.session import get_sessionmaker
from reonsight.evidence import service as evidence
from reonsight.promises import ledger
from reonsight.runs import service as runs
from tests.conftest import PHOTOS

from . import factories as f

pytestmark = [pytest.mark.integration, pytest.mark.anyio]

V3 = Path(__file__).resolve().parents[3] / "evaluation/fixtures/V3/inputs/transcript.json"
EXAMPLE, _ = load_example()
CONNECTION_BOX = next(
    i for i in EXAMPLE.items() if isinstance(i, ImageItem) and "service connection" in i.title
)
HEATING = next(i for i in EXAMPLE.items() if isinstance(i, ImageItem) and "current heating" in i.title)


async def _chunks(data: bytes):
    yield data


async def v3_site(db):
    user = await f.user(db)
    site = await f.site(db, user)
    await checklists.instantiate(db, site.id, None)
    await db.commit()
    async with get_sessionmaker()() as session:
        for path in [PHOTOS[0], V3]:
            await evidence.ingest_file(
                session,
                site.id,
                _chunks(path.read_bytes()),
                filename=path.name,
                actor="professional",
                user_id=None,
            )
        await session.commit()
    return site


def by_rule(body):
    return {p["rule"]: p for p in body["promises"]}


async def ledger_json(client, site):
    r = await client.get(f"/api/v1/sites/{site.id}/promises")
    assert r.status_code == 200, r.text
    return r.json()


async def revision(client, site):
    return (await client.get(f"/api/v1/sites/{site.id}")).json()["revision"]


async def test_before_analysis_every_promise_waits_and_readings_are_listed(db, client):
    site = await v3_site(db)
    body = await ledger_json(client, site)
    assert body["consultant_speaker"] == "Speaker 1" and body["analysed"] is False
    assert body["counts"] == {"promised": 10, "kept": 0, "missing": 0, "waiting": 9, "noted": 1}
    box = by_rule(body)["connection_box"]
    assert (
        box["quote"] == "And the house connection box, the grey one below. I'll take a picture of that too."
    )
    assert box["source_id"] == "transcript-01" and box["segment"] == 130 and box["id"] == "transcript-01-s130"
    assert box["item_ids"] == [CONNECTION_BOX.id] and box["homeowner_safe"] is True
    assert by_rule(body)["manifold"]["status"] == "noted" and by_rule(body)["manifold"]["item_ids"] == []
    cabinet = by_rule(body)["meter_cabinet"]
    assert cabinet["homeowner_safe"] is False and cabinet["request_question"] is None
    meter = body["readings"][0]
    assert (meter["kind"], meter["value"], meter["check"]) == (
        "meter_number",
        "1ITR0057214869",
        "not_in_checklist",
    )
    assert body["readings"][1]["value"] == "48213" and body["readings"][1]["unit"] == "kWh"


async def test_request_is_safe_asked_once_and_reaches_the_homeowner(db, client):
    site = await v3_site(db)
    body = await ledger_json(client, site)
    base = f"/api/v1/sites/{site.id}/promises"
    cabinet = by_rule(body)["meter_cabinet"]["id"]
    r = await client.post(
        f"{base}/{cabinet}:request", json={"expected_revision": await revision(client, site)}
    )
    assert r.status_code == 422 and r.json()["error"]["code"] == "unsafe_request"
    stale = await client.post(f"{base}/transcript-01-s130:request", json={"expected_revision": -1})
    assert stale.status_code == 409
    r = await client.post(
        f"{base}/transcript-01-s130:request", json={"expected_revision": await revision(client, site)}
    )
    assert r.status_code == 201, r.text
    q = r.json()
    assert q["kind"] == "request_photo" and q["target_role"] == "homeowner"
    assert q["item_ids"] == [CONNECTION_BOX.id] and "closed" in q["question"]
    again = await client.post(
        f"{base}/transcript-01-s130:request", json={"expected_revision": await revision(client, site)}
    )
    assert again.status_code == 409 and again.json()["error"]["code"] == "already_requested"
    assert by_rule(await ledger_json(client, site))["connection_box"]["clarification_id"] == q["id"]
    homeowner = await f.homeowner_client(client, site.id)
    asked = (await homeowner.get(f"/api/v1/sites/{site.id}/clarifications")).json()
    assert [c["id"] for c in asked] == [q["id"]]
    assert (await homeowner.get(f"/api/v1/sites/{site.id}/promises")).status_code == 403
    # the homeowner sends the photo: the ledger shows it next to the promise for the professional to review
    upload = await homeowner.post(
        f"/api/v1/sites/{site.id}/evidence",
        data={"clarification_id": q["id"]},
        files={"file": ("box.jpeg", PHOTOS[1].read_bytes())},
    )
    assert upload.status_code == 201, upload.text
    answered = await homeowner.post(
        f"/api/v1/sites/{site.id}/clarifications/{q['id']}/response",
        json={"evidence_ids": [upload.json()["id"]]},
    )
    assert answered.status_code == 200, answered.text
    await homeowner.aclose()
    await runs.wait_idle()  # the response queues a run; without a model it fails and the ledger is unaffected
    box = by_rule(await ledger_json(client, site))["connection_box"]
    assert box["request_state"] == "answered"
    assert box["homeowner_evidence"] == [{"evidence_id": upload.json()["id"], "source_id": "photo-02"}]
    missing = await client.post(f"{base}/transcript-01-s999:request", json={"expected_revision": 0})
    assert missing.status_code in (404, 409)


async def test_analysis_turns_empty_promises_into_findings_and_a_kept_photo_withdraws_one(
    db, client, fake_model
):
    site = await v3_site(db)
    fake_model.script[("vision", "photo-01")] = [{"source_id": "photo-01", "observations": []}]
    fake_model.fallback["transcript"] = {"source_id": "transcript-01", "observations": []}
    async with get_sessionmaker()() as session:
        await runs.start_run(session, site.id)
    await runs.wait_idle()
    run = await db.scalar(select(models.AnalysisRun).where(models.AnalysisRun.site_id == site.id))
    assert run.status in ("completed", "partial"), run.error

    body = await ledger_json(client, site)
    assert body["analysed"] is True
    assert body["counts"]["missing"] == 9 and body["counts"]["waiting"] == 0
    findings = (await client.get(f"/api/v1/sites/{site.id}/findings")).json()
    promised = {
        x["title"]: x for x in findings if x["kind"] == "missing" and x["title"].startswith("Promised")
    }
    box = promised["Promised on site, not in the visit: service connection box, closed"]
    assert box["severity"] == "medium" and box["blocks_readiness"] is False and box["established"] is True
    assert box["item_ids"] == [CONNECTION_BOX.id] and box["source_kind"] == "reported"
    assert box["evidence"][0]["locator"] == {
        "type": "transcript_segment",
        "segment": 130,
        "quote": "And the house connection box, the grey one below. I'll take a picture of that too.",
    }
    assert "12:52" in box["detail"]
    assert by_rule(body)["connection_box"]["finding_id"] == box["id"]
    cabinet = next(x for x in promised.values() if "meter cabinet" in x["title"])
    assert "Only a professional" in cabinet["next_action"]
    detail = (await client.get(f"/api/v1/sites/{site.id}")).json()
    assert box["id"] not in detail["readiness"]["blocking_finding_ids"]  # D24: never blocks by itself

    # a professional puts the heating photo in its slot → kept, with the photo as evidence; finding withdrawn
    photo = await db.scalar(
        select(models.Evidence).where(models.Evidence.site_id == site.id, models.Evidence.kind == "photo")
    )
    answer = await db.scalar(
        select(models.ItemAnswer).where(
            models.ItemAnswer.site_id == site.id, models.ItemAnswer.item_id == HEATING.id
        )
    )
    answer.value = {"type": "Image", "slots": {HEATING.parts[0].id: [str(photo.id)]}}
    answer.status, answer.review_state, answer.source_kind = "filled", "corrected", "human"
    await db.commit()
    heating = by_rule(await ledger_json(client, site))["heating"]
    assert heating["status"] == "kept" and heating["kept_evidence"] == [
        {"evidence_id": str(photo.id), "source_id": "photo-01"}
    ]
    assert heating["homeowner_safe"] is False  # nothing to ask for any more

    # a professional dismisses the connection-box finding; a new initial run keeps that decision
    dismissed = await client.post(
        f"/api/v1/sites/{site.id}/findings/{box['id']}:dismiss",
        json={"expected_revision": await revision(client, site), "note": "Box photo comes by e-mail."},
    )
    assert dismissed.status_code == 200, dismissed.text
    async with get_sessionmaker()() as session:
        await runs.start_run(session, site.id, mode="initial")
    await runs.wait_idle()
    after = {x["title"]: x for x in (await client.get(f"/api/v1/sites/{site.id}/findings")).json()}
    assert after[box["title"]]["state"] == "dismissed" and after[box["title"]]["id"] == box["id"]
    assert not any("current heating" in t for t in after)  # kept → withdrawn
    assert after[cabinet["title"]]["id"] == cabinet["id"]  # still open, same row across runs


async def test_sync_is_idempotent(db, client):
    site = await v3_site(db)
    async with get_sessionmaker()() as session, session.begin():
        first = await ledger.sync_findings(session, site.id, None, 0)
    async with get_sessionmaker()() as session, session.begin():
        second = await ledger.sync_findings(session, site.id, None, 0)
    assert first == 9 and second == 0


async def test_a_transcript_before_any_checklist_lists_promises_as_noted(db, client):
    user = await f.user(db)
    site = await f.site(db, user)
    await db.commit()
    async with get_sessionmaker()() as session:
        await evidence.ingest_file(
            session, site.id, _chunks(V3.read_bytes()), filename=V3.name, actor="professional", user_id=None
        )
        await session.commit()
    body = await ledger_json(client, site)
    assert body["counts"]["promised"] > 0 and body["counts"]["noted"] == body["counts"]["promised"]
    assert all(r["check"] in ("info", "not_in_checklist") for r in body["readings"])
