"""E03 at API level: an invited homeowner answers a request with a photo; it stays a report."""

import pytest
from sqlalchemy import func, select

from reonsight.checklists.model import load_example
from reonsight.collaboration import followups
from reonsight.db import models
from reonsight.db.session import get_sessionmaker
from reonsight.runs import service as runs
from tests.conftest import PHOTOS

from . import factories as f
from .pipeline.helpers import batch, build_site, photo_obs
from .pipeline.test_publish import judge

pytestmark = [pytest.mark.integration, pytest.mark.anyio]

CHECKLIST, _ = load_example()
SCB = next(i for i in CHECKLIST.items() if getattr(i, "title", "") == "Photo of the service connection box")


def ask(_parts):
    return {
        "clarifications": [
            {
                "kind": "request_photo",
                "question": "Please take a photo of the closed grey service connection box.",
                "target_role": "homeowner",
                "item_ids": [SCB.id],
            },
            {
                "kind": "professional_review",
                "question": "Confirm the main fuse rating on site.",
                "target_role": "professional",
                "item_ids": [SCB.id],
            },
        ]
    }


def assign(_parts):
    return {
        "image_assignments": [
            {
                "item_id": SCB.id,
                "part_id": SCB.parts[0].id,
                "source_ids": ["photo-02"],
                "reason": "Shows the box.",
            }
        ]
    }


async def test_homeowner_answers_a_photo_request_and_it_stays_a_report(
    db, tmp_path, fake_model, client, monkeypatch
):
    monkeypatch.setattr(
        followups, "sms_factory", lambda: None
    )  # the invite link still exists; no SMS in tests
    _, site = await build_site(db, tmp_path, photos=1)
    fake_model.script.update(
        {
            ("vision", "photo-01"): [batch("photo-01")],
            ("transcript", "transcript-01#0-4"): [batch("transcript-01")],
            # the initial run has no observations, so the only resolution call is the incremental one
            ("entity_resolution", "graph:electrical"): [
                {
                    "entities": [
                        {
                            "ref": "n1",
                            "type": "service_connection_box",
                            "label": "Service connection box",
                            "observation_ids": ["photo-02#o0"],
                        }
                    ]
                }
            ],
            ("vision", "photo-02"): [
                batch("photo-02", photo_obs("service connection box", "closed", "service_connection_box"))
            ],
            ("checklist", "b2.s0"): [ask, assign],
            ("skeptic", "b2.s0"): [judge()],
        }
    )
    async with get_sessionmaker()() as session:
        await runs.start_run(session, site.id)
    await runs.wait_idle()

    home = await f.homeowner_client(client, site.id)
    try:
        # D55: a question the run addressed to the homeowner reaches them only once a follow-up was approved
        assert (await home.get(f"/api/v1/sites/{site.id}/clarifications")).json() == []
        draft = (await client.post(f"/api/v1/sites/{site.id}/followups", json={})).json()
        sent = await client.post(
            f"/api/v1/sites/{site.id}/followups/{draft['id']}:send",
            json={"text": "Hi", "phone": "+4915112345678"},
        )
        assert sent.status_code == 200, sent.text
        requests = (await home.get(f"/api/v1/sites/{site.id}/clarifications")).json()
        assert [r["question"] for r in requests] == [
            "Please take a photo of the closed grey service connection box."
        ]
        qid = requests[0]["id"]

        upload = await home.post(
            f"/api/v1/sites/{site.id}/evidence",
            data={"clarification_id": qid},
            files={"file": ("box.jpeg", PHOTOS[1].read_bytes())},
        )
        assert upload.status_code == 201 and upload.json()["uploaded_by"] == "homeowner"
        answered = await home.post(
            f"/api/v1/sites/{site.id}/clarifications/{qid}/response",
            json={"evidence_ids": [upload.json()["id"]]},
        )
        assert answered.status_code == 200 and answered.json()["state"] == "answered"
        await runs.wait_idle()

        again = await home.post(
            f"/api/v1/sites/{site.id}/clarifications/{qid}/response", json={"unknown": True}
        )
        assert again.status_code == 409
        shown = (await home.get(f"/api/v1/sites/{site.id}/clarifications")).json()
        assert [(r["id"], r["state"]) for r in shown] == [(qid, "answered")]  # nothing else is shown

        before = await db.scalar(select(func.count()).select_from(models.Handover))
        assert (
            await home.post(f"/api/v1/sites/{site.id}/handovers", json={"expected_revision": 0})
        ).status_code == 403
        assert (await home.get(f"/api/v1/sites/{site.id}/findings")).status_code == 403
        assert await db.scalar(select(func.count()).select_from(models.Handover)) == before
    finally:
        await home.aclose()

    detail = (await client.get(f"/api/v1/sites/{site.id}")).json()
    items = {
        i["item_id"]: i
        for i in (await client.get(f"/api/v1/sites/{site.id}/checklists/{detail['checklist_id']}")).json()[
            "items"
        ]
    }
    scb = items[SCB.id]
    assert scb["status"] == "needs_human" and "homeowner" in scb["reason"]
    assert [e["source_id"] for e in scb["evidence"]] == ["photo-02"]
    # the professional request was never shown to the homeowner; the professional sees both
    assert len((await client.get(f"/api/v1/sites/{site.id}/clarifications")).json()) == 2


