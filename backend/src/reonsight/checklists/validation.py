"""Answer validation per item type (ARCHITECTURE §5, D6). Raises AnswerError on anything not permitted."""

from collections.abc import Mapping
from uuid import UUID

from reonsight.checklists.model import (
    FILLABLE,
    AllowedAttachmentType,
    CheckboxItem,
    FreetextItem,
    ImageItem,
    RadioItem,
)
from reonsight.checklists.values import AnswerValue, CheckboxValue, FreetextValue, ImageValue, RadioValue

# Evidence kinds each attachment type accepts. We store no PDFs, so Pdf takes nothing.
ATTACHMENT_KINDS: dict[AllowedAttachmentType, frozenset[str]] = {
    "Image": frozenset({"photo", "keyframe"}),
    "Video": frozenset({"video"}),
    "All": frozenset({"photo", "keyframe", "video"}),
    "Both": frozenset({"photo", "keyframe"}),
    "Pdf": frozenset(),
}


class AnswerError(ValueError):
    pass


def validate_answer(item, value: AnswerValue, evidence_kinds: Mapping[UUID, str]) -> None:
    """`evidence_kinds` maps evidence IDs of this site to their kind; unknown IDs are rejected."""
    if not isinstance(item, FILLABLE):
        raise AnswerError(f"{item.type} items are never written")
    if value.type != item.type:
        raise AnswerError(f"{value.type} value for a {item.type} item")
    match item, value:
        case RadioItem(parts=parts), RadioValue(part_id=part_id):
            if part_id is not None and part_id not in {p.id for p in parts}:
                raise AnswerError(f"unknown option {part_id}")
        case CheckboxItem(parts=parts), CheckboxValue(part_ids=ids):
            if len(set(ids)) != len(ids):
                raise AnswerError("duplicate options")
            if unknown := set(ids) - {p.id for p in parts}:
                raise AnswerError(f"unknown options {sorted(unknown)}")
        case FreetextItem(), FreetextValue():
            pass
        case ImageItem(parts=parts), ImageValue(slots=slots):
            by_id = {p.id: p for p in parts}
            for part_id, evidence_ids in slots.items():
                part = by_id.get(part_id)
                if part is None:
                    raise AnswerError(f"unknown slot {part_id}")
                if len(evidence_ids) > part.maxAttachments:
                    raise AnswerError(f"slot {part_id} takes at most {part.maxAttachments}")
                if len(set(evidence_ids)) != len(evidence_ids):
                    raise AnswerError(f"duplicate evidence in slot {part_id}")
                allowed = ATTACHMENT_KINDS[part.allowedAttachmentType]
                for evidence_id in evidence_ids:
                    kind = evidence_kinds.get(evidence_id)
                    if kind is None:
                        raise AnswerError(f"unknown evidence {evidence_id}")
                    if kind not in allowed:
                        raise AnswerError(f"{kind} not allowed in a {part.allowedAttachmentType} slot")
