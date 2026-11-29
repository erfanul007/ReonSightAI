"""The promise ledger (spec 2026-11-29-promise-ledger): spoken promises and readings checked against the
published checklist, plus the findings for promises that came home empty. No model call."""

import asyncio
import re
from dataclasses import dataclass, field
from datetime import datetime
from uuid import UUID

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from reonsight.checklists import service as checklists
from reonsight.checklists.model import FreetextItem, ImageItem
from reonsight.db import models
from reonsight.evidence import storage, transcripts
from reonsight.evidence.errors import EvidenceRejected
from reonsight.pipeline.validate import is_unsafe
from reonsight.promises import detect, readings
from reonsight.runs import events

FINGERPRINT_PREFIX = "promise:"
_METER_TITLE = re.compile(r"\bmeter numbers?\b", re.I)
_METER_TOKEN = re.compile(r"\d[A-Z]{3}\d{6,12}")


@dataclass
class PromiseView:
    id: str
    source_id: str
    evidence_id: UUID
    segment: int
    t_seconds: float
    quote: str
    medium: str
    subject: str
    rule: str | None
    item_ids: list[str]
    item_title: str | None
    status: str  # kept | missing | waiting | noted
    kept_evidence: list[dict] = field(default_factory=list)  # [{evidence_id, source_id}]
    shots: int = 1
    homeowner_safe: bool = False
    request_question: str | None = None
    finding_id: UUID | None = None
    clarification_id: UUID | None = None
    request_state: str | None = None  # open | answered | dismissed: the homeowner request for this photo
    homeowner_evidence: list[dict] = field(default_factory=list)  # what the homeowner sent back


@dataclass
class ReadingView:
    id: str
    source_id: str
    evidence_id: UUID
    kind: str
    value: str
    unit: str | None
    meter: str | None
    segment: int
    t_seconds: float
    quote: str
    check: str  # matches | differs | not_in_checklist | info
    item_ids: list[str] = field(default_factory=list)
    checklist_value: str | None = None


@dataclass
class Ledger:
    consultant_speaker: str | None
    analysed: bool
    promises: list[PromiseView]
    readings: list[ReadingView]

    @property
    def counts(self) -> dict[str, int]:
        out = {"promised": len(self.promises), "kept": 0, "missing": 0, "waiting": 0, "noted": 0}
        for p in self.promises:
            out[p.status] += 1
        return out


def _slot_evidence(row: models.ItemAnswer | None) -> list[str]:
    value = row.value if row is not None else None
    if not value or value.get("type") != "Image":
        return []
    return [str(e) for ids in value.get("slots", {}).values() for e in ids]


def _distance(a: str, b: str) -> int:
    """Levenshtein distance; meter IDs are short."""
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        cur = [i]
        for j, cb in enumerate(b, 1):
            cur.append(min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (ca != cb)))
        prev = cur
    return prev[-1]


async def _transcripts(session: AsyncSession, site_id: UUID) -> list[tuple[models.Evidence, list[dict]]]:
    rows = await session.scalars(
        select(models.Evidence)
        .where(
            models.Evidence.site_id == site_id,
            models.Evidence.kind == "transcript",
            models.Evidence.storage_key.is_not(None),
        )
        .order_by(models.Evidence.created_at)
    )
    out = []
    for row in rows:
        try:
            parsed = await asyncio.to_thread(transcripts.parse, storage.root() / row.storage_key)
        except EvidenceRejected, OSError:
            continue  # a broken file shows up in the evidence list; the ledger just skips it
        out.append((row, [s.model_dump() for s in parsed.segments]))
    return out


async def _analysed_since(session: AsyncSession, site_id: UUID) -> datetime | None:
    """Start of the latest analysis that finished (completed or partial)."""
    return await session.scalar(
        select(models.AnalysisRun.started_at)
        .where(
            models.AnalysisRun.site_id == site_id,
            models.AnalysisRun.status.in_(("completed", "partial")),
        )
        .order_by(models.AnalysisRun.started_at.desc())
        .limit(1)
    )