async def test_homeowner_cannot_answer_a_professional_request(db, tmp_path, fake_model, client):
    _, site = await build_site(db, tmp_path, photos=0)
    async with get_sessionmaker()() as session:
        q = models.Clarification(
            site_id=site.id, kind="free_text", question="Fuse rating?", target_role="professional"
        )
        session.add(q)
        await session.commit()
    home = await f.homeowner_client(client, site.id)
    try:
        r = await home.post(f"/api/v1/sites/{site.id}/clarifications/{q.id}/response", json={"text": "63 A"})
        assert r.status_code == 404
    finally:
        await home.aclose()


def ask_again(_parts):
    """The same two questions about the same item, reworded, plus nothing new."""
    reworded = ask(_parts)["clarifications"]
    reworded[0]["question"] = "Could you photograph the grey service connection box with its cover closed?"
    reworded[1]["question"] = "Please verify the main fuse rating during the next visit."
    return {"clarifications": reworded}


async def test_a_rerun_that_rewords_a_question_does_not_ask_it_twice(db, tmp_path, fake_model, client):
    _, site = await build_site(db, tmp_path, photos=1)
    fake_model.script.update(
        {
            ("vision", "photo-01"): [batch("photo-01")],
            ("transcript", "transcript-01#0-4"): [batch("transcript-01")],
            ("entity_resolution", "graph:electrical"): [
                {
                    "entities": [
                        {
                            "ref": "n1",
                            "type": "service_connection_box",
                            "label": "Service connection box",
                            "observation_ids": ["photo-02#o0"],
                        }
                    ]
                }
            ],
            ("vision", "photo-02"): [
                batch("photo-02", photo_obs("service connection box", "closed", "service_connection_box"))
            ],
            ("checklist", "b2.s0"): [ask, ask_again],
            ("skeptic", "b2.s0"): [judge(), judge()],
        }
    )
    async with get_sessionmaker()() as session:
        await runs.start_run(session, site.id)
    await runs.wait_idle()
    # a new photo of the box re-analyses the segment, and the model rewords both questions
    qid = await db.scalar(
        select(models.Clarification.id).where(models.Clarification.target_role == "homeowner")
    )
    added = await client.post(
        f"/api/v1/sites/{site.id}/evidence",
        data={"clarification_id": str(qid)},
        files={"file": ("box.jpeg", PHOTOS[1].read_bytes())},
    )
    assert added.status_code == 201, added.text
    async with get_sessionmaker()() as session:
        await runs.start_run(session, site.id)
    await runs.wait_idle()
    # the fake keeps its last entry, so one entry left means the reworded answer was served
    assert fake_model.script[("checklist", "b2.s0")] == [ask_again], (
        "the re-run must have asked the model again"
    )
    questions = list(
        await db.scalars(select(models.Clarification.question).order_by(models.Clarification.created_at))
    )
    assert questions == [
        "Please take a photo of the closed grey service connection box.",
        "Confirm the main fuse rating on site.",
    ]
