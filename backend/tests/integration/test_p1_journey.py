"""The P1 demo moment end to end, with fakes for Gemini and Vonage: the copilot proposes a homeowner request,
the professional creates it and approves an SMS, and the homeowner's photo updates the checklist."""

import pytest

from reonsight.collaboration import followups
from reonsight.db.session import get_sessionmaker
from reonsight.runs import service as runs
from tests.conftest import PHOTOS
from tests.fakes.sms import FakeSms

from . import factories as f
from .pipeline.helpers import batch, build_site, photo_obs
from .pipeline.test_publish import judge
from .test_homeowner import SCB, assign

pytestmark = [pytest.mark.integration, pytest.mark.anyio]

QUESTION = "Please take a photo of the closed grey service connection box."


def copilot(_parts):
    return {
        "answer": "The service connection box is not documented yet.",
        "citations": ["photo-01"],
        "unknowns": ["service connection box condition"],
        "actions": [
            {"type": "focus_item", "item_id": SCB.id},
            {
                "type": "propose_clarification",
                "clarification": {
                    "kind": "request_photo",
                    "question": QUESTION,
                    "target_role": "homeowner",
                    "item_ids": [SCB.id],
                },
            },
        ],
    }


async def test_copilot_to_sms_to_homeowner_photo(db, tmp_path, fake_model, client, monkeypatch):
    sms = FakeSms()
    monkeypatch.setattr(followups, "sms_factory", lambda: sms)
    _, site = await build_site(db, tmp_path, photos=1)
    sid = site.id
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
            ("checklist", "b2.s0"): [{}, assign],
            ("skeptic", "b2.s0"): [judge()],
        }
    )
    fake_model.fallback["copilot"] = copilot
    async with get_sessionmaker()() as session:
        await runs.start_run(session, sid)
    await runs.wait_idle()
    api = f"/api/v1/sites/{sid}"

    # 1. the copilot answers with a citation and proposes a typed homeowner request
    reply = (
        await client.post(f"{api}/copilot", json={"question": "Can the grid connection take PV?"})
    ).json()
    assert [c["source_id"] for c in reply["citations"]] == ["photo-01"]
    proposal = next(a for a in reply["actions"] if a["type"] == "propose_clarification")

    # 2. the professional creates it; the homeowner control renders as A2UI
    revision = (await client.get(api)).json()["revision"]
    created = await client.post(
        f"{api}/clarifications", json=proposal["draft"] | {"expected_revision": revision}
    )
    assert created.status_code == 201, created.text
    qid = created.json()["id"]
    assert (await client.get(f"{api}/clarifications/{qid}/a2ui")).status_code == 200

    # 3. approved follow-up goes out as one SMS with a fresh invite link
    draft = (await client.post(f"{api}/followups", json={"clarification_ids": [qid]})).json()
    sent = (
        await client.post(
            f"{api}/followups/{draft['id']}:send",
            json={"text": draft["draft_text"], "phone": "+491700000123"},
        )
    ).json()
    assert sent["state"] == "sent" and len(sms.sent) == 1 and QUESTION in sms.sent[0][1]

    # 4. the homeowner opens the link, answers with a photo; the checklist updates as a report
    async with f.new_client() as home:
        token = sent["invite_url"].rsplit("/", 1)[-1]
        assert (await home.post(f"/api/v1/invites/{token}/accept")).status_code == 200
        upload = await home.post(
            f"{api}/evidence",
            data={"clarification_id": qid},
            files={"file": ("box.jpeg", PHOTOS[1].read_bytes())},
        )
        assert upload.status_code == 201, upload.text
        answered = await home.post(
            f"{api}/clarifications/{qid}/response", json={"evidence_ids": [upload.json()["id"]]}
        )
        assert answered.json()["state"] == "answered"
    await runs.wait_idle()

    detail = (await client.get(api)).json()
    items = {
        i["item_id"]: i
        for i in (await client.get(f"{api}/checklists/{detail['checklist_id']}")).json()["items"]
    }
    assert (
        items[SCB.id]["status"] == "needs_human" and items[SCB.id]["evidence"][0]["source_id"] == "photo-02"
    )
