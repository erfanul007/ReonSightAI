"""FR-05: a voice note becomes a derived Reonic transcript that the pipeline analyses; failures fall back."""

import subprocess

import pytest
from sqlalchemy import select

from reonsight.checklists import service as checklists
from reonsight.db import models
from reonsight.db.session import get_sessionmaker
from reonsight.evidence import service as evidence
from reonsight.evidence import storage, transcripts
from reonsight.runs import service as runs
from tests.fakes.stt import FakeStt

from . import factories as f

pytestmark = [pytest.mark.integration, pytest.mark.anyio]


def tone(path, seconds=2, codec=("-c:a", "pcm_s16le")):
    subprocess.run(
        [
            "ffmpeg",
            "-v",
            "error",
            "-y",
            "-f",
            "lavfi",
            "-i",
            f"sine=frequency=440:duration={seconds}",
            *codec,
            str(path),
        ],
        check=True,
    )
    return path


@pytest.fixture
async def site(db, fake_model):
    pro = await f.user(db)
    row = await f.site(db, pro)
    await checklists.instantiate(db, row.id, None)
    await db.commit()
    return row


@pytest.fixture
def stt(monkeypatch):
    fake = FakeStt()
    monkeypatch.setattr(evidence, "stt_factory", lambda: fake)
    return fake


async def upload(client, site, path):
    with path.open("rb") as fh:
        return await client.post(f"/api/v1/sites/{site.id}/evidence", files={"file": (path.name, fh)})


async def test_voice_note_becomes_a_transcript_the_pipeline_reads(
    site, stt, client, tmp_path, db, fake_model
):
    r = await upload(client, site, tone(tmp_path / "note.wav"))
    assert r.status_code == 201, r.text
    assert r.json()["kind"] == "voice_note" and r.json()["processing"] == "processed"
    assert r.json()["source_id"] == "voice-01" and stt.calls

    derived = await db.scalar(select(models.Evidence).where(models.Evidence.kind == "transcript"))
    assert str(derived.derived_from_id) == r.json()["id"] and derived.source_id == "transcript-01"
    parsed = transcripts.parse(storage.root() / derived.storage_key)
    assert [s.text for s in parsed.segments] == ["The main fuse is 63 amps.", "The board is wooden."]
    assert parsed.segments[1].timeSeconds == 2.1 and parsed.segments[0].speaker == "Consultant"

    fake_model.fallback["transcript"] = {"source_id": "transcript-01", "observations": []}
    async with get_sessionmaker()() as session:
        await runs.start_run(session, site.id)
    await runs.wait_idle()
    assert any(t == "transcript" and k.startswith("transcript-01") for t, k in fake_model.calls)


@pytest.mark.parametrize(
    ("name", "codec"),
    [("chrome.webm", ("-c:a", "libopus")), ("safari.m4a", ("-c:a", "aac"))],
)
async def test_recorded_formats_are_voice_notes_not_videos(site, stt, client, tmp_path, name, codec):
    r = await upload(client, site, tone(tmp_path / name, codec=codec))
    assert r.status_code == 201, r.text
    assert r.json()["kind"] == "voice_note" and r.json()["content_type"].startswith("audio/")


async def test_stt_failure_keeps_audio_with_fallback(site, client, tmp_path, monkeypatch, db):
    monkeypatch.setattr(evidence, "stt_factory", lambda: FakeStt(fail=True))
    r = await upload(client, site, tone(tmp_path / "note.wav"))
    assert r.status_code == 201
    body = r.json()
    assert body["processing"] == "failed" and "Upload a transcript or type a note" in body["processing_error"]
    assert await db.scalar(select(models.Evidence).where(models.Evidence.kind == "transcript")) is None


async def test_voice_note_over_two_minutes_is_413(site, stt, client, tmp_path):
    r = await upload(
        client, site, tone(tmp_path / "long.m4a", seconds=125, codec=("-c:a", "aac", "-b:a", "16k"))
    )
    assert r.status_code == 413
