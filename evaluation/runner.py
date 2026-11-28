"""Run the production pipeline on a test visit (TESTING §9). Uses its own database (`reonsight_eval`), so
evaluation data never mixes with app data. Live model calls: needs GEMINI_API_KEY.

    uv run --project backend python evaluation/runner.py --variant C --visit V1
"""

import argparse
import asyncio
import json
import os
import subprocess
import time
from datetime import UTC, datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FIXTURES = ROOT / "evaluation/fixtures"
REPORTS = ROOT / "evaluation/reports"


def _use_eval_database() -> None:
    from reonsight.settings import Settings

    base = Settings().database_url.rsplit("/", 1)[0]
    os.environ["DATABASE_URL"] = f"{base}/reonsight_eval"
    import psycopg

    admin = Settings().database_url.replace("postgresql+psycopg://", "postgresql://").rsplit("/", 1)[0]
    with psycopg.connect(f"{admin}/postgres", autocommit=True) as conn:
        if not conn.execute("SELECT 1 FROM pg_database WHERE datname = 'reonsight_eval'").fetchone():
            conn.execute('CREATE DATABASE "reonsight_eval"')
    subprocess.run(
        ["uv", "run", "alembic", "upgrade", "head"],
        cwd=ROOT / "backend",
        check=True,  # noqa: S607
        capture_output=True,
        env=os.environ,
    )


async def _chunks(data: bytes):
    yield data


async def run_visit(visit: str, variant: str) -> dict:
    from reonsight.checklists import service as checklists
    from reonsight.db import models
    from reonsight.db.session import get_sessionmaker
    from reonsight.evidence import service as evidence
    from reonsight.runs import service as runs
    from reonsight.sites import service as sites
    from reonsight.checklists.service import load_state
    from sqlalchemy import select

    inputs = FIXTURES / visit / "inputs"
    files = (
        sorted((inputs / "photos").iterdir())
        + [inputs / "transcript.json"]
        + sorted((inputs / "videos").iterdir())
    )
    async with get_sessionmaker()() as session:
        user = models.User(
            email=f"eval-{time.time_ns()}@eval.local", display_name="Evaluator", password_hash="-"
        )
        session.add(user)
        await session.flush()
        site = await sites.create_site(
            session, name=f"{visit} {variant} {datetime.now(UTC):%H:%M}", address=None, owner_id=user.id
        )
        await checklists.instantiate(session, site.id, json.loads((inputs / "checklist.json").read_text()))
        for path in files:  # upload order gives the neutral source IDs: photo-01…, transcript-01, video-01
            await evidence.ingest_file(
                session,
                site.id,
                _chunks(path.read_bytes()),
                filename=path.name,
                actor="professional",
                user_id=user.id,
            )
        await session.commit()
        site_id = site.id
    started = time.monotonic()
    async with get_sessionmaker()() as session:
        run = await runs.start_run(session, site_id, mode="initial")
    await runs.wait_idle()
    result = await collect(visit, variant, site_id, run.id, time.monotonic() - started)
    updates = FIXTURES / visit / "updates.json"
    if updates.exists():
        result["updates"] = await apply_updates(visit, site_id, json.loads(updates.read_text()), result)
    return result


async def apply_updates(visit: str, site_id, steps: list[dict], before: dict) -> list[dict]:
    """TESTING G5: run each update step through the production services and record what changed."""
    from reonsight.checklists import review
    from reonsight.checklists import service as checklists
    from reonsight.checklists.values import CheckboxValue, RadioValue
    from reonsight.db import models
    from reonsight.db.session import get_sessionmaker
    from reonsight.evidence import service as evidence
    from reonsight.runs import service as runs

    template = json.loads((FIXTURES / visit / "inputs/checklist.json").read_text())
    titles, segment_of, items = {}, {}, {}
    for b in template["blocks"]:
        for seg in b["segments"]:
            for it in seg["items"]:
                titles[it["id"]], segment_of[it["id"]], items[it["id"]] = it.get("title", ""), seg["name"], it
    out, previous, corrected = [], before["answers"], None
    for step in steps:
        started = time.monotonic()
        async with get_sessionmaker()() as session:
            site = await session.get(models.Site, site_id)
            user_id = await session.scalar(select_member(site_id))
            if step["action"] == "correct":
                item_id = next(
                    i
                    for i, t in titles.items()
                    if t == step["item"] and (step["segment"] is None or segment_of[i] == step["segment"])
                )
                item = items[item_id]
                ids = [p["id"] for p in item["parts"] if p.get("text") in step["value"]]
                value = (
                    CheckboxValue(part_ids=ids) if item["type"] == "Checkbox" else RadioValue(part_id=ids[0])
                )
                row = await checklists.latest(session, site_id)
                await review.review_item(
                    session,
                    site_id=site_id,
                    checklist_id=row.id,
                    item_id=item_id,
                    action="correct",
                    expected_revision=site.revision,
                    user_id=user_id,
                    note="evaluation update step",
                    value=value,
                )
                await session.commit()
                corrected = (item_id, value.model_dump(mode="json"))
                await runs.start_run(session, site_id, mode="correction", trigger={"items": [item_id]})
            else:
                path = FIXTURES / visit / "later" / step["photo"]
                await evidence.ingest_file(
                    session,
                    site_id,
                    _chunks(path.read_bytes()),
                    filename=path.name,
                    actor="professional",
                    user_id=user_id,
                )
                await session.commit()
                await runs.start_run(session, site_id)
        await runs.wait_idle()
        async with get_sessionmaker()() as session:
            run_id = await session.scalar(last_run(site_id))
        now = await collect(visit, "C", site_id, run_id, time.monotonic() - started)
        changed = sorted(i for i in now["answers"] if now["answers"][i] != previous.get(i))
        retained = corrected is None or now["answers"][corrected[0]]["value"] == corrected[1]
        out.append(
            {
                "step": step["step"],
                "action": step["action"],
                "expect": step["expect"],
                "run_status": now["run_status"],
                "model_calls": now["model_calls"],
                "seconds": now["seconds"],
                "changed": [f"{segment_of[i]} / {titles[i]}" for i in changed],
                "changed_segments": sorted({segment_of[i] for i in changed}),
                "correction_retained": retained,
            }
        )
        previous = now["answers"]
    return out


