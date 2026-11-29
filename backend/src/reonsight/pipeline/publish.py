"""Publication (AGENT_WORKFLOWS §6 step 3): deterministic code decides what becomes `filled`, then one
revision-checked transaction writes answers, findings, clarifications and events."""

from dataclasses import dataclass, field
from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import delete, select, true
from sqlalchemy.ext.asyncio import AsyncSession

from reonsight.checklists import service as checklists
from reonsight.checklists.model import FILLABLE
from reonsight.db import models
from reonsight.pipeline.contracts import ReviewJudgment
from reonsight.pipeline.validate import Candidate, FindingCandidate, Validated
from reonsight.runs import events
from reonsight.sites.service import bump_revision, still_current

HUMAN_REVIEWED = ("accepted", "corrected")


def apply_judgments(validated: Validated, judgments: dict[str, ReviewJudgment] | None) -> Validated:
    """Every proposal gets a disposition. Unreviewed or rejected proposals are never `filled`."""
    reviewed = judgments is not None
    judgments = judgments or {}
    rejected_assertions: set[UUID] = set()
    for c in validated.answers.values():
        j = judgments.get(c.proposal_id)
        substantive = c.value is not None or c.status == "filled"
        if not substantive:
            continue
        if j is None:
            if c.status == "filled":
                c.status = "needs_human"
                c.reason = f"Not verified ({'no judgment' if reviewed else 'review failed'}). {c.reason}"
            continue
        c.reason = f"{c.reason} Skeptic: {j.reason}".strip()
        match j.judgment:
            case "supported":
                pass
            case "partially_supported" | "requires_expert":
                c.status = "needs_human"
            case "contradicted":
                c.status = "conflict"
            case "insufficient_evidence":
                c.status, c.value = "missing", None
                c.next_action = c.next_action or "Add evidence that shows this directly."
            case "incorrect_association":
                c.status, c.value = "missing", None
                rejected_assertions |= set(c.assertion_ids)
    # a rejected support invalidates everything that rests on it (dependants)
    for c in validated.answers.values():
        if c.status == "filled" and rejected_assertions & set(c.assertion_ids):
            c.status = "needs_human"
            c.reason = f"Support rejected for a related answer. {c.reason}"
    kept = []
    for f in validated.findings:
        j = judgments.get(f.proposal_id)
        if j is None or j.judgment in ("supported", "requires_expert"):
            kept.append(f)
        elif j.judgment == "partially_supported":
            f.established = False
            kept.append(f)
        else:
            validated.rejected.append(f"finding {f.title[:40]}: {j.judgment}")
    validated.findings = kept
    return validated


def only_homeowner(c: Candidate, homeowner_sources: set[str]) -> bool:
    """True when every cited source is a homeowner upload (keyframes count as their clip)."""
    sources = {e["source_id"].split("@", 1)[0] for e in c.evidence}
    return bool(sources) and sources <= homeowner_sources


@dataclass
class PublishResult:
    stale: bool = False
    changed_items: list[str] = field(default_factory=list)
    new_findings: int = 0
    new_clarifications: int = 0


def _snapshot(row: models.ItemAnswer) -> dict:
    return {
        k: getattr(row, k) for k in ("status", "value", "confidence", "source_kind", "reason", "review_state")
    }


