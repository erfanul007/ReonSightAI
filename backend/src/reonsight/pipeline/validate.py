"""validate_candidates (AGENT_WORKFLOWS §6 step 1): structure is checked by code before the Skeptic."""

import hashlib
import re
from dataclasses import dataclass, field
from uuid import UUID

from reonsight.checklists.model import FILLABLE, CheckboxItem, FreetextItem, ImageItem, RadioItem
from reonsight.checklists.validation import AnswerError, validate_answer
from reonsight.checklists.values import AnswerValue, CheckboxValue, FreetextValue, ImageValue, RadioValue
from reonsight.knowledge.graph import SiteKnowledge
from reonsight.pipeline.contracts import AnalysisProposal
from reonsight.pipeline.stages.analyst import AssertionIndex

# Findings these triggers raise block an approved handover until a professional resolves them (D24).
BLOCKING_TRIGGERS = {"asbestos_suspected", "meter_cabinet_replacement", "main_fuse_unknown"}
KNOWN_TRIGGERS = BLOCKING_TRIGGERS | {
    "no_hot_water_tank",
    "roof_obstacles",
    "existing_installation",
    "indoor_access_risk",
    "outdoor_noise_distance",
}
SOURCE_RANK = {"visual_observation": 0, "reported": 1, "inferred": 2, "external": 3}

# Never ask a homeowner for unsafe evidence (PRD §9).
_UNSAFE = [
    re.compile(r"\b(open|remove|unscrew|take off)\b.{0,40}\b(cabinet|cover|panel|fuse|box|meter)", re.I),
    re.compile(r"\b(climb|ladder|go up|get on)\b.{0,30}\b(roof|attic hatch)|\bon the roof\b", re.I),
    re.compile(
        r"\b(touch|break|drill|cut|scrape|sample)\b.{0,40}\b(asbestos|fibre|fiber|eternit|roof sheet)", re.I
    ),
]


def is_unsafe(question: str) -> bool:
    return any(p.search(question) for p in _UNSAFE)


@dataclass
class Candidate:
    item_id: str
    value: AnswerValue | None
    status: str
    confidence: float
    reason: str
    next_action: str | None
    assertion_ids: list[UUID]
    evidence: list[dict]  # EvidenceRef dicts
    source_kind: str | None
    depends_on: list[str]
    proposal_id: str = ""


@dataclass
class FindingCandidate:
    kind: str
    severity: str
    trigger: str | None
    blocks_readiness: bool
    title: str
    detail: str
    item_ids: list[str]
    entity_ids: list[str]
    assertion_ids: list[UUID]
    evidence: list[dict]
    established: bool
    next_action: str | None
    source_kind: str
    proposal_id: str = ""

    @property
    def fingerprint(self) -> str:
        """Same issue across runs → same row: readable subject, then a short digest of the items."""
        subject = self.trigger or f"{self.kind}:{re.sub(r'\W+', ' ', self.title.lower()).strip()[:60]}"
        items = hashlib.sha256(",".join(sorted(self.item_ids)).encode()).hexdigest()[:16]
        return f"{subject}|{items}"


@dataclass
class ClarificationCandidate:
    kind: str
    question: str
    options: list[dict]
    target_role: str
    item_ids: list[str]
    unit: str | None = None


def clarification_options(kind: str, texts: list[str]) -> list[dict]:
    """Stored options; choice questions always offer "I don't know" (other kinds use the `unknown` flag)."""
    options = [{"id": f"o{i}", "text": t[:200]} for i, t in enumerate(texts[:10], 1)]
    if kind in ("single_choice", "multiple_choice"):
        options.append({"id": "unknown", "text": "I don't know"})
    return options


@dataclass
class Validated:
    answers: dict[str, Candidate] = field(default_factory=dict)
    findings: list[FindingCandidate] = field(default_factory=list)
    clarifications: list[ClarificationCandidate] = field(default_factory=list)
    rejected: list[str] = field(default_factory=list)


@dataclass
class EvidenceInfo:
    id: UUID
    source_id: str
    kind: str


def _refs(refs: list[str], index: AssertionIndex, out: Validated, what: str) -> list[UUID]:
    ids = []
    for ref in dict.fromkeys(refs):
        if ref in index.by_ref:
            ids.append(index.by_ref[ref])
        else:
            out.rejected.append(f"{what}: unknown assertion ref {ref}")
    return ids


def _evidence_of(
    assertion_ids: list[UUID], knowledge: SiteKnowledge
) -> tuple[list[dict], set[str], str | None]:
    by_id = {a.id: a for a in knowledge.assertions}
    refs, sources, kinds = [], set(), []
    for aid in assertion_ids:
        a = by_id[aid]
        kinds.append(a.source_kind)
        for ev in a.evidence:
            ref = {
                "evidence_id": str(ev["evidence_id"]),
                "source_id": ev["source_id"],
                "locator": ev["locator"],
            }
            if ref not in refs:
                refs.append(ref)
            sources.add(ev["source_id"])
    kind = min(kinds, key=SOURCE_RANK.get) if kinds else None
    return refs, sources, kind