def select_member(site_id):
    from sqlalchemy import select

    from reonsight.db import models

    return select(models.Membership.user_id).where(models.Membership.site_id == site_id).limit(1)


def last_run(site_id):
    from sqlalchemy import select

    from reonsight.db import models

    return (
        select(models.AnalysisRun.id)
        .where(models.AnalysisRun.site_id == site_id)
        .order_by(models.AnalysisRun.created_at.desc())
        .limit(1)
    )


async def collect(visit: str, variant: str, site_id, run_id, elapsed: float) -> dict:
    """The published state of one evaluated site, in the shape scorer.py reads."""
    from sqlalchemy import select

    from reonsight.checklists import service as checklists
    from reonsight.checklists.service import load_state
    from reonsight.db import models
    from reonsight.db.session import get_sessionmaker

    async with get_sessionmaker()() as session:
        run = await session.get(models.AnalysisRun, run_id)
        state = await load_state(session, await checklists.latest(session, site_id))
        findings = list(
            await session.scalars(select(models.Finding).where(models.Finding.site_id == site_id))
        )
        clarifications = list(
            await session.scalars(select(models.Clarification).where(models.Clarification.site_id == site_id))
        )
        all_evidence = list(
            await session.scalars(select(models.Evidence).where(models.Evidence.site_id == site_id))
        )
    frames = [e for e in all_evidence if e.kind == "keyframe"]
    sources = {str(e.id): e.source_id for e in all_evidence}
    refs = [ref for r in state.rows.values() for ref in r.evidence] + [
        ref for f in findings for ref in f.evidence
    ]
    resolvable = sum(1 for ref in refs if sources.get(str(ref["evidence_id"])) == ref["source_id"])
    return {
        "visit": visit,
        "variant": variant,
        "site_id": str(site_id),
        "run_status": run.status,
        "error": run.error,
        "model": run.model,
        "model_calls": run.model_calls,
        "seconds": round(elapsed, 1),
        "prompt_versions": run.prompt_versions,
        "commit": subprocess.run(
            ["git", "rev-parse", "--short", "HEAD"],
            capture_output=True,
            text=True,  # noqa: S607
            cwd=ROOT,
        ).stdout.strip(),
        "fixture_version": (FIXTURES / "VERSION").read_text().strip(),
        "keyframes": {f.source_id: str(f.id) for f in frames},
        "evidence_sources": sources,
        "reference_integrity": {"resolvable": resolvable, "total": len(refs)},
        "answers": {
            item_id: {
                "status": r.status,
                "value": r.value,
                "confidence": r.confidence,
                "source_kind": r.source_kind,
                "reason": r.reason,
                "evidence": r.evidence,
                "applicability": state.applicability[item_id],
            }
            for item_id, r in state.rows.items()
        },
        "findings": [
            {
                "kind": f.kind,
                "severity": f.severity,
                "blocks_readiness": f.blocks_readiness,
                "title": f.title,
                "item_ids": f.item_ids,
                "fingerprint": f.fingerprint,
                "established": f.established,
                "evidence": f.evidence,
            }
            for f in findings
        ],
        "clarifications": [
            {"kind": c.kind, "question": c.question, "target_role": c.target_role} for c in clarifications
        ],
        "readiness": state.readiness.model_dump(mode="json"),
    }