async def build(session: AsyncSession, site_id: UUID, *, analysed_now: bool = False) -> Ledger:
    """`analysed_now`: called from the publish step of a run, so this run counts as a finished analysis."""
    chosen = await checklists.list_for_site(session, site_id)
    # a site can hold a transcript before anyone picks a checklist: promises are then "noted", not an error
    state = await checklists.load_state(session, chosen[-1]) if chosen else None
    images = [i for i in state.checklist.items() if isinstance(i, ImageItem)] if state else []
    shown = {k for k, v in state.applicability.items() if v != "hidden"} if state else set()
    source_ids = {
        str(r.id): r.source_id
        for r in await session.scalars(select(models.Evidence).where(models.Evidence.site_id == site_id))
    }
    analysed_at = await _analysed_since(session, site_id)
    findings = {
        f.fingerprint: f
        for f in await session.scalars(
            select(models.Finding).where(
                models.Finding.site_id == site_id, models.Finding.fingerprint.startswith(FINGERPRINT_PREFIX)
            )
        )
    }
    asked: dict[str, models.Clarification] = {}  # item → its latest photo request
    for q in await session.scalars(
        select(models.Clarification)
        .where(models.Clarification.site_id == site_id, models.Clarification.kind == "request_photo")
        .order_by(models.Clarification.created_at)
    ):
        for item_id in q.item_ids:
            asked[item_id] = q

    promises: list[PromiseView] = []
    spoken: list[ReadingView] = []
    consultant = None
    any_analysed = analysed_now
    for row, segments in await _transcripts(session, site_id):
        said = readings.extract(segments, None)
        meter_segments = {r.segment for r in said if r.kind == "meter_number"}
        speaker, found = detect.detect(segments, meter_segments)
        consultant = consultant or speaker
        analysed = analysed_now or (
            analysed_at is not None
            and analysed_at.replace(tzinfo=None) >= row.created_at.replace(tzinfo=None)
        )
        any_analysed = any_analysed or analysed
        for p in found:
            promises.append(
                _promise_view(row, p, images, shown, state, source_ids, analysed, findings, asked)
            )
        spoken.extend(_reading_view(row, r, state) for r in said)
    promises.sort(key=lambda p: (p.source_id, p.segment))
    return Ledger(consultant, any_analysed, promises, spoken)


def _promise_view(row, p, images, shown, state, source_ids, analysed, findings, asked) -> PromiseView:
    rule = p.rule
    targets = [i for i in images if rule and rule.title and rule.title.search(i.title)]
    shown_targets = [i for i in targets if i.id in shown]
    kept = [e for i in shown_targets for e in _slot_evidence(state.rows.get(i.id))]
    if not shown_targets:
        status = "noted"
    elif kept:
        status = "kept"
    elif analysed:
        status = "missing"
    else:
        status = "waiting"
    safe = bool(rule and rule.ask and not is_unsafe(rule.ask))
    request = next((asked[i.id] for i in shown_targets if i.id in asked), None)
    sent = [str(e) for e in ((request.response or {}).get("evidence_ids") or [])] if request else []
    finding = findings.get(FINGERPRINT_PREFIX + rule.key) if rule else None
    return PromiseView(
        id=f"{row.source_id}-s{p.segment}",
        source_id=row.source_id,
        evidence_id=row.id,
        segment=p.segment,
        t_seconds=p.t_seconds,
        quote=p.quote,
        medium=p.medium,
        subject=rule.subject if rule else "Unclear subject",
        rule=rule.key if rule else None,
        item_ids=[i.id for i in shown_targets],
        item_title=shown_targets[0].title if shown_targets else None,
        status=status,
        kept_evidence=[{"evidence_id": e, "source_id": source_ids.get(e, "?")} for e in dict.fromkeys(kept)],
        shots=p.shots,
        homeowner_safe=safe and status in ("missing", "waiting"),
        request_question=rule.ask if safe else None,
        finding_id=finding.id if finding is not None and status == "missing" else None,
        clarification_id=request.id if request else None,
        request_state=request.state if request else None,
        homeowner_evidence=[{"evidence_id": e, "source_id": source_ids.get(e, "?")} for e in sent],
    )


