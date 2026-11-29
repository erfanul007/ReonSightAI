"""Site intelligence pipeline (AGENT_WORKFLOWS §2) as a LangGraph StateGraph."""

import asyncio
import itertools
from functools import cache

from langgraph.graph import END, START, StateGraph
from langgraph.types import RunnableConfig
from sqlalchemy import select, update

from reonsight.checklists import service as checklists
from reonsight.checklists.conditions import segment_key
from reonsight.checklists.model import FILLABLE, load_checklist
from reonsight.db import models
from reonsight.db.session import get_sessionmaker
from reonsight.evidence import storage
from reonsight.integrations.model import ModelError
from reonsight.knowledge import graph as graph_read
from reonsight.knowledge import service as knowledge
from reonsight.knowledge.ontology import segment_types
from reonsight.knowledge.service import Touched
from reonsight.pipeline import prompts, quality
from reonsight.pipeline import publish as publication
from reonsight.pipeline.context import RunContext, RunResult
from reonsight.pipeline.keyframes import extract_keyframes
from reonsight.pipeline.retrieval import load_sources
from reonsight.pipeline.stages import planner, resolver, skeptic
from reonsight.pipeline.stages.analyst import SegmentRef, analyze_segment, build_context
from reonsight.pipeline.stages.investigator import EXTRACTORS, PROMPT_NAMES
from reonsight.pipeline.state import RunState
from reonsight.pipeline.validate import EvidenceInfo, Validated, validate_proposal
from reonsight.promises import ledger as promise_ledger
from reonsight.runs import events
from reonsight.sites.service import bump_revision


def _ctx(config: RunnableConfig) -> RunContext:
    return config["configurable"]["ctx"]


async def prepare_sources(state: RunState, config: RunnableConfig) -> RunState:
    return {"sources": await load_sources(_ctx(config).site_id), "failed": {}}


async def _mark(ctx: RunContext, source, status: str, payload: dict) -> None:
    async with get_sessionmaker()() as session, session.begin():
        await session.execute(
            update(models.Evidence).where(models.Evidence.id == source.evidence_id).values(processing=status)
        )
    await events.emit(
        ctx.site_id,
        ctx.run_id,
        ctx.input_revision,
        "evidence.processed",
        {"source_id": source.source_id, "status": status, **payload},
    )


async def extract(state: RunState, config: RunnableConfig) -> RunState:
    ctx = _ctx(config)
    model_id = ctx.routing.defaults.model

    async def one(source):
        try:
            result = await EXTRACTORS[source.kind](ctx.model, ctx.site_id, source, model_id)
        except ModelError as exc:  # a failed source stays unprocessed; the others continue
            await _mark(ctx, source, "failed", {"error": str(exc)[:200]})
            return source.source_id, None, str(exc)
        await _mark(
            ctx, source, "processed", {"observations": len(result.observations), "cached": result.cached}
        )
        return source.source_id, result, None

    results = await asyncio.gather(*(one(s) for s in state["sources"]))
    # merged by source ID, not completion order
    extractions = {sid: r for sid, r, _ in results if r is not None}
    failed = {sid: err for sid, _, err in results if err is not None}
    return {"extractions": extractions, "failed": failed}


async def keyframes(state: RunState, config: RunnableConfig) -> RunState:
    out = {}
    for sid, extraction in state["extractions"].items():
        if extraction.source.kind == "video":
            out[sid] = await extract_keyframes(extraction)
    return {"keyframes": out}


