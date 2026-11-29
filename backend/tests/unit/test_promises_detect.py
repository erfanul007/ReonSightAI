"""Promise ledger (spec 2026-11-29-promise-ledger): spoken photo promises found and resolved in code."""

import json
from pathlib import Path

import pytest

from reonsight.checklists.model import ImageItem, load_example
from reonsight.pipeline.validate import is_unsafe
from reonsight.promises import detect, readings

pytestmark = pytest.mark.unit

ROOT = Path(__file__).resolve().parents[3]
GROUND_TRUTH = json.loads((Path(__file__).parents[1] / "fixtures/promises_ground_truth.json").read_text())


def visit(name: str) -> list[dict]:
    return json.loads((ROOT / f"evaluation/fixtures/{name}/inputs/transcript.json").read_text())["segments"]


def promises(name: str):
    segments = visit(name)
    meters = {r.segment for r in readings.extract(segments, None) if r.kind == "meter_number"}
    return detect.detect(segments, meters)


@pytest.mark.parametrize("name", ["V1", "V2", "V3"])
def test_every_hand_labelled_promise_is_found_and_resolved(name):
    speaker, found = promises(name)
    assert speaker == "Speaker 1"
    got = {str(p.segment): (p.rule.key if p.rule else None) for p in found}
    assert got == GROUND_TRUTH[name]


def test_retakes_and_continuations():
    _, v3 = promises("V3")
    meter = next(p for p in v3 if p.segment == 124)
    assert meter.shots == 2 and meter.retakes == [125]  # "Glare from the lamp. One more from the side."
    _, v2 = promises("V2")
    by_segment = {p.segment: p for p in v2}
    assert by_segment[111].medium == "video"  # "I'll film it so the planner can see."
    assert (
        by_segment[212].rule.key == "penetration_outside"
    )  # "And one of the outside spot for the core hole"
    assert 40 not in by_segment  # "I can even show you a video" is not a promise


@pytest.mark.parametrize(
    "text",
    [
        "I didn't take photos back then.",
        "We never took a picture of it.",
        "I can show you a photo of a customer's system.",
        "What did the picture show?",
    ],
)
def test_not_a_promise(text):
    segments = [
        {"timeSeconds": 1.0, "speaker": "A", "text": "Let me get a picture of the boiler."},
        {"timeSeconds": 2.0, "speaker": "A", "text": text},
    ]
    _, found = detect.detect(segments)
    assert [p.segment for p in found] == [0]


def test_the_consultant_is_the_speaker_who_announces_the_shots():
    segments = [
        {"timeSeconds": 1.0, "speaker": "Speaker 2", "text": "Coffee?"},
        {"timeSeconds": 2.0, "speaker": "Speaker 1", "text": "Let me take a photo of the meter."},
        {"timeSeconds": 3.0, "speaker": "Speaker 2", "text": "I'll take a picture for my brother."},
        {"timeSeconds": 4.0, "speaker": "Speaker 1", "text": "I'll photograph the boiler."},
    ]
    speaker, found = detect.detect(segments)
    assert speaker == "Speaker 1" and [p.segment for p in found] == [1, 3]


def test_every_slot_rule_targets_an_image_item_of_the_reonic_template():
    titles = [i.title for i in load_example()[0].items() if isinstance(i, ImageItem)]
    for rule in detect.RULES:
        if rule.title is not None:
            assert any(rule.title.search(t) for t in titles), rule.key


def test_homeowner_requests_are_safe_and_the_open_cabinet_is_consultant_only():
    for rule in detect.RULES:
        if rule.ask:
            assert not is_unsafe(rule.ask), rule.key
    rules = {r.key: r for r in detect.RULES}
    assert rules["meter_cabinet"].ask is None  # a homeowner is never asked to open electrical equipment


def test_frontend_demo_fixture_matches_the_detector():
    from reonsight.scripts import promises_fixture

    assert promises_fixture.OUT.read_text() == promises_fixture.render(), (
        "run: python -m reonsight.scripts.promises_fixture"
    )
