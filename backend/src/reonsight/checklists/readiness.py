"""Readiness (D24): no open blocking finding and no shown or pending required item unresolved."""

from collections.abc import Iterable, Mapping
from uuid import UUID

from reonsight.checklists.model import CheckboxItem, Checklist, FreetextItem, ImageItem, RadioItem
from reonsight.vocab import Applicability, Readiness, Status


def is_required(item) -> bool:
    match item:
        case RadioItem(required=r) | FreetextItem(required=r):
            return r
        case CheckboxItem(parts=parts) | ImageItem(parts=parts):
            return any(p.required for p in parts)
    return False  # signatures are human-only and display items have nothing to fill


def readiness(
    checklist: Checklist,
    statuses: Mapping[str, Status | None],
    applicability: Mapping[str, Applicability],
    open_blocking_finding_ids: Iterable[UUID],
) -> Readiness:
    unresolved = [
        item.id
        for item in checklist.items()
        if is_required(item)
        and applicability.get(item.id) != "hidden"
        # pending counts as unresolved: applicability is not established yet (PRD §8)
        and (applicability.get(item.id) == "pending" or statuses.get(item.id) in ("missing", "conflict"))
    ]
    blocking = list(open_blocking_finding_ids)
    return Readiness(
        ready=not blocking and not unresolved,
        blocking_finding_ids=blocking,
        unresolved_required_item_ids=unresolved,
    )