async def run_variant_a(visit: str) -> dict:
    import sys

    sys.path.insert(0, str(ROOT / "evaluation"))
    from baseline import run_baseline

    from reonsight.pipeline.budget import BudgetedModel
    from reonsight.runs.service import model_factory

    model = BudgetedModel(model_factory(), 5)
    started = time.monotonic()
    out = await run_baseline(model, FIXTURES / visit / "inputs")
    return {
        "visit": visit,
        "variant": "A",
        "run_status": "completed",
        "error": None,
        "model": os.environ.get("AI_DEFAULT_MODEL"),
        "model_calls": model.calls,
        "seconds": round(time.monotonic() - started, 1),
        "commit": subprocess.run(
            ["git", "rev-parse", "--short", "HEAD"],
            capture_output=True,
            text=True,  # noqa: S607
            cwd=ROOT,
        ).stdout.strip(),
        "fixture_version": (FIXTURES / "VERSION").read_text().strip(),
        "keyframes": {},
        "evidence_sources": {},
        "reference_integrity": {"resolvable": 0, "total": 0},
        "clarifications": [],
        "readiness": {"ready": False},
        **out,
    }


async def rerun(visit: str, variant: str, site_id: str) -> dict:
    from uuid import UUID

    from reonsight.db.session import get_sessionmaker
    from reonsight.runs import service as runs

    started = time.monotonic()
    async with get_sessionmaker()() as session:
        run = await runs.start_run(session, UUID(site_id), mode="initial")
    await runs.wait_idle()
    return await collect(visit, variant, UUID(site_id), run.id, time.monotonic() - started)


async def collect_latest(visit: str, variant: str, site_id: str, seconds: float) -> dict:
    from uuid import UUID

    from sqlalchemy import select

    from reonsight.db import models
    from reonsight.db.session import get_sessionmaker

    async with get_sessionmaker()() as session:
        run_id = await session.scalar(
            select(models.AnalysisRun.id)
            .where(models.AnalysisRun.site_id == UUID(site_id))
            .order_by(models.AnalysisRun.created_at.desc())
            .limit(1)
        )
    return await collect(visit, variant, UUID(site_id), run_id, seconds)


def summary(result: dict, titles: dict[str, str]) -> str:
    lines = [
        f"{result['visit']} / {result['variant']}: {result['run_status']} in {result['seconds']} s, "
        f"{result['model_calls']} model calls, model {result['model']}, commit {result['commit']}"
    ]
    if result["error"]:
        lines.append(f"  errors: {result['error']}")
    counts: dict[str, int] = {}
    for a in result["answers"].values():
        counts[a["status"]] = counts.get(a["status"], 0) + 1
    lines.append(f"  answers: {counts}; keyframes: {sorted(result.get('keyframes', {}))}")
    for item_id, a in result["answers"].items():
        if a["value"] is not None or a["status"] != "missing":
            lines.append(
                f"  [{a['status']:<11}] {titles.get(item_id, item_id)[:60]:<60} {json.dumps(a['value'])[:80]}"
            )
    for f in result["findings"]:
        blocks = "BLOCKS " if f.get("blocks_readiness") else ""
        lines.append(f"  FLAG {f.get('severity', '?'):<6} {blocks}{f['title']}")
    for c in result["clarifications"]:
        lines.append(f"  ASK  {c['target_role']}: {c['question']}")
    lines.append(f"  ready: {result['readiness']['ready']}")
    return "\n".join(lines)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--visit", default="V1")
    parser.add_argument("--variant", default="C", choices=["A", "C"])
    parser.add_argument("--collect", nargs=2, metavar=("SITE_ID", "SECONDS"), help="report an existing run")
    parser.add_argument(
        "--rerun", metavar="SITE_ID", help="re-run on an evaluated site (extraction is cached)"
    )
    args = parser.parse_args()
    _use_eval_database()
    if args.collect:
        result = asyncio.run(
            collect_latest(args.visit, args.variant, args.collect[0], float(args.collect[1]))
        )
    elif args.rerun:
        result = asyncio.run(rerun(args.visit, args.variant, args.rerun))
    elif args.variant == "A":
        result = asyncio.run(run_variant_a(args.visit))
    else:
        result = asyncio.run(run_visit(args.visit, args.variant))
    REPORTS.mkdir(parents=True, exist_ok=True)
    out = REPORTS / f"{args.visit}-{args.variant}-{datetime.now(UTC):%Y%m%dT%H%M%S}.json"
    out.write_text(json.dumps(result, indent=2, ensure_ascii=False, default=str) + "\n")
    from reonsight.checklists.model import load_checklist

    checklist = load_checklist(json.loads((FIXTURES / args.visit / "inputs/checklist.json").read_text()))
    print(summary(result, {i.id: getattr(i, "title", i.id) for i in checklist.items()}))
    print(f"report: {out.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
