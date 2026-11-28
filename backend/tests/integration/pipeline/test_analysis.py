import json

import pytest

from reonsight.checklists.model import load_example
from reonsight.checklists.values import ImageValue, RadioValue
from reonsight.db.session import get_sessionmaker
from reonsight.pipeline import graph
from reonsight.runs import service as runs

from .helpers import batch, build_site, photo_obs

pytestmark = [pytest.mark.integration, pytest.mark.anyio]

CHECKLIST, _ = load_example()


def item(title: str):
    return next(i for i in CHECKLIST.items() if getattr(i, "title", "") == title)


def part(it, text: str) -> str:
    return next(p.id for p in it.parts if (getattr(p, "text", None) or p.title) == text)


REPLACEMENT = item("Meter cabinet replacement")
CABINET_PHOTOS = item("Photos of the meter cabinet")
TILE = item("Tile type")
ROOF_PHOTOS = item("Photos of the roof surfaces")
CABINET_NUMBER = item("Meter cabinet number")


def refs(parts) -> dict[str, str]:
    """attribute → a<n> from the packed site knowledge, as the Analyst would read it."""
    body = parts[0].text
    block = body.split("<site_knowledge>\n")[1].split("</site_knowledge>")[0]
    return {json.loads(line)["attribute"]: json.loads(line)["ref"] for line in block.splitlines() if line}


def meter_segment(parts):
    r = refs(parts)
    return {
        "answers": [
            {
                "item_id": REPLACEMENT.id,
                "part_ids": [part(REPLACEMENT, "Not sure")],
                "status": "needs_human",
                "confidence": 0.6,
                "assertion_refs": [r["board_material"]],
                "reason": "Wooden board visible.",
            },
            {
                "item_id": CABINET_NUMBER.id,
                "part_ids": ["invented-part"],
                "status": "filled",
                "confidence": 0.9,
                "assertion_refs": [],
                "reason": "?",
            },
        ],
        "image_assignments": [
            {
                "item_id": CABINET_PHOTOS.id,
                "part_id": CABINET_PHOTOS.parts[0].id,
                "source_ids": ["photo-01"],
                "reason": "Open meter cabinet.",
            }
        ],
        "findings": [
            {
                "kind": "risk",
                "severity": "high",
                "trigger": "meter_cabinet_replacement",
                "title": "Meter cabinet replacement likely",
                "detail": "Wooden board.",
                "item_ids": [REPLACEMENT.id],
                "assertion_refs": [r["board_material"]],
                "next_action": "Planner to confirm.",
            },
            {"kind": "risk", "severity": "high", "title": "Unsupported scare", "detail": "No refs."},
        ],
        "clarifications": [
            {
                "kind": "request_photo",
                "question": "Please open the meter cabinet cover and take a photo.",
                "target_role": "homeowner",
                "item_ids": [CABINET_PHOTOS.id],
            },
            {
                "kind": "single_choice",
                "question": "Is there a second meter?",
                "options": ["Yes", "No"],
                "target_role": "homeowner",
                "item_ids": [REPLACEMENT.id],
            },
        ],
    }


def roof_segment(parts):
    r = refs(parts)
    return {
        "answers": [
            {
                "item_id": TILE.id,
                "part_ids": [part(TILE, "Other")],
                "status": "needs_human",
                "confidence": 0.7,
                "assertion_refs": [r["covering"]],
                "reason": "Corrugated fibre cement, not a listed tile.",
            },
        ],
        "image_assignments": [
            {
                "item_id": ROOF_PHOTOS.id,
                "part_id": ROOF_PHOTOS.parts[0].id,
                "source_ids": ["video-01@1s"],
                "reason": "Keyframe shows the roof.",
            },
            {
                "item_id": ROOF_PHOTOS.id,
                "part_id": ROOF_PHOTOS.parts[1].id,
                "source_ids": ["video-01"],
                "reason": "A clip in an Image-only slot.",
            },
        ],
        "findings": [
            {
                "kind": "risk",
                "severity": "high",
                "trigger": "asbestos_suspected",
                "title": "Possible asbestos-containing fibre cement",
                "detail": "Corrugated sheets.",
                "item_ids": [TILE.id],
                "assertion_refs": [r["covering"]],
            },
        ],
    }


ROOF_VIDEO = {
    ("video", "video-01"): {
        "source_id": "video-01",
        "observations": [
            photo_obs("roof", "corrugated fibre cement", "roof_surface", attribute="covering", t_seconds=1.2),
            photo_obs("boiler", "gas boiler", "boiler", t_seconds=2.0),
        ],
    }
}

