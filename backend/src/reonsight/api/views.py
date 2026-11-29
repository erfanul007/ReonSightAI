"""ORM rows → API schemas. Routes stay thin; this is the only mapping layer."""

from reonsight.api.schemas import checklists as cs
from reonsight.api.schemas import sites as ss
from reonsight.api.schemas.clarifications import Clarification
from reonsight.api.schemas.evidence import DerivedFrom, Evidence
from reonsight.api.schemas.findings import Finding
from reonsight.api.schemas.handovers import Handover
from reonsight.api.schemas.runs import Run
from reonsight.checklists.conditions import structure_keys
from reonsight.checklists.model import FILLABLE
from reonsight.checklists.service import ANSWER_VALUE, ChecklistState
from reonsight.db import models
from reonsight.vocab import EvidenceRef, confidence_label


def site(row: models.Site) -> ss.Site:
    return ss.Site.model_validate(row, from_attributes=True)


def visit(row: models.Visit) -> ss.Visit:
    return ss.Visit.model_validate(row, from_attributes=True)


def run(row: models.AnalysisRun) -> Run:
    return Run.model_validate(row, from_attributes=True)


def item_state(item, row: models.ItemAnswer | None, applicability) -> cs.ItemState:
    if row is None or not isinstance(item, FILLABLE):
        return cs.ItemState(
            item_id=item.id,
            item_type=item.type,
            applicability=applicability,
            status=None,
            review_state="unreviewed",
            value=None,
            confidence=None,
            confidence_label=None,
            source_kind=None,
            reason=None,
            next_action=None,
            evidence=[],
            finding_ids=[],
            updated_by=None,
            updated_at=None,
        )
    return cs.ItemState(
        item_id=item.id,
        item_type=item.type,
        applicability=applicability,
        status=row.status,
        review_state=row.review_state,
        value=ANSWER_VALUE.validate_python(row.value) if row.value is not None else None,
        confidence=row.confidence,
        confidence_label=confidence_label(row.confidence),
        source_kind=row.source_kind,
        reason=row.reason,
        next_action=row.next_action,
        evidence=[EvidenceRef.model_validate(ref) for ref in row.evidence],
        finding_ids=[],
        updated_by=row.updated_by,
        updated_at=row.updated_at,
    )


def checklist(state: ChecklistState, site_revision: int, finding_ids_by_item=None) -> cs.ChecklistView:
    finding_ids_by_item = finding_ids_by_item or {}
    items = []
    for item in state.checklist.items():
        view = item_state(item, state.rows.get(item.id), state.applicability[item.id])
        view.finding_ids = finding_ids_by_item.get(item.id, [])
        items.append(view)
    return cs.ChecklistView(
        id=state.row.id,
        site_id=state.row.site_id,
        revision=site_revision,
        template=state.row.template,
        applicability={k: state.applicability[k] for k in structure_keys(state.checklist)},
        items=items,
        readiness=state.readiness,
    )


def evidence(row: models.Evidence) -> Evidence:
    derived = (
        DerivedFrom(evidence_id=row.derived_from_id, t_seconds=row.derived_t_seconds)
        if row.derived_from_id
        else None
    )
    return Evidence(
        id=row.id,
        site_id=row.site_id,
        visit_id=row.visit_id,
        source_id=row.source_id,
        kind=row.kind,
        filename=row.filename,
        content_type=row.content_type,
        size_bytes=row.size_bytes,
        sha256=row.sha256,
        duration_seconds=row.duration_seconds,
        derived_from=derived,
        clarification_id=row.clarification_id,
        uploaded_by=row.uploaded_by,
        processing=row.processing,
        processing_error=(row.meta or {}).get("error") if row.processing == "failed" else None,
        created_at=row.created_at,
    )


def finding(row: models.Finding) -> Finding:
    return Finding.model_validate(row, from_attributes=True)


def clarification(row: models.Clarification, zone: str | None = None) -> Clarification:
    return Clarification.model_validate(row, from_attributes=True).model_copy(update={"zone": zone})


def handover(row: models.Handover) -> Handover:
    return Handover.model_validate(
        {
            **{
                k: getattr(row, k)
                for k in ("id", "site_id", "checklist_id", "revision", "note", "approved_by", "approved_at")
            },
            "readiness": row.readiness,
        }
    )
