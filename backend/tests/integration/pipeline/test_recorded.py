"""Demo safety net: a run recorded once replays on a fresh site with no live model, same result."""

import json

import pytest
from sqlalchemy import select

from reonsight.db import models
from reonsight.integrations.recorded import RecordingModel, ReplayModel
from reonsight.runs import service as runs

from .helpers import build_site
from .test_publish import judge, run, script, view

pytestmark = [pytest.mark.integration, pytest.mark.anyio]


async def names(db, site) -> dict[str, str]:
    rows = await db.scalars(select(models.Evidence).where(models.Evidence.site_id == site.id))
    return {str(r.id): r.source_id for r in rows}


def outcome(items, findings, names):
    """Evidence IDs differ per site; compare by neutral source ID."""

    def neutral(value):
        text = json.dumps(value, sort_keys=True)
        for evidence_id, source_id in names.items():
            text = text.replace(evidence_id, source_id)
        return text

    return (
        {k: (i["status"], neutral(i["value"])) for k, i in items.items()},
        sorted((x["title"], x["severity"], x["blocks_readiness"]) for x in findings),
    )


async def test_a_recorded_run_replays_on_a_fresh_site_without_a_model(
    db, tmp_path, clips, fake_model, client, monkeypatch
):
    recording = tmp_path / "recording.json"
    fake_model.script.update(script(judge()))
    recorder = RecordingModel(fake_model, recording)
    monkeypatch.setattr(runs, "model_factory", lambda: recorder)
    user, live = await build_site(db, tmp_path, clips["tiny"], photos=1)
    assert (await run(live)).status == "completed"
    _, live_items, _ = await view(client, live)
    live_findings = (await client.get(f"/api/v1/sites/{live.id}/findings")).json()
    assert {"Possible asbestos-containing fibre cement", "Meter cabinet replacement likely"} <= {
        x["title"] for x in live_findings
    }

    calls_before = len(fake_model.calls)
    replay = ReplayModel(recording)
    monkeypatch.setattr(runs, "model_factory", lambda: replay)
    _, fresh = await build_site(db, tmp_path, clips["tiny"], photos=1, user=user)
    r = await run(fresh)
    assert r.status == "completed", r.error
    assert replay.misses == [] and len(fake_model.calls) == calls_before  # nothing reached a model
    _, items, _ = await view(client, fresh)
    findings = (await client.get(f"/api/v1/sites/{fresh.id}/findings")).json()
    assert outcome(items, findings, await names(db, fresh)) == outcome(
        live_items, live_findings, await names(db, live)
    )


async def test_a_call_missing_from_the_recording_fails_like_an_unavailable_model(tmp_path):
    from pydantic import BaseModel

    from reonsight.integrations.model import ModelUnavailable, Text

    class Out(BaseModel):
        n: int

    class Fixed:
        async def generate(self, **kw):
            return Out(n=7)

    path = tmp_path / "r.json"
    rec = RecordingModel(Fixed(), path)
    await rec.generate(task="vision", key="photo-01", system="s", parts=[Text("a")], schema=Out)
    replay = ReplayModel(path)
    # same unit, different run-specific prompt text: still served
    assert (
        await replay.generate(task="vision", key="photo-01", system="s", parts=[Text("b")], schema=Out)
    ).n == 7
    with pytest.raises(ModelUnavailable):
        await replay.generate(task="vision", key="photo-02", system="s", parts=[Text("a")], schema=Out)
    assert replay.misses == [("vision", "photo-02")]
