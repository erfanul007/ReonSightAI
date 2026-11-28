"""Test-visit fixtures are complete, neutral and consistent with the checklist (TESTING §4)."""

import json
import re
import subprocess
from pathlib import Path

import pytest

from reonsight.checklists.model import load_checklist
from reonsight.evidence.limits import VIDEO_MAX_BYTES, VIDEO_MAX_SECONDS

pytestmark = pytest.mark.unit

FIXTURES = Path(__file__).resolve().parents[3] / "evaluation/fixtures"
VISITS = sorted(p for p in FIXTURES.glob("V*") if (p / "ground_truth.json").exists())


def test_there_is_at_least_v1():
    assert [v.name for v in VISITS][:1] == ["V1"]
    assert (FIXTURES / "VERSION").read_text().strip().isdigit()


@pytest.mark.parametrize("visit", VISITS, ids=lambda v: v.name)
def test_inputs_are_neutral_and_complete(visit):
    inputs = visit / "inputs"
    names = [p.name for p in (inputs / "photos").iterdir()] + [p.name for p in (inputs / "videos").glob("*")]
    assert names and all(re.fullmatch(r"(photo|video)-\d{2}\.(jpeg|mp4)", n) for n in names), names
    assert (inputs / "transcript.json").exists() and (inputs / "checklist.json").exists()
    for clip in (inputs / "videos").glob("*.mp4"):
        seconds = float(
            subprocess.run(
                ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(clip)],
                capture_output=True,
                text=True,
                check=True,
            ).stdout
        )
        assert 8 <= seconds <= VIDEO_MAX_SECONDS and clip.stat().st_size <= VIDEO_MAX_BYTES


@pytest.mark.parametrize("visit", VISITS, ids=lambda v: v.name)
def test_ground_truth_ids_exist_in_the_checklist(visit):
    checklist = load_checklist(json.loads((visit / "inputs/checklist.json").read_text()))
    by_id = {i.id: i for i in checklist.items()}
    truth = json.loads((visit / "ground_truth.json").read_text())
    for item_id, spec in truth["items"].items():
        item = by_id[item_id]
        for option_set in spec.get("acceptable", []):
            assert set(option_set) <= {p.id for p in item.parts}, spec["title"]
    sources = {p.stem for p in (visit / "inputs/photos").iterdir()} | {
        p.stem for p in (visit / "inputs/videos").iterdir()
    }
    for s in truth["slots"]:
        assert s["part_id"] in {p.id for p in by_id[s["item_id"]].parts}
        assert set(s["sources"]) | set(s["keyframes"] or {}) <= sources, s