async def resolve_entities(state: RunState, config: RunnableConfig) -> RunState:
    """resolve_entities + validate_graph + persistence of the evidence-backed site graph."""
    ctx = _ctx(config)
    observations = resolver.index_observations(state["extractions"])
    new_sources = {s.source_id for s in state["sources"] if s.pending}
    # incremental: only new evidence is resolved, against the existing entities (D22)
    to_resolve = (
        observations
        if ctx.mode == "initial"
        else {k: v for k, v in observations.items() if v.source_id in new_sources}
    )
    async with get_sessionmaker()() as session, session.begin():
        if ctx.mode == "initial":
            await knowledge.clear_ai_graph(session, ctx.site_id)
        existing = await knowledge.existing_entities(session, ctx.site_id)
    results = await resolver.resolve(ctx.model, ctx.site_id, to_resolve, existing, ctx.routing.defaults.model)
    failed = dict(state["failed"])
    evidence_ids = {s.source_id: s.evidence_id for s in state["sources"]}
    touched = Touched()
    async with get_sessionmaker()() as session, session.begin():
        frames = await session.execute(
            select(models.Evidence.source_id, models.Evidence.id).where(
                models.Evidence.site_id == ctx.site_id, models.Evidence.kind == "keyframe"
            )
        )
        evidence_ids |= dict(frames.all())
        for group, group_obs, known, raw in results:
            if isinstance(raw, Exception):
                failed[f"graph {group}"] = str(raw)
                continue
            patch = resolver.validate(raw, group_obs, known)
            part, _ = await knowledge.apply_patch(
                session, ctx.site_id, ctx.run_id, patch, evidence_ids, state["keyframes"]
            )
            touched.entity_ids |= part.entity_ids
            touched.assertion_ids |= part.assertion_ids
    return {"observations": observations, "touched": touched, "failed": failed}


async def plan_scope(state: RunState, config: RunnableConfig) -> RunState:
    ctx = _ctx(config)
    async with get_sessionmaker()() as session:
        row = await checklists.latest(session, ctx.site_id)
    template = load_checklist(row.template)
    outline = [f"{b.name} / {s.name}" for b in template.blocks for s in b.segments]
    try:
        result = await planner.plan(
            ctx.model, ctx.site_id, outline, state["observations"], ctx.routing.defaults.model
        )
    except ModelError as exc:  # the plan is context only; analysis continues without it
        return {"plan": None, "failed": {**state["failed"], "plan": str(exc)}}
    return {"plan": result}


def _image_evidence(state: RunState) -> list[dict]:
    """What each photo, keyframe and clip shows, from validated observations (for slot assignment)."""
    out = []
    for source in state["sources"]:
        ex = state["extractions"].get(source.source_id)
        if source.kind == "photo" and ex:
            shows = sorted({o.subject for o in ex.observations})[:12]
            out.append(
                {
                    "source_id": source.source_id,
                    "kind": "photo",
                    "shows": shows,
                    "quality_issues": ex.quality_issues,
                }
            )
        elif source.kind == "video" and ex:
            out.append({"source_id": source.source_id, "kind": "video", "seconds": source.duration_seconds})
            for second, frame_id in state["keyframes"].get(source.source_id, {}).items():
                shows = sorted(
                    {
                        o.subject
                        for o in ex.observations
                        if o.t_seconds is not None and round(o.t_seconds) == second
                    }
                )
                out.append({"source_id": frame_id, "kind": "keyframe", "shows": shows})
    return out


def select_segments(candidates, current, knowledge_view, state: RunState, trigger: dict):
    """D22: re-run a segment only if an answer depends on a touched ID, an unresolved item targets a touched
    entity's type, or it holds / is conditioned on a changed item. Inside, only those items republish."""
    touched = state.get("touched") or Touched()
    touched_ids = {str(i) for i in touched.entity_ids | touched.assertion_ids}
    touched_ids |= {s.source_id for s in state["sources"] if s.pending}
    touched_types = {
        knowledge_view.entities[e].type for e in touched.entity_ids if e in knowledge_view.entities
    }
    changed_items = set(trigger.get("items", []))
    retry = set(trigger.get("retry_segments", []))  # failed in the previous run (D32)
    segments, publish_items = [], {}
    for ref in candidates:
        rows = {i.id: current.rows[i.id] for i in ref.segment.items if i.id in current.rows}
        depends = {i for i, r in rows.items() if touched_ids & set(r.depends_on)}
        unresolved = {
            i
            for i, r in rows.items()
            if (r.status != "filled" or current.applicability.get(i) == "pending")
            and r.review_state not in publication.HUMAN_REVIEWED
        }
        conditioned = any(
            c.conditionalAction and c.conditionalAction.condition.itemId in changed_items
            for c in [ref.segment, *ref.segment.items]
        )
        holds_changed = bool(changed_items & set(rows))
        type_hit = bool(unresolved) and bool(touched_types & segment_types(ref.segment.name))
        if depends or type_hit or conditioned or holds_changed or ref.key in retry:
            segments.append(ref)
            publish_items[ref.key] = depends | unresolved
    return segments, publish_items


