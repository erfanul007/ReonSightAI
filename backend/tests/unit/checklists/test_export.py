import pytest

from reonsight.checklists.conditions import evaluate
from reonsight.checklists.export import export_answers
from reonsight.checklists.model import load_example
from reonsight.checklists.values import FreetextValue, RadioValue

pytestmark = pytest.mark.unit


def test_export_keeps_template_order_and_only_answered_items():
    checklist, _ = load_example()
    items = [i for i in checklist.items() if i.type in ("Radio", "Freetext")]
    radio = next(i for i in items if i.type == "Radio")
    text = next(i for i in items if i.type == "Freetext")
    values = {text.id: FreetextValue(text="x"), radio.id: RadioValue(part_id=radio.parts[0].id)}
    exported = export_answers(checklist, values, evaluate(checklist, values))
    order = [i.id for i in checklist.items()]
    assert list(exported) == sorted(exported, key=order.index)
    assert set(exported) == {radio.id, text.id}
