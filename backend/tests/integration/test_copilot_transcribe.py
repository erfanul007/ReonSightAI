"""D46: a spoken copilot question is transcribed and discarded; it is input, not evidence."""

import pytest
from sqlalchemy import func, select

from reonsight.db import models
from reonsight.evidence import service as evidence
from tests.fakes.stt import FakeStt

from . import factories as f
from .test_voice_note import tone

pytestmark = [pytest.mark.integration, pytest.mark.anyio]


@pytest.fixture
async def site(db):
    row = await f.site(db, await f.user(db))
    await db.commit()
    return row


async def ask(client, site, path, stt, monkeypatch):
    monkeypatch.setattr(evidence, "stt_factory", lambda: stt)
    with path.open("rb") as fh:
        return await client.post(
            f"/api/v1/sites/{site.id}/copilot/transcribe", files={"file": (path.name, fh)}
        )


async def test_spoken_question_comes_back_as_text_and_stores_nothing(site, client, tmp_path, monkeypatch, db):
    stt = FakeStt(sentences=[(0.0, "why is the main fuse"), (1.2, "a problem?")])
    r = await ask(client, site, tone(tmp_path / "q.webm", codec=("-c:a", "libopus")), stt, monkeypatch)
    assert r.status_code == 200, r.text
    assert r.json() == {"text": "Why is the main fuse a problem?"} and stt.calls
    assert await db.scalar(select(func.count()).select_from(models.Evidence)) == 0
    assert (await db.get(models.Site, site.id)).revision == site.revision


@pytest.mark.parametrize(
    ("stt", "status", "code"),
    [
        (FakeStt(fail=True), 503, "stt_unavailable"),
        (None, 503, "stt_unavailable"),
        (FakeStt(sentences=[(0.0, "  ")]), 422, "nothing_heard"),
    ],
)
async def test_transcribe_failures_say_why(site, client, tmp_path, monkeypatch, stt, status, code):
    r = await ask(client, site, tone(tmp_path / "q.wav"), stt, monkeypatch)
    assert r.status_code == status and r.json()["error"]["code"] == code


async def test_a_file_that_is_not_audio_is_rejected(site, client, tmp_path, monkeypatch):
    path = tmp_path / "q.txt"
    path.write_text("not audio")
    r = await ask(client, site, path, FakeStt(), monkeypatch)
    assert r.status_code == 422 and r.json()["error"]["code"] == "not_audio"