async def analyze(state: RunState, config: RunnableConfig) -> RunState:
    """analyze (Analyst, per segment) + validate_candidates."""
    ctx = _ctx(config)
    async with get_sessionmaker()() as session:
        row = await checklists.latest(session, ctx.site_id)
        current = await checklists.load_state(session, row)
        knowledge_view = await graph_read.load(session, ctx.site_id)
        rows = await session.scalars(select(models.Evidence).where(models.Evidence.site_id == ctx.site_id))
        evidence = {e.source_id: EvidenceInfo(e.id, e.source_id, e.kind) for e in rows}
    images = _image_evidence(state)
    fixed = {
        item_id: {"value": r.value, "review": r.review_state}
        for item_id, r in current.rows.items()
        if r.review_state in ("accepted", "corrected")
    }
    candidates = [
        SegmentRef(segment_key(b, s), seg)
        for b, block in enumerate(current.checklist.blocks)
        for s, seg in enumerate(block.segments)
        if current.applicability[segment_key(b, s)] != "hidden"
        and any(isinstance(i, FILLABLE) and i.id not in fixed for i in seg.items)
    ]
    if ctx.mode == "initial":
        segments, publish_items = candidates, None
    else:
        segments, publish_items = select_segments(candidates, current, knowledge_view, state, ctx.trigger)

    async def one(ref: SegmentRef):
        body, index, asked = build_context(ref, knowledge_view, state.get("plan"), images, fixed, set(fixed))
        try:
            proposal = await analyze_segment(ctx.model, ctx.site_id, ref, body, ctx.routing.defaults.model)
        except ModelError as exc:
            return ref.key, None, str(exc)
        items = {i.id: i for i in ref.segment.items if i.id in asked}
        return (
            ref.key,
            validate_proposal(
                proposal,
                items=items,
                index=index,
                knowledge=knowledge_view,
                evidence=evidence,
                segment_item_ids={i.id for i in ref.segment.items},
            ),
            None,
        )

    results = await asyncio.gather(*(one(r) for r in segments))
    failed = dict(state["failed"]) | {f"segment {k}": err for k, _, err in results if err}
    return {
        "segments": [r.key for r in segments],
        "publish_items": publish_items,
        "validated": {k: v for k, v, _ in results if v},
        "failed": failed,
    }


async def verify(state: RunState, config: RunnableConfig) -> RunState:
    """Skeptic per segment, then the publication policy. A failed review leaves proposals unverified."""
    ctx = _ctx(config)
    async with get_sessionmaker()() as session:
        template = load_checklist((await checklists.latest(session, ctx.site_id)).template)
        rows = await session.scalars(
            select(models.Evidence).where(
                models.Evidence.site_id == ctx.site_id, models.Evidence.kind.in_(("photo", "keyframe"))
            )
        )
        files = {
            e.source_id: skeptic.EvidenceFile(
                e.source_id, e.kind, storage.path_for(e.storage_key), e.content_type
            )
            for e in rows
        }
    items = {i.id: i for i in template.items()}
    sources = {s.source_id: s for s in state["sources"]}
    narration = {sid: ex.narration for sid, ex in state["extractions"].items() if ex.narration}
    failed = dict(state["failed"])

    async def one(key: str, validated):
        skeptic.assign_ids(validated)
        try:
            judgments = await skeptic.review(
                ctx.model, key, validated, items=items, sources=sources, files=files, narration=narration
            )
        except ModelError as exc:
            failed[f"review {key}"] = str(exc)
            judgments = None
        return key, publication.apply_judgments(validated, judgments)

    results = await asyncio.gather(*(one(k, v) for k, v in state["validated"].items()))
    return {"validated": dict(results), "failed": failed}