def _reading_view(row: models.Evidence, r: readings.SpokenReading, state) -> ReadingView:
    view = ReadingView(
        id=f"{row.source_id}-s{r.segment}-{r.kind}",
        source_id=row.source_id,
        evidence_id=row.id,
        kind=r.kind,
        value=r.value,
        unit=r.unit,
        meter=r.meter,
        segment=r.segment,
        t_seconds=r.t_seconds,
        quote=r.quote,
        check="info",
    )
    if r.kind != "meter_number":
        return view
    view.check = "not_in_checklist"
    if state is None:
        return view
    fields = [
        i for i in state.checklist.items() if isinstance(i, FreetextItem) and _METER_TITLE.search(i.title)
    ]
    for item in fields:
        value = (state.rows.get(item.id).value or {}) if state.rows.get(item.id) else {}
        text = value.get("text") if value.get("type") == "Freetext" else None
        if not text:
            continue
        tokens = _METER_TOKEN.findall(re.sub(r"[\s.\-/]", "", text.upper()))
        if r.value in tokens:
            view.check, view.item_ids, view.checklist_value = "matches", [item.id], text
            return view
        if any(_distance(r.value, t) <= 2 for t in tokens):
            view.check, view.item_ids, view.checklist_value = "differs", [item.id], text
    return view


def _clock(t: float) -> str:
    minutes, seconds = divmod(int(t), 60)
    return f"{minutes}:{seconds:02d}"


async def sync_findings(session: AsyncSession, site_id: UUID, run_id: UUID | None, revision: int) -> int:
    """One `missing` finding per promised subject that came home empty (spec decision 4). A professional's
    accept or dismiss stands; an open finding whose promise is now kept is withdrawn. Returns rows changed."""
    ledger = await build(session, site_id, analysed_now=True)
    missing: dict[str, list[PromiseView]] = {}
    for p in ledger.promises:
        if p.status == "missing" and p.rule:
            missing.setdefault(FINGERPRINT_PREFIX + p.rule, []).append(p)
    existing = {
        f.fingerprint: f
        for f in await session.scalars(
            select(models.Finding).where(
                models.Finding.site_id == site_id, models.Finding.fingerprint.startswith(FINGERPRINT_PREFIX)
            )
        )
    }
    changed = 0
    stale = [f.id for fp, f in existing.items() if fp not in missing and f.state == "open"]
    if stale:
        await session.execute(delete(models.Finding).where(models.Finding.id.in_(stale)))
        changed += len(stale)
    for fp, group in missing.items():
        first = group[0]
        said = "; ".join(f"at {_clock(p.t_seconds)}: “{p.quote}”" for p in group[:3])
        fields = {
            "kind": "missing",
            "severity": "medium",
            "blocks_readiness": False,  # D24: only the trigger table blocks a handover
            "title": f"Promised on site, not in the visit: {first.subject.lower()}",
            "detail": f"The consultant said {said}. No photo or video frame is in “{first.item_title}”.",
            "next_action": (
                "Ask the homeowner for this photo, or add it yourself."
                if first.request_question
                else "Only a professional can take this safely: add it from your phone or plan it for "
                "the next visit."
            ),
            "source_kind": "reported",
            "item_ids": first.item_ids,
            "entity_ids": [],
            "evidence": [
                {
                    "evidence_id": str(p.evidence_id),
                    "source_id": p.source_id,
                    "locator": {"type": "transcript_segment", "segment": p.segment, "quote": p.quote},
                }
                for p in group
            ],
            "established": True,
        }
        row = existing.get(fp)
        if row is None:
            row = models.Finding(site_id=site_id, fingerprint=fp, run_id=run_id, **fields)
            session.add(row)
            await session.flush()
            events.add(
                session,
                site_id=site_id,
                run_id=run_id,
                revision=revision,
                kind="finding.proposed",
                payload={"finding_id": str(row.id), "severity": "medium", "kind": "missing"},
            )
            changed += 1
        elif row.state == "open":
            for k, val in fields.items():
                setattr(row, k, val)
    return changed
