"""D28: code keeps only copilot output that points at real items, sources and entities."""

from uuid import uuid4

import pytest

from reonsight.checklists.model import RadioItem, load_example
from reonsight.pipeline.contracts import CopilotProposal
from reonsight.pipeline.stages.copilot import NO_EVIDENCE, Context, validate_reply

pytestmark = pytest.mark.unit

EXAMPLE, _ = load_example()
RADIO = next(i for i in EXAMPLE.items() if isinstance(i, RadioItem))
PHOTO = {"evidence_id": str(uuid4()), "source_id": "photo-04", "locator": {"type": "whole_image"}}
LINE = {
    "evidence_id": str(uuid4()),
    "source_id": "transcript-01",
    "locator": {"type": "transcript_segment", "segment": 12, "quote": "fuses are old"},
}
ENTITY = uuid4()


def ctx() -> Context:
    return Context(
        body="",
        items={RADIO.id: RADIO},
        sources={"photo-04": PHOTO, "transcript-01#12": LINE},
        entities={"e1": ENTITY},
    )


def reply(**kw):
    return validate_reply(CopilotProposal.model_validate({"answer": "It is old.", **kw}), ctx())


def test_valid_citations_and_actions_are_kept_with_canonical_ids():
    r, dropped = reply(
        citations=["photo-04", 'transcript-01#12 "fuses are old"', "photo-04"],
        actions=[
            {"type": "focus_item", "item_id": RADIO.id},
            {"type": "open_evidence", "source": "transcript-01#12"},
            {"type": "highlight_entity", "entity": "e1"},
            {"type": "lookup_references", "entity": "e1"},
            {"type": "propose_correction", "item_id": RADIO.id, "part_ids": [RADIO.parts[0].id]},
        ],
    )
    assert dropped == []
    assert [c.source_id for c in r.citations] == ["photo-04", "transcript-01"]
    assert r.citations[1].locator.segment == 12
    assert [a.type for a in r.actions] == [
        "focus_item",
        "open_evidence",
        "highlight_entity",
        "lookup_references",
        "propose_correction",
    ]
    assert r.actions[2].entity_id == ENTITY and r.answer == "It is old."


def test_invented_ids_and_invalid_values_are_dropped():
    r, dropped = reply(
        citations=["photo-99"],
        unknowns=["main fuse rating"],
        actions=[
            {"type": "focus_item", "item_id": "invented"},
            {"type": "open_evidence", "source": "photo-99"},
            {"type": "highlight_entity", "entity": "e9"},
            {"type": "propose_correction", "item_id": RADIO.id, "part_ids": ["invented"]},
        ],
    )
    assert r.citations == [] and r.actions == [] and len(dropped) == 5
    assert r.unknowns == ["main fuse rating"]
    assert r.answer == "It is old."  # unknowns are an honest answer


def test_uncited_answer_becomes_the_fallback():
    r, _ = reply(citations=["photo-99"])
    assert r.answer == NO_EVIDENCE


def test_unsafe_homeowner_question_is_dropped_safe_one_kept():
    unsafe = {
        "kind": "request_photo",
        "question": "Please open the meter cabinet cover",
        "target_role": "homeowner",
    }
    safe = {
        "kind": "measurement",
        "question": "What is the main fuse rating?",
        "unit": "A",
        "target_role": "professional",
        "item_ids": [RADIO.id, "invented"],
    }
    r, dropped = reply(
        citations=["photo-04"],
        actions=[
            {"type": "propose_clarification", "clarification": unsafe},
            {"type": "propose_clarification", "clarification": safe},
        ],
    )
    assert len(r.actions) == 1 and "unsafe" in dropped[0]
    draft = r.actions[0].draft
    assert draft.kind == "measurement" and draft.unit == "A" and draft.item_ids == [RADIO.id]


def test_suggestions_are_trimmed_deduped_and_capped_at_three():
    r, _ = reply(
        citations=["photo-04"],
        suggestions=[" What blocks planning? ", "what blocks planning?", "", "x" * 81, "B?", "C?", "D?"],
    )
    assert r.suggestions == ["What blocks planning?", "B?", "C?"]