async def publish(
    session: AsyncSession,
    *,
    site_id: UUID,
    run_id: UUID,
    revision: int,
    mode: str,
    asked: dict[str, list[str]],  # segment key → fillable item IDs asked for
    validated: dict[str, Validated],
    only: dict[str, set[str]] | None = None,
) -> PublishResult:
    """Caller owns the transaction. Returns stale=True (and writes nothing) if the input revision moved."""
    if not await still_current(session, site_id, revision):
        return PublishResult(stale=True)
    result = PublishResult()
    row = await checklists.latest(session, site_id)
    template = (await checklists.load_state(session, row)).checklist
    fillable = {i.id for i in template.items() if isinstance(i, FILLABLE)}
    answers = await checklists.answers(session, row.id)
    now = datetime.now(UTC)
    homeowner_sources = set(
        await session.scalars(
            select(models.Evidence.source_id).where(
                models.Evidence.site_id == site_id, models.Evidence.uploaded_by == "homeowner"
            )
        )
    )

    for key, item_ids in asked.items():
        v = validated.get(key)
        if v is None:  # segment failed: leave its answers as they were (a failure is not "absent")
            continue
        for item_id in item_ids:
            answer = answers.get(item_id)
            if answer is None or item_id not in fillable or answer.review_state in HUMAN_REVIEWED:
                continue  # human decisions are never overwritten by the AI
            if only is not None and item_id not in only.get(key, set()):
                continue  # incremental: unaffected items stay byte-identical (D22)
            c: Candidate | None = v.answers.get(item_id)
            if c is not None and c.status == "filled" and only_homeowner(c, homeowner_sources):
                c.status = "needs_human"  # homeowner input stays a report until a professional accepts it
                c.reason = f"Reported by the homeowner; awaiting professional acceptance. {c.reason}"
            new = (
                {
                    "status": c.status,
                    "value": c.value.model_dump(mode="json") if c.value else None,
                    "confidence": c.confidence,
                    "source_kind": c.source_kind,
                    "reason": c.reason,
                    "next_action": c.next_action,
                    "evidence": c.evidence,
                    "depends_on": c.depends_on,
                }
                if c
                else {
                    "status": "missing",
                    "value": None,
                    "confidence": None,
                    "source_kind": None,
                    "reason": "No supporting evidence found.",
                    "next_action": None,
                    "evidence": [],
                    "depends_on": [],
                }
            )
            if all(getattr(answer, k) == val for k, val in new.items()):
                continue
            if (
                answer.review_state == "rejected"
                and new["value"] is not None
                and new["value"] == answer.rejected_value
            ):
                continue  # the professional rejected exactly this value; do not propose it again
            if answer.review_state == "rejected" and new["value"] is not None:
                answer.review_state = "unreviewed"  # a different proposal is up for review again
            visible_change = (answer.status, answer.value) != (new["status"], new["value"])
            session.add(
                models.AnswerHistory(
                    site_id=site_id, answer_id=answer.id, snapshot=_snapshot(answer), actor="ai"
                )
            )
            for k, val in new.items():
                setattr(answer, k, val)
            answer.updated_by, answer.updated_at = "ai", now
            if not visible_change:  # only the reason or citations moved: no answer.published event
                continue
            result.changed_items.append(item_id)
            events.add(
                session,
                site_id=site_id,
                run_id=run_id,
                revision=revision,
                kind="answer.published",
                payload={"item_id": item_id, "status": answer.status},
            )

    proposed = [f for v in validated.values() for f in v.findings]
    for f in proposed:  # new contradicting evidence reopens review instead of overwriting (PRD §9)
        if f.kind != "conflict":
            continue
        for item_id in f.item_ids:
            answer = answers.get(item_id)
            if answer is not None and answer.review_state in HUMAN_REVIEWED:
                answer.review_state, answer.status = "reopened", "conflict"
                answer.next_action = f.next_action or "Review the new evidence against your decision."
                result.changed_items.append(item_id)
                events.add(
                    session,
                    site_id=site_id,
                    run_id=run_id,
                    revision=revision,
                    kind="answer.published",
                    payload={"item_id": item_id, "status": "conflict"},
                )
    fingerprints = {f.fingerprint for f in proposed}
    if mode == "initial":
        # findings not re-proposed are retracted unless a professional already acted on them
        await session.execute(
            delete(models.Finding)
            .where(
                models.Finding.site_id == site_id,
                models.Finding.state == "open",
                models.Finding.fingerprint.not_in(fingerprints) if fingerprints else true(),
                # promise findings have their own lifecycle (promises.ledger.sync_findings)
                models.Finding.fingerprint.not_like("promise:%"),
            )
            .execution_options(synchronize_session=False)
        )
    for f in proposed:
        result.new_findings += await _upsert_finding(session, site_id, run_id, revision, f)

    # One open question per audience and item set (D55): a re-run rewording a question does not ask it again.
    def _key(role: str, item_ids: list, question: str) -> tuple:
        return (role, tuple(sorted(map(str, item_ids)))) if item_ids else (role, question)

    asked = list(
        await session.scalars(select(models.Clarification).where(models.Clarification.site_id == site_id))
    )
    existing_questions = {q.question for q in asked}
    open_keys = {_key(q.target_role, q.item_ids, q.question) for q in asked if q.state == "open"}
    raised = {
        _key(c.target_role, c.item_ids, c.question) for v in validated.values() for c in v.clarifications
    }
    if mode == "initial":
        # like findings above: a question a full re-run no longer raises is withdrawn, unless a person asked
        # it (its event has no run) or it already went out in a follow-up
        by_run = set(
            await session.scalars(
                select(models.RunEvent.payload["clarification_id"].astext).where(
                    models.RunEvent.site_id == site_id,
                    models.RunEvent.kind == "clarification.required",
                    models.RunEvent.run_id.is_not(None),
                )
            )
        )
        followed_up = await session.scalars(
            select(models.Followup.clarification_ids).where(models.Followup.site_id == site_id)
        )
        sent = {i for ids in followed_up for i in ids}
        for q in asked:
            stale = _key(q.target_role, q.item_ids, q.question) not in raised
            if q.state == "open" and str(q.id) in by_run and str(q.id) not in sent and stale:
                await session.delete(q)
    for v in validated.values():
        for c in v.clarifications:
            key = _key(c.target_role, c.item_ids, c.question)
            if c.question in existing_questions or key in open_keys:
                continue
            existing_questions.add(c.question)
            open_keys.add(key)
            q = models.Clarification(
                site_id=site_id,
                kind=c.kind,
                question=c.question,
                options=c.options,
                unit=c.unit,
                target_role=c.target_role,
                item_ids=c.item_ids,
            )
            session.add(q)
            await session.flush()
            result.new_clarifications += 1
            events.add(
                session,
                site_id=site_id,
                run_id=run_id,
                revision=revision,
                kind="clarification.required",
                payload={"clarification_id": str(q.id), "target_role": c.target_role},
                audience="homeowner" if c.target_role == "homeowner" else "professional",
            )
    if result.changed_items or result.new_findings or result.new_clarifications:
        await bump_revision(session, site_id)
    return result


async def _upsert_finding(session, site_id, run_id, revision, f: FindingCandidate) -> int:
    row = await session.scalar(
        select(models.Finding).where(
            models.Finding.site_id == site_id, models.Finding.fingerprint == f.fingerprint
        )
    )
    fields = {
        "kind": f.kind,
        "severity": f.severity,
        "blocks_readiness": f.blocks_readiness,
        "title": f.title,
        "detail": f.detail,
        "next_action": f.next_action,
        "source_kind": f.source_kind,
        "item_ids": f.item_ids,
        "entity_ids": f.entity_ids,
        "evidence": f.evidence,
        "established": f.established,
    }
    if row is None:
        row = models.Finding(site_id=site_id, fingerprint=f.fingerprint, run_id=run_id, **fields)
        session.add(row)
        await session.flush()
        events.add(
            session,
            site_id=site_id,
            run_id=run_id,
            revision=revision,
            kind="finding.proposed",
            payload={"finding_id": str(row.id), "severity": f.severity, "kind": f.kind},
        )
        return 1
    if row.state == "open":  # a professional's accept/dismiss stands; only open findings are refreshed
        for k, val in fields.items():
            setattr(row, k, val)
    return 0
