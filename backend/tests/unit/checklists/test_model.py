import copy
import json
from pathlib import Path

import pytest
from pydantic import ValidationError

from reonsight.checklists.model import load_checklist, load_example

pytestmark = pytest.mark.unit

SYNTHETIC = json.loads((Path(__file__).parents[2] / "fixtures/checklist.synthetic.json").read_text())


def test_example_round_trips_unchanged():
    checklist, raw = load_example()
    assert checklist.dump() == raw
    assert sum(1 for _ in checklist.items()) == 76
    assert len(checklist.blocks) == 4


def test_synthetic_round_trips_with_conditions():
    assert load_checklist(SYNTHETIC).dump() == SYNTHETIC


def test_unknown_item_type_is_rejected():
    data = copy.deepcopy(SYNTHETIC)
    data["blocks"][0]["segments"][0]["items"][0]["type"] = "Slider"
    with pytest.raises(ValidationError):
        load_checklist(data)


def test_unknown_field_is_rejected():
    data = copy.deepcopy(SYNTHETIC)
    data["blocks"][0]["segments"][0]["items"][0]["surprise"] = 1
    with pytest.raises(ValidationError):
        load_checklist(data)


def test_forward_reference_is_rejected():
    data = copy.deepcopy(SYNTHETIC)
    # has_pv (first item) may not depend on a later item
    data["blocks"][0]["segments"][0]["items"][0]["conditionalAction"] = {
        "action": "show",
        "condition": {"type": "partFilled", "filled": True, "itemId": "extras", "partId": "extras-wallbox"},
    }
    with pytest.raises(ValidationError, match="earlier item"):
        load_checklist(data)


def test_unknown_part_in_condition_is_rejected():
    data = copy.deepcopy(SYNTHETIC)
    data["blocks"][1]["conditionalAction"]["condition"]["partId"] = "nope"
    with pytest.raises(ValidationError, match="unknown part"):
        load_checklist(data)


def test_duplicate_item_id_is_rejected():
    data = copy.deepcopy(SYNTHETIC)
    data["blocks"][2]["segments"][0]["items"][0]["id"] = "has_pv"
    with pytest.raises(ValidationError, match="duplicate"):
        load_checklist(data)