def validate_proposal(
    proposal: AnalysisProposal,
    *,
    items: dict,  # item_id → template item, only the items this segment asked for
    index: AssertionIndex,
    knowledge: SiteKnowledge,
    evidence: dict[str, EvidenceInfo],  # source_id → info, this site only
    segment_item_ids: set[str] | None = None,  # findings may also name items fixed by a professional
) -> Validated:
    out = Validated()
    kinds = {e.id: e.kind for e in evidence.values()}

    for ans in proposal.answers:
        item = items.get(ans.item_id)
        if item is None or not isinstance(item, FILLABLE) or isinstance(item, ImageItem):
            out.rejected.append(f"answer {ans.item_id}: not a fillable item of this segment")
            continue
        match item:
            case RadioItem():
                if len(ans.part_ids) > 1:
                    out.rejected.append(f"answer {ans.item_id}: Radio takes one option")
                    continue
                value = RadioValue(part_id=ans.part_ids[0] if ans.part_ids else None)
            case CheckboxItem():
                value = CheckboxValue(part_ids=ans.part_ids)
            case FreetextItem():
                if ans.part_ids:
                    out.rejected.append(f"answer {ans.item_id}: Freetext takes text, not options")
                    continue
                value = FreetextValue(text=(ans.text or "").strip()) if (ans.text or "").strip() else None
        if value is not None:
            try:
                validate_answer(item, value, kinds)
            except AnswerError as exc:
                out.rejected.append(f"answer {ans.item_id}: {exc}")
                continue
        assertion_ids = _refs(ans.assertion_refs, index, out, f"answer {ans.item_id}")
        refs, sources, kind = _evidence_of(assertion_ids, knowledge)
        empty = value is None or value == RadioValue(part_id=None) or value == CheckboxValue(part_ids=[])
        status = ans.status
        if status == "filled" and (empty or not assertion_ids):
            status = "missing" if empty else "needs_human"  # no evidence, no "filled"
        if empty and status != "conflict":
            value = None
        entity_ids = {
            str(a.entity_id) for a in knowledge.assertions if a.id in set(assertion_ids) and a.entity_id
        }
        out.answers[ans.item_id] = Candidate(
            item_id=ans.item_id,
            value=value,
            status=status,
            confidence=ans.confidence,
            reason=ans.reason[:500],
            next_action=ans.next_action,
            assertion_ids=assertion_ids,
            evidence=refs,
            source_kind=kind,
            depends_on=sorted(entity_ids | {str(a) for a in assertion_ids} | sources),
        )

    slots: dict[str, dict[str, list[str]]] = {}
    for img in proposal.image_assignments:
        item = items.get(img.item_id)
        if not isinstance(item, ImageItem):
            out.rejected.append(f"image {img.item_id}: not an Image item of this segment")
            continue
        known = [s for s in dict.fromkeys(img.source_ids) if s in evidence]
        out.rejected += [
            f"image {img.item_id}: unknown source {s}" for s in img.source_ids if s not in evidence
        ]
        slots.setdefault(img.item_id, {}).setdefault(img.part_id, []).extend(
            s for s in known if s not in slots.get(img.item_id, {}).get(img.part_id, [])
        )
    for item_id, by_part in slots.items():
        item = items[item_id]
        value = ImageValue(slots={})
        for part_id, srcs in by_part.items():  # each slot on its own: one bad slot does not void the others
            slot = ImageValue(slots={part_id: [evidence[s].id for s in srcs]})
            try:
                validate_answer(item, slot, kinds)
            except AnswerError as exc:
                out.rejected.append(f"image {item_id}: {exc}")
                by_part[part_id] = []
                continue
            value.slots.update(slot.slots)
        sources = {s for srcs in by_part.values() for s in srcs}
        required = [p.id for p in item.parts if p.required]
        complete = all(value.slots.get(p) for p in required) if required else bool(value.slots)
        out.answers[item_id] = Candidate(
            item_id=item_id,
            value=value if value.slots else None,
            status="filled" if complete else "missing",
            confidence=0.8,
            reason="; ".join(i.reason for i in proposal.image_assignments if i.item_id == item_id)[:500],
            next_action=None if complete else "Upload a photo for each required slot.",
            assertion_ids=[],
            source_kind="visual_observation",
            evidence=[
                {"evidence_id": str(evidence[s].id), "source_id": s, "locator": {"type": "whole_image"}}
                for s in sorted(sources)
            ],
            depends_on=sorted(sources),
        )

    for f in proposal.findings:
        trigger = f.trigger if f.trigger in KNOWN_TRIGGERS else None
        known_items = set(items) | (segment_item_ids or set())
        bad_items = [i for i in f.item_ids if i not in known_items]
        assertion_ids = _refs(f.assertion_refs, index, out, f"finding {f.title[:30]}")
        refs, _, kind = _evidence_of(assertion_ids, knowledge)
        if f.kind != "missing" and not assertion_ids:
            out.rejected.append(f"finding {f.title[:40]}: no evidence")  # a missing-flag names what is absent
            continue
        entity_ids = sorted(
            {str(a.entity_id) for a in knowledge.assertions if a.id in set(assertion_ids) and a.entity_id}
        )
        out.findings.append(
            FindingCandidate(
                kind=f.kind,
                severity=f.severity,
                trigger=trigger,
                blocks_readiness=trigger in BLOCKING_TRIGGERS,
                title=f.title[:200],
                detail=f.detail[:1000],
                item_ids=[i for i in f.item_ids if i not in bad_items],
                entity_ids=entity_ids,
                assertion_ids=assertion_ids,
                evidence=refs,
                established=f.established,
                next_action=f.next_action,
                source_kind=kind or "inferred",
            )
        )

    for c in proposal.clarifications:
        if c.target_role == "homeowner" and is_unsafe(c.question):
            out.rejected.append(f"clarification dropped as unsafe: {c.question[:60]}")
            continue
        out.clarifications.append(
            ClarificationCandidate(
                c.kind,
                c.question[:500],
                clarification_options(c.kind, c.options),
                c.target_role,
                [i for i in c.item_ids if i in items],
                c.unit if c.kind == "measurement" else None,
            )
        )
    return out
