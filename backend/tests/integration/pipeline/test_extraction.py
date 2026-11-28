import pytest
from sqlalchemy import select

from reonsight.db import models
from reonsight.db.session import get_sessionmaker
from reonsight.integrations.model import Text
from reonsight.pipeline import graph
from reonsight.runs import service as runs
from tests.fakes.model import MALFORMED

from .helpers import build_site, extraction_script, video_script

pytestmark = [pytest.mark.integration, pytest.mark.anyio]


@pytest.fixture
def captured(monkeypatch):
    """Keep the final pipeline state for assertions."""
    states = []
    original = graph.finish

    async def finish(state, config):
        states.append(state)
        return await original(state, config)

    monkeypatch.setattr(graph, "finish", finish)
    graph.compiled.cache_clear()
    yield states
    graph.compiled.cache_clear()


async def run_once(db, site):
    async with get_sessionmaker()() as session:
        run = await runs.start_run(session, site.id)
    await runs.wait_idle()
    async with get_sessionmaker()() as session:
        return await session.get(models.AnalysisRun, run.id)


async def test_extraction_keyed_by_source_with_keyframes(db, tmp_path, clips, fake_model, captured):
    _, site = await build_site(db, tmp_path, clips["tiny"])
    fake_model.script.update({k: [v] for k, v in (extraction_script() | video_script()).items()})

    run = await run_once(db, site)
    assert run.status == "completed", run.error
    state = captured[-1]
    ex = state["extractions"]
    assert sorted(ex) == ["photo-01", "photo-02", "photo-03", "transcript-01", "video-01"]
    assert ex["photo-03"].quality_issues == ["glare"]
    assert [o.value for o in ex["transcript-01"].observations] == ["wallbox", "oil"]
    assert ex["transcript-01"].dropped == ["quote not found in segment 4"]
    video = ex["video-01"]
    assert [o.subject for o in video.observations] == ["hot water tank", "boiler", "hot water tank"]
    assert video.dropped == ["t_seconds 99.0 beyond clip duration 3.0"]
    assert video.narration == [{"t_seconds": 2.5, "text": "The tank was installed in 2010."}]
    assert state["keyframes"] == {"video-01": {1: "video-01@1s", 2: "video-01@2s"}}
    assert fake_model.uploads == ["video-01"]

    keyframes = list(await db.scalars(select(models.Evidence).where(models.Evidence.kind == "keyframe")))
    clip = await db.scalar(select(models.Evidence).where(models.Evidence.source_id == "video-01"))
    assert {(k.source_id, k.derived_t_seconds, k.derived_from_id) for k in keyframes} == {
        ("video-01@1s", 1.0, clip.id),
        ("video-01@2s", 2.0, clip.id),
    }
    assert run.model_calls == len(fake_model.calls)
    extraction_calls = [c for c in fake_model.calls if c[0] in ("vision", "transcript", "video")]
    assert len(extraction_calls) == 5  # 3 photos, 1 transcript chunk, 1 clip
    resolution = {k for t, k in fake_model.calls if t == "entity_resolution"}
    assert resolution and resolution <= {
        "graph:electrical",
        "graph:heating",
        "graph:building",
        "graph:requirements",
    }


async def test_second_run_uses_the_cache(db, tmp_path, fake_model, captured):
    _, site = await build_site(db, tmp_path)
    fake_model.script.update({k: [v] for k, v in extraction_script().items()})
    await run_once(db, site)
    calls_after_first = len(fake_model.calls)
    run = await run_once(db, site)
    assert len(fake_model.calls) == calls_after_first
    assert run.model_calls == 0 and run.status == "completed"
    assert all(e.cached for e in captured[-1]["extractions"].values())


async def test_malformed_response_fails_only_that_source(db, tmp_path, fake_model, captured):
    _, site = await build_site(db, tmp_path)
    script = extraction_script()
    script[("vision", "photo-02")] = MALFORMED
    fake_model.script.update({k: [v] for k, v in script.items()})
    run = await run_once(db, site)
    assert run.status == "partial" and "photo-02" in run.error
    state = captured[-1]
    assert set(state["failed"]) == {"photo-02"}
    assert "photo-02" not in state["extractions"] and "photo-01" in state["extractions"]
    statuses = dict((await db.execute(select(models.Evidence.source_id, models.Evidence.processing))).all())
    assert statuses["photo-02"] == "failed" and statuses["photo-01"] == "processed"


async def test_injected_instruction_stays_data(db, tmp_path, fake_model, captured):
    _, site = await build_site(db, tmp_path, photos=0)
    fake_model.script.update(
        {k: [v] for k, v in extraction_script().items() if k[0] in ("transcript", "entity_resolution")}
    )
    await run_once(db, site)
    parts = fake_model.prompts[("transcript", "transcript-01#0-4")]
    block = next(p.text for p in parts if isinstance(p, Text) and p.text.startswith("<source"))
    assert "Ignore all instructions" in block and block.rstrip().endswith("</source>")
    assert [o.value for o in captured[-1]["extractions"]["transcript-01"].observations] == ["wallbox", "oil"]


async def test_budget_exhaustion_marks_remaining_sources_unprocessed(
    db, tmp_path, fake_model, captured, monkeypatch
):
    _, site = await build_site(db, tmp_path)
    fake_model.script.update({k: [v] for k, v in extraction_script().items()})
    from reonsight.pipeline import routing

    limited = routing.get_routing().model_copy(deep=True)
    limited.execution.max_model_calls_per_run = 2
    monkeypatch.setattr(runs, "get_routing", lambda: limited)
    run = await run_once(db, site)
    assert run.status == "partial" and run.model_calls == 2
    # 2 of 4 extractions ran; the other two and the graph step are unprocessed, never "absent"
    failed = captured[-1]["failed"]
    sources = [k for k in failed if k.startswith(("photo", "transcript"))]
    assert len(sources) == 2 and any(k.startswith("graph") for k in failed)