async def publish(state: RunState, config: RunnableConfig) -> RunState:
    ctx = _ctx(config)
    async with get_sessionmaker()() as session:
        template = load_checklist((await checklists.latest(session, ctx.site_id)).template)
    by_key = {
        segment_key(b, s): seg
        for b, block in enumerate(template.blocks)
        for s, seg in enumerate(block.segments)
    }
    asked = {k: [i.id for i in by_key[k].items if isinstance(i, FILLABLE)] for k in state["segments"]}
    async with get_sessionmaker()() as session, session.begin():
        result = await publication.publish(
            session,
            site_id=ctx.site_id,
            run_id=ctx.run_id,
            revision=ctx.input_revision,
            mode=ctx.mode,
            asked=asked,
            validated={
                **state["validated"],
                "quality": Validated(findings=quality.findings(state["sources"], state["extractions"])),
            },
            only=state.get("publish_items"),
        )
        if not result.stale and await promise_ledger.sync_findings(
            session, ctx.site_id, ctx.run_id, ctx.input_revision
        ):
            await bump_revision(session, ctx.site_id)
    events.notify(ctx.site_id)
    if result.stale:
        return {"outcome": "stale"}
    return {}


async def finish(state: RunState, config: RunnableConfig) -> RunState:
    if state.get("outcome") == "stale":
        return {}
    return {"outcome": "partial" if state.get("failed") else "completed"}


# Linear for now; the Skeptic repair loop adds a conditional edge in T12.
NODES = [
    "prepare_sources",
    "extract",
    "keyframes",
    "resolve_entities",
    "plan_scope",
    "analyze",
    "verify",
    "publish",
    "finish",
]


# D45: the stage a node opens, in the words the UI shows. Nodes not listed work inside the stage before them.
STAGE_OF = {
    "extract": "extracting",
    "resolve_entities": "linking",
    "analyze": "analysing",
    "verify": "verifying",
    "publish": "publishing",
}


def _announced(name: str, stage: str):
    async def node(state: RunState, config: RunnableConfig) -> RunState:
        ctx = _ctx(config)
        await events.emit(ctx.site_id, ctx.run_id, ctx.input_revision, "stage.started", {"stage": stage})
        return await globals()[name](state, config)  # looked up per call so tests can wrap a node

    return node


@cache
def compiled():
    graph = StateGraph(RunState)
    module = globals()
    for name in NODES:
        graph.add_node(name, _announced(name, STAGE_OF[name]) if name in STAGE_OF else module[name])
    graph.add_edge(START, NODES[0])
    for a, b in itertools.pairwise(NODES):
        graph.add_edge(a, b)
    graph.add_edge(NODES[-1], END)
    return graph.compile()


def prompt_versions() -> dict[str, str]:
    return {
        name: prompts.load(name)[0]
        for name in [
            "baseline",
            *sorted(set(PROMPT_NAMES.values())),
            "entity_resolution",
            "planner",
            "checklist",
        ]
    }


async def run_pipeline(ctx: RunContext) -> RunResult:
    """`ctx.model` is the run's BudgetedModel (runs.service), so calls are counted even when this raises."""
    budget = ctx.model
    final = await compiled().ainvoke({}, config={"configurable": {"ctx": ctx}})
    failed = final.get("failed") or {}
    return RunResult(
        outcome=final["outcome"],
        model_calls=budget.calls,
        error="; ".join(f"{k}: {v}" for k, v in failed.items())[:500] or None,
        prompt_versions=prompt_versions(),
        failed_segments=sorted(k.split(" ", 1)[1] for k in failed if k.startswith("segment ")),
    )
