"""D29: each clarification kind renders as valid-looking A2UI v0.9 messages with an "I don't know" path."""

from uuid import uuid4

import pytest

from reonsight.collaboration.a2ui import render
from reonsight.db import models

pytestmark = pytest.mark.unit


def q(kind, options=(), unit=None):
    return models.Clarification(
        id=uuid4(),
        kind=kind,
        question="What is it?",
        options=list(options),
        unit=unit,
        target_role="homeowner",
        item_ids=[],
    )


@pytest.mark.parametrize(
    "kind", ["single_choice", "multiple_choice", "measurement", "request_photo", "free_text"]
)
def test_structure(kind):
    row = q(kind, [{"id": "o1", "text": "Yes"}, {"id": "unknown", "text": "I don't know"}], unit="A")
    create, update, data = render(row)
    assert {m["version"] for m in (create, update, data)} == {"v0.9"}
    surface = create["createSurface"]["surfaceId"]
    assert update["updateComponents"]["surfaceId"] == surface == data["updateDataModel"]["surfaceId"]
    components = update["updateComponents"]["components"]
    ids = [c["id"] for c in components]
    assert len(ids) == len(set(ids)) and "root" in ids
    by_id = dict(zip(ids, components, strict=True))
    for c in components:  # every reference resolves
        for child in [*c.get("children", []), *([c["child"]] if "child" in c else [])]:
            assert child in by_id
    events = [c["action"]["event"] for c in components if c["component"] == "Button"]
    assert any(e["context"].get("unknown") is True for e in events)
    assert all(e["context"]["clarification_id"] == str(row.id) for e in events)


def test_choice_options_exclude_unknown_and_measurement_shows_unit():
    picker = render(q("single_choice", [{"id": "o1", "text": "Yes"}, {"id": "unknown", "text": "?"}]))[1]
    comp = next(c for c in picker["updateComponents"]["components"] if c["component"] == "ChoicePicker")
    assert comp["options"] == [{"label": "Yes", "value": "o1"}]
    field = render(q("measurement", unit="A"))[1]
    comp = next(c for c in field["updateComponents"]["components"] if c["component"] == "TextField")
    assert comp["label"] == "Value (A)"
