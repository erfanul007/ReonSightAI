"""Show/hide evaluation (ARCHITECTURE §5): one forward pass, unknown controlling answers give `pending`."""

from collections.abc import Mapping

from reonsight.checklists.model import Checklist, ConditionalAction
from reonsight.checklists.values import AnswerValue, CheckboxValue, ImageValue, RadioValue
from reonsight.vocab import Applicability


def block_key(b: int) -> str:
    return f"b{b}"


def segment_key(b: int, s: int) -> str:
    return f"b{b}.s{s}"


def _part_filled(value: AnswerValue | None, part_id: str) -> bool | None:
    """True/False when known, None when the controlling answer is unknown."""
    match value:
        case None:
            return None
        case RadioValue(part_id=selected):
            return None if selected is None else selected == part_id
        case CheckboxValue(part_ids=ids):
            return part_id in ids
        case ImageValue(slots=slots):
            return bool(slots.get(part_id))
    return None


def _own(action: ConditionalAction | None, values, applicability) -> Applicability:
    if action is None:
        return "shown"
    cond = action.condition
    controller = applicability[cond.itemId]
    if controller == "hidden":
        filled: bool | None = False  # parts of a hidden item count as not filled
    elif controller == "pending":
        filled = None
    else:
        filled = _part_filled(values.get(cond.itemId), cond.partId)
    if filled is None:
        return "pending"
    holds = filled == cond.filled
    return "shown" if holds == (action.action == "show") else "hidden"


def _combine(parent: Applicability, own: Applicability) -> Applicability:
    if "hidden" in (parent, own):
        return "hidden"
    if "pending" in (parent, own):
        return "pending"
    return "shown"


def evaluate(checklist: Checklist, values: Mapping[str, AnswerValue | None]) -> dict[str, Applicability]:
    """Applicability keyed by block key, segment key and item ID."""
    result: dict[str, Applicability] = {}
    for b, block in enumerate(checklist.blocks):
        block_state = _own(block.conditionalAction, values, result)
        result[block_key(b)] = block_state
        for s, segment in enumerate(block.segments):
            seg_state = _combine(block_state, _own(segment.conditionalAction, values, result))
            result[segment_key(b, s)] = seg_state
            for item in segment.items:
                result[item.id] = _combine(seg_state, _own(item.conditionalAction, values, result))
    return result


def structure_keys(checklist: Checklist) -> list[str]:
    """Block and segment keys in display order."""
    keys = []
    for b, block in enumerate(checklist.blocks):
        keys.append(block_key(b))
        keys.extend(segment_key(b, s) for s in range(len(block.segments)))
    return keys
