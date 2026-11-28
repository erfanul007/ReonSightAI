import json
from pathlib import Path
from uuid import uuid4

import pytest

from reonsight.checklists.model import load_checklist
from reonsight.checklists.validation import AnswerError, validate_answer
from reonsight.checklists.values import CheckboxValue, FreetextValue, ImageValue, RadioValue

pytestmark = pytest.mark.unit

CHECKLIST = load_checklist(
    json.loads((Path(__file__).parents[2] / "fixtures/checklist.synthetic.json").read_text())
)
PHOTO, KEYFRAME, VIDEO = uuid4(), uuid4(), uuid4()
KINDS = {PHOTO: "photo", KEYFRAME: "keyframe", VIDEO: "video"}


def ok(item_id, value):
    validate_answer(CHECKLIST.item(item_id), value, KINDS)


def bad(item_id, value, match):
    with pytest.raises(AnswerError, match=match):
        validate_answer(CHECKLIST.item(item_id), value, KINDS)


def test_radio():
    ok("has_pv", RadioValue(part_id="has_pv-yes"))
    ok("has_pv", RadioValue(part_id=None))
    bad("has_pv", RadioValue(part_id="invented"), "unknown option")


def test_checkbox_subset():
    ok("extras", CheckboxValue(part_ids=["extras-wallbox", "extras-battery"]))
    bad("extras", CheckboxValue(part_ids=["extras-wallbox", "extras-wallbox"]), "duplicate")
    bad("extras", CheckboxValue(part_ids=["extras-pool"]), "unknown options")


def test_freetext_and_type_mismatch():
    ok("pv_size", FreetextValue(text="about 8 kWp"))
    bad("pv_size", RadioValue(part_id=None), "Radio value for a Freetext item")


def test_image_slots():
    ok("roof_photo", ImageValue(slots={"roof_photo-main": [PHOTO, KEYFRAME], "roof_photo-clip": [VIDEO]}))
    bad("roof_photo", ImageValue(slots={"roof_photo-main": [PHOTO, KEYFRAME, uuid4()]}), "at most 2")
    bad("roof_photo", ImageValue(slots={"roof_photo-main": [VIDEO]}), "video not allowed")
    bad("roof_photo", ImageValue(slots={"roof_photo-clip": [KEYFRAME]}), "keyframe not allowed")
    bad("roof_photo", ImageValue(slots={"invented": [PHOTO]}), "unknown slot")
    bad("roof_photo", ImageValue(slots={"roof_photo-main": [uuid4()]}), "unknown evidence")


def test_signature_and_display_items_are_never_written():
    bad("sig", FreetextValue(text="signed"), "never written")
