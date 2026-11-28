"""Export answers keyed by item and part ID next to the unchanged template (ARCHITECTURE §5)."""

from collections.abc import Mapping

from reonsight.checklists.model import FILLABLE, Checklist
from reonsight.checklists.values import AnswerValue
from reonsight.vocab import Applicability


def export_answers(
    checklist: Checklist,
    values: Mapping[str, AnswerValue | None],
    applicability: Mapping[str, Applicability],
) -> dict[str, AnswerValue]:
    """Answers for fillable, non-hidden items that have a value, in template order."""
    return {
        item.id: values[item.id]
        for item in checklist.items()
        if isinstance(item, FILLABLE)
        and applicability.get(item.id) != "hidden"
        and values.get(item.id) is not None
    }
