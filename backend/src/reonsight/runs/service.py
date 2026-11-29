"""Background analysis runs (ARCHITECTURE §7): one per site at a time, revision-checked, events persisted."""

import asyncio
import logging
from collections.abc import Callable
from datetime import UTC, datetime
from pathlib import Path
from uuid import UUID

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from reonsight.db import models
from reonsight.db.session import get_sessionmaker
from reonsight.integrations.model import ModelClient
from reonsight.integrations.recorded import RecordingModel, ReplayModel
from reonsight.pipeline import graph
from reonsight.pipeline.budget import BudgetedModel
from reonsight.pipeline.context import RunContext, RunResult
from reonsight.pipeline.routing import get_routing
from reonsight.runs import events
from reonsight.runs.locks import site_lock
from reonsight.settings import REPO_ROOT, get_settings

log = logging.getLogger(__name__)
_tasks: set[asyncio.Task] = set()


def _repo_path(path: Path) -> Path:
    return path if path.is_absolute() else REPO_ROOT / path


def _default_model() -> ModelClient:
    from reonsight.integrations.gemini import GeminiClient

    settings = get_settings()
    if settings.model_replay_path is not None:
        return ReplayModel(_repo_path(settings.model_replay_path))
    key = settings.gemini_api_key
    if key is None or not key.get_secret_value():
        raise RuntimeError("GEMINI_API_KEY is not set")
    client = GeminiClient(key.get_secret_value(), get_routing())
    if settings.model_record_path is not None:
        return RecordingModel(client, _repo_path(settings.model_record_path))
    return client


# Tests replace this with a scripted fake; production builds the Gemini client lazily.
model_factory: Callable[[], ModelClient] = _default_model


class RunRejected(ValueError):
    pass


async def start_run(
    session: AsyncSession, site_id: UUID, *, mode: str | None = None, trigger=None
) -> models.AnalysisRun:
    """Queue a run for the current input revision and schedule it. Commits the caller's session."""
    site = await session.get(models.Site, site_id)
    if (
        await session.scalar(select(models.Checklist.id).where(models.Checklist.site_id == site_id).limit(1))
        is None
    ):
        raise RunRejected("Choose a checklist before running the analysis.")
    if mode is None:  # the first successful analysis is initial; later ones only reassess what changed (D22)
        done = await session.scalar(
            select(models.AnalysisRun.id)
            .where(
                models.AnalysisRun.site_id == site_id, models.AnalysisRun.status.in_(("completed", "partial"))
            )
            .limit(1)
        )
        mode = "initial" if done is None else "incremental"
    run = models.AnalysisRun(
        site_id=site_id, input_revision=site.input_revision, mode=mode, trigger=trigger or {}
    )
    session.add(run)
    await session.commit()
    _schedule(run.id)
    return run


def _schedule(run_id: UUID) -> None:
    task = asyncio.create_task(execute(run_id), name=f"run-{run_id}")
    _tasks.add(task)
    task.add_done_callback(_tasks.discard)


async def wait_idle() -> None:
    """Wait until every scheduled run (and any follow-up run) has finished."""
    while _tasks:
        await asyncio.gather(*list(_tasks), return_exceptions=True)


async def _set(run_id: UUID, **values) -> None:
    async with get_sessionmaker()() as session, session.begin():
        await session.execute(
            update(models.AnalysisRun).where(models.AnalysisRun.id == run_id).values(**values)
        )


async def execute(run_id: UUID) -> None:
    async with get_sessionmaker()() as session:
        run = await session.get(models.AnalysisRun, run_id)
    site_id, revision = run.site_id, run.input_revision
    async with site_lock(site_id):
        async with get_sessionmaker()() as session:
            current = (await session.get(models.Site, site_id)).input_revision
        if current != revision:
            await _set(run_id, status="stale", finished_at=datetime.now(UTC))
            await _ensure_latest_run(site_id, run.mode, run.trigger)
            return
        await _set(
            run_id, status="running", started_at=datetime.now(UTC), model=get_settings().ai_default_model
        )
        await events.emit(site_id, run_id, revision, "analysis.started", {"mode": run.mode})
        budget = None
        trigger = run.trigger
        if run.mode != "initial":
            trigger = {**trigger, "retry_segments": await _previous_failures(site_id, run_id)}
        try:
            routing = get_routing()
            budget = BudgetedModel(model_factory(), routing.execution.max_model_calls_per_run)
            ctx = RunContext(
                run_id=run_id,
                site_id=site_id,
                input_revision=revision,
                mode=run.mode,
                trigger=trigger,
                model=budget,
                routing=routing,
            )
            result = await graph.run_pipeline(ctx)
        except Exception as exc:
            log.exception("run %s failed", run_id)
            calls = budget.calls if budget else 0
            result = RunResult(
                outcome="failed", error=f"{type(exc).__name__}: {exc}"[:500], model_calls=calls
            )
        await _set(
            run_id,
            status=result.outcome,
            model_calls=result.model_calls,
            error=result.error,
            prompt_versions=result.prompt_versions,
            finished_at=datetime.now(UTC),
            trigger={**run.trigger, "failed_segments": result.failed_segments},
        )
        if result.outcome == "failed":
            await events.emit(site_id, run_id, revision, "analysis.failed", {"error": result.error})
        else:
            await events.emit(site_id, run_id, revision, "analysis.completed", {"outcome": result.outcome})
    if result.outcome == "stale":
        await _ensure_latest_run(site_id, run.mode, run.trigger)


async def _previous_failures(site_id: UUID, run_id: UUID) -> list[str]:
    """Segments that failed in the latest finished run; the next run re-analyses them (D32)."""
    async with get_sessionmaker()() as session:
        prev = await session.scalar(
            select(models.AnalysisRun)
            .where(
                models.AnalysisRun.site_id == site_id,
                models.AnalysisRun.id != run_id,
                models.AnalysisRun.status.in_(("completed", "partial")),
            )
            .order_by(models.AnalysisRun.finished_at.desc())
            .limit(1)
        )
    return list(prev.trigger.get("failed_segments", [])) if prev else []


async def _ensure_latest_run(site_id: UUID, mode: str, trigger: dict) -> None:
    """A stale run hands over to a run for the latest revision, unless one is already queued."""
    async with get_sessionmaker()() as session:
        site = await session.get(models.Site, site_id)
        pending = await session.scalar(
            select(models.AnalysisRun.id).where(
                models.AnalysisRun.site_id == site_id,
                models.AnalysisRun.input_revision == site.input_revision,
                models.AnalysisRun.status.in_(("queued", "running")),
            )
        )
        if pending is None:
            await start_run(session, site_id, mode=mode, trigger=trigger)
        else:  # hand the stale run's changed items over to the queued run
            run = await session.get(models.AnalysisRun, pending)
            items = sorted(set(run.trigger.get("items", [])) | set(trigger.get("items", [])))
            run.trigger = {**run.trigger, "items": items}
            await session.commit()


async def mark_interrupted() -> int:
    """On startup: runs left running/queued by a previous process are interrupted (no crash-resume, D2)."""
    async with get_sessionmaker()() as session, session.begin():
        result = await session.execute(
            update(models.AnalysisRun)
            .where(models.AnalysisRun.status.in_(("running", "queued")))
            .values(status="interrupted", finished_at=datetime.now(UTC))
        )
    return result.rowcount
