import json
from pathlib import Path
from uuid import uuid4

import pytest

from reonsight.checklists.conditions import evaluate
from reonsight.checklists.model import load_checklist, load_example
from reonsight.checklists.values import CheckboxValue, ImageValue, RadioValue

pytestmark = pytest.mark.unit

CHECKLIST = load_checklist(
    json.loads((Path(__file__).parents[2] / "fixtures/checklist.synthetic.json").read_text())
)


def test_unknown_controller_gives_pending_not_hidden():
    state = evaluate(CHECKLIST, {})
    assert state["pv_size"] == "pending"
    assert state["b0.s1"] == "pending" and state["wb_location"] == "pending"
    assert state["b1"] == "pending"
    assert state["b2"] == "pending"
    assert state["has_pv"] == "shown"


@pytest.mark.parametrize(("selected", "expected"), [("has_pv-yes", "shown"), ("has_pv-no", "hidden")])
def test_radio_show(selected, expected):
    assert evaluate(CHECKLIST, {"has_pv": RadioValue(part_id=selected)})["pv_size"] == expected


def test_radio_without_selection_is_pending():
    assert evaluate(CHECKLIST, {"has_pv": RadioValue(part_id=None)})["pv_size"] == "pending"


@pytest.mark.parametrize(
    ("ticked", "segment", "battery_block"),
    [
        (["extras-wallbox"], "shown", "hidden"),  # battery not ticked → hide (filled == False holds)
        (["extras-battery"], "hidden", "shown"),
        ([], "hidden", "hidden"),
    ],
)
def test_checkbox_show_and_hide(ticked, segment, battery_block):
    state = evaluate(CHECKLIST, {"extras": CheckboxValue(part_ids=ticked)})
    assert state["b0.s1"] == segment
    assert state["wb_location"] == segment  # inherited from the segment
    assert state["b1"] == battery_block
    assert state["bat_place"] == battery_block  # inherited from the block


@pytest.mark.parametrize(("uploads", "expected"), [([uuid4()], "shown"), ([], "hidden")])
def test_image_part_filled(uploads, expected):
    state = evaluate(CHECKLIST, {"roof_photo": ImageValue(slots={"roof_photo-main": uploads})})
    assert state["b2"] == expected and state["roof_ok"] == expected


def test_parts_of_hidden_item_count_as_not_filled():
    data = json.loads((Path(__file__).parents[2] / "fixtures/checklist.synthetic.json").read_text())
    items = data["blocks"][0]["segments"][0]["items"]
    # extras is only shown when has_pv = yes; wb segment shows when extras-wallbox is filled
    items[2]["conditionalAction"] = {
        "action": "show",
        "condition": {"type": "partFilled", "filled": True, "itemId": "has_pv", "partId": "has_pv-yes"},
    }
    checklist = load_checklist(data)
    values = {"has_pv": RadioValue(part_id="has_pv-no"), "extras": CheckboxValue(part_ids=["extras-wallbox"])}
    state = evaluate(checklist, values)
    assert state["extras"] == "hidden"
    assert state["b0.s1"] == "hidden"


def test_example_without_conditions_is_all_shown():
    checklist, _ = load_example()
    assert set(evaluate(checklist, {}).values()) == {"shown"}
