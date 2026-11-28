"""FR-26: a homeowner follow-up is drafted from a template and sent as one SMS only on approval."""

import pytest
from sqlalchemy import select

from reonsight.collaboration import followups
from reonsight.db import models
from tests.fakes.sms import FakeSms

from . import factories as f

pytestmark = [pytest.mark.integration, pytest.mark.anyio]

PHONE = "+491700000123"


@pytest.fixture
async def world(db):
    pro = await f.user(db, name="Clara Consultant")
    site = await f.site(db, pro)
    for question, role in [
        ("Please send a photo of the meter cabinet from the front.", "homeowner"),
        ("What is the main fuse rating?", "professional"),
    ]:
        db.add(
            models.Clarification(site_id=site.id, kind="request_photo", question=question, target_role=role)
        )
    await db.commit()
    pro_client = f.new_client()
    yield site, pro_client
    await pro_client.aclose()


@pytest.fixture
def sms(monkeypatch):
    fake = FakeSms()
    monkeypatch.setattr(followups, "sms_factory", lambda: fake)
    return fake


async def test_draft_then_send_once(world, sms, db):
    site, client = world
    base = f"/api/v1/sites/{site.id}/followups"
    draft = await client.post(base, json={})
    assert draft.status_code == 201, draft.text
    d = draft.json()
    assert "meter cabinet" in d["draft_text"] and "main fuse" not in d["draft_text"]
    assert (
        "Clara Consultant" in d["draft_text"] and "/invite/" not in d["draft_text"] and d["state"] == "draft"
    )

    sent = await client.post(
        f"{base}/{d['id']}:send", json={"text": d["draft_text"] + " Thanks!", "phone": PHONE}
    )
    assert sent.status_code == 200, sent.text
    s = sent.json()
    assert s["state"] == "sent" and s["provider_message_id"] == "msg-1" and s["phone_suffix"] == "***123"
    assert len(sms.sent) == 1 and sms.sent[0][0] == PHONE
    assert sms.sent[0][1].endswith(s["invite_url"]) and "Thanks!" in sms.sent[0][1]

    row = await db.scalar(select(models.Followup))
    assert PHONE not in str([getattr(row, c.key) for c in models.Followup.__table__.columns])
    again = await client.post(f"{base}/{d['id']}:send", json={"text": "x", "phone": PHONE})
    assert again.status_code == 409 and len(sms.sent) == 1
    listed = (await client.get(base)).json()
    assert [x["state"] for x in listed] == ["sent"] and listed[0]["invite_url"] is None


async def test_invite_link_in_the_sms_signs_in_the_homeowner(world, sms):
    site, client = world
    d = (await client.post(f"/api/v1/sites/{site.id}/followups", json={})).json()
    s = (
        await client.post(
            f"/api/v1/sites/{site.id}/followups/{d['id']}:send", json={"text": "Hi", "phone": PHONE}
        )
    ).json()
    token = s["invite_url"].rsplit("/", 1)[-1]
    async with f.new_client() as home:
        assert (await home.post(f"/api/v1/invites/{token}/accept")).json()["site_id"] == str(site.id)


async def test_unconfigured_fails_with_link_to_copy_and_bad_input(world, monkeypatch):
    site, client = world
    monkeypatch.setattr(followups, "sms_factory", lambda: None)
    base = f"/api/v1/sites/{site.id}/followups"
    d = (await client.post(base, json={})).json()
    bad = await client.post(f"{base}/{d['id']}:send", json={"text": "Hi", "phone": "0170 123"})
    assert bad.status_code == 422
    r = (await client.post(f"{base}/{d['id']}:send", json={"text": "Hi", "phone": PHONE})).json()
    assert r["state"] == "failed" and r["error"] == "vonage_unconfigured" and "/invite/" in r["invite_url"]


async def test_nothing_to_ask_and_homeowner_denied(db):
    pro = await f.user(db)
    site = await f.site(db, pro)
    async with f.new_client() as client:
        r = await client.post(f"/api/v1/sites/{site.id}/followups", json={})
        assert r.status_code == 422 and r.json()["error"]["code"] == "nothing_to_ask"
        home = await f.homeowner_client(client, site.id)
        assert (await home.post(f"/api/v1/sites/{site.id}/followups", json={})).status_code == 403
        await home.aclose()