# resolution per house area; areas a test does not script resolve to nothing (conftest fallback)
GRAPH = {
    ("entity_resolution", "graph:electrical"): {
        "entities": [
            {
                "ref": "n1",
                "type": "meter_cabinet",
                "label": "Meter cabinet",
                "observation_ids": ["photo-01#o0"],
            }
        ]
    },
    ("entity_resolution", "graph:building"): {
        "entities": [
            {"ref": "n1", "type": "roof_surface", "label": "Main roof", "observation_ids": ["video-01#o0"]}
        ]
    },
}


@pytest.fixture
def captured(monkeypatch):
    states = []
    original = graph.finish

    async def finish(state, config):
        states.append(state)
        return await original(state, config)

    monkeypatch.setattr(graph, "finish", finish)
    graph.compiled.cache_clear()
    yield states
    graph.compiled.cache_clear()


async def test_analyst_proposals_are_validated_by_code(db, tmp_path, clips, fake_model, captured):
    _, site = await build_site(db, tmp_path, clips["tiny"], photos=1)
    fake_model.script.update(
        {
            ("vision", "photo-01"): [
                batch(
                    "photo-01",
                    photo_obs("meter cabinet", "wood", "meter_cabinet", attribute="board_material"),
                )
            ],
            ("transcript", "transcript-01#0-4"): [batch("transcript-01")],
            **{k: [v] for k, v in (ROOF_VIDEO | GRAPH).items()},
            ("checklist", "b0.s3"): [meter_segment],
            ("checklist", "b0.s2"): [roof_segment],
        }
    )
    async with get_sessionmaker()() as session:
        await runs.start_run(session, site.id)
    await runs.wait_idle()
    state = captured[-1]
    assert len(state["segments"]) == 9 and ("planner", "plan") in fake_model.calls

    meter = state["validated"]["b0.s3"]
    replacement = meter.answers[REPLACEMENT.id]
    assert replacement.value == RadioValue(part_id=part(REPLACEMENT, "Not sure"))
    assert replacement.status == "needs_human" and replacement.source_kind == "visual_observation"
    assert [e["source_id"] for e in replacement.evidence] == ["photo-01"]
    assert "photo-01" in replacement.depends_on
    assert CABINET_NUMBER.id not in meter.answers  # Freetext item given a part ID → schema-level mismatch
    assert isinstance(meter.answers[CABINET_PHOTOS.id].value, ImageValue)
    # no Skeptic judgment in this test (fallback): unverified proposals are never published as filled
    assert meter.answers[CABINET_PHOTOS.id].status == "needs_human"
    [finding] = meter.findings
    assert finding.blocks_readiness and finding.trigger == "meter_cabinet_replacement"
    assert any("no evidence" in r for r in meter.rejected)
    assert [c.question for c in meter.clarifications] == ["Is there a second meter?"]
    assert meter.clarifications[0].options[-1] == {"id": "unknown", "text": "I don't know"}
    assert any("unsafe" in r for r in meter.rejected)

    roof = state["validated"]["b0.s2"]
    tile = roof.answers[TILE.id]
    assert tile.value == RadioValue(part_id=part(TILE, "Other")) and tile.status == "needs_human"
    [asbestos] = roof.findings
    assert asbestos.blocks_readiness and asbestos.severity == "high"
    # the keyframe fills the Image slot; the clip is rejected from an Image-only slot, the other slot stays
    assert any("video not allowed" in r for r in roof.rejected)
    photos = roof.answers[ROOF_PHOTOS.id]
    assert list(photos.value.slots) == [ROOF_PHOTOS.parts[0].id]
    assert [e["source_id"] for e in photos.evidence] == ["video-01@1s"]


async def test_finding_fingerprint_fits_its_column_with_many_items():
    from reonsight.pipeline.validate import FindingCandidate

    f = FindingCandidate(
        kind="missing",
        severity="medium",
        trigger=None,
        blocks_readiness=False,
        title="x" * 300,
        detail="",
        item_ids=[f"{i:036d}" for i in range(40)],
        entity_ids=[],
        assertion_ids=[],
        evidence=[],
        established=False,
        next_action=None,
        source_kind="inferred",
    )
    assert len(f.fingerprint) <= 200 and f.fingerprint.startswith("missing:")
