from uuid import uuid4

import pytest
from sqlalchemy import func, select

from reonsight.db import models
from reonsight.db.session import get_sessionmaker
from reonsight.pipeline.contracts import GraphPatch, Observation
from reonsight.pipeline.stages.resolver import ExistingEntity, ObsRef, validate
from reonsight.runs import service as runs

from ..pipeline.helpers import batch, build_site, photo_obs, said

pytestmark = pytest.mark.anyio


def obs(source_id, i, **kw):
    data = {"subject": "x", "source_kind": "visual_observation", "confidence": 0.9} | kw
    return ObsRef(f"{source_id}#o{i}", source_id, Observation.model_validate(data))


OBS = {
    r.obs_id: r
    for r in [
        obs("photo-01", 0, subject="boiler"),
        obs("photo-02", 0, subject="boiler"),
        obs("transcript-01", 0, source_kind="reported", segment=1, quote="we want a wallbox"),
        obs("video-01", 0, t_seconds=1.2),
    ]
}


def patch(**kw):
    return GraphPatch.model_validate({"entities": [], **kw})


@pytest.mark.unit
async def test_invalid_parts_are_dropped_with_reasons():
    p = validate(
        patch(
            entities=[
                {
                    "ref": "n1",
                    "type": "boiler",
                    "label": "Boiler",
                    "zone": "moon",
                    "observation_ids": ["photo-01#o0"],
                },
                {"ref": "n2", "type": "spaceship", "label": "?", "observation_ids": ["photo-02#o0"]},
                {"ref": "n3", "type": "wallbox", "label": "Wallbox", "observation_ids": ["invented#o9"]},
                {"ref": "n4", "type": "radiator", "label": "No evidence"},
            ],
            relationships=[
                {
                    "predicate": "TELEPORTS",
                    "from_ref": "n1",
                    "to_ref": "n3",
                    "observation_ids": ["photo-01#o0"],
                },
                {
                    "predicate": "LOCATED_IN",
                    "from_ref": "n1",
                    "to_ref": "n9",
                    "observation_ids": ["photo-01#o0"],
                },
            ],
        ),
        OBS,
        [],
    )
    assert list(p.entities) == ["n1"]
    assert p.entities["n1"].zone == "utility_room"  # invalid zone → type default
    assert len(p.assertions) == 1 and p.relationships == []
    assert any("unknown type spaceship" in d for d in p.dropped)
    assert any("no valid evidence" in d for d in p.dropped)
    assert any("unknown predicate" in d for d in p.dropped)
    assert any("n4: no supported" in d for d in p.dropped)


async def test_two_devices_of_one_type_stay_two_and_identifier_clash_is_not_merged():
    existing = [ExistingEntity(uuid4(), "boiler", "Boiler", {"serial": "A1"})]
    p = validate(
        patch(
            entities=[
                {"ref": "n1", "type": "boiler", "label": "Boiler 1", "observation_ids": ["photo-01#o0"]},
                {"ref": "n2", "type": "boiler", "label": "Boiler 2", "observation_ids": ["photo-02#o0"]},
                {
                    "ref": "e1",
                    "type": "boiler",
                    "label": "Boiler",
                    "identifiers": [{"name": "serial", "value": "B2"}],
                    "observation_ids": ["video-01#o0"],
                },
            ],
        ),
        OBS,
        existing,
    )
    assert set(p.entities) == {"n1", "n2"}
    assert any("identifier differs" in d for d in p.dropped)


async def test_seen_and_said_become_separate_assertions_and_an_observation_supports_one_entity():
    p = validate(
        patch(
            entities=[
                {
                    "ref": "n1",
                    "type": "wallbox",
                    "label": "Wallbox",
                    "observation_ids": ["photo-01#o0", "transcript-01#o0"],
                },
                {"ref": "n2", "type": "wallbox", "label": "Again", "observation_ids": ["photo-01#o0"]},
            ],
        ),
        OBS,
        [],
    )
    assert [a.source_kind for a in p.assertions] == ["visual_observation", "reported"]
    assert list(p.entities) == ["n1"]  # n2 only re-cited an observation n1 already claimed


VIDEO = {
    ("video", "video-01"): [
        {
            "source_id": "video-01",
            "observations": [
                photo_obs("hot water tank", "300 l", "hot_water_tank", attribute="volume", t_seconds=1.2),
                photo_obs("boiler", "gas boiler", "boiler", t_seconds=2.0),
                photo_obs("hot water tank", "200 l", "hot_water_tank", attribute="volume", t_seconds=2.0),
            ],
        }
    ]
}


async def test_pipeline_persists_graph_idempotently_with_evidence(db, tmp_path, clips, fake_model, client):
    _, site = await build_site(db, tmp_path, clips["tiny"], photos=1)
    script = {
        ("vision", "photo-01"): [
            batch("photo-01", photo_obs("meter cabinet", "wood", "meter_cabinet", attribute="board"))
        ],
        ("transcript", "transcript-01#0-4"): [
            batch("transcript-01", said(1, "we want a wallbox", "wish", "wallbox"))
        ],
        **VIDEO,
        ("entity_resolution", "graph:electrical"): [
            {
                "entities": [
                    {
                        "ref": "n1",
                        "type": "meter_cabinet",
                        "label": "Meter cabinet",
                        "zone": "basement",
                        "observation_ids": ["photo-01#o0"],
                    }
                ]
            }
        ],
        ("entity_resolution", "graph:heating"): [
            {
                "entities": [
                    {
                        "ref": "n1",
                        "type": "hot_water_tank",
                        "label": "Hot-water tank",
                        "observation_ids": ["video-01#o0", "video-01#o2"],
                    },
                    {
                        "ref": "n2",
                        "type": "boiler",
                        "label": "Gas boiler",
                        "observation_ids": ["video-01#o1"],
                    },
                ],
                "relationships": [
                    {
                        "predicate": "CONNECTED_TO",
                        "from_ref": "n1",
                        "to_ref": "n2",
                        "observation_ids": ["video-01#o1"],
                    }
                ],
            }
        ],
        ("entity_resolution", "graph:requirements"): [
            {
                "entities": [
                    {
                        "ref": "n1",
                        "type": "customer_requirement",
                        "label": "Wallbox wish",
                        "observation_ids": ["transcript-01#o0"],
                    }
                ]
            }
        ],
    }
    fake_model.script.update(script)
    for _ in range(2):  # an identical second run must not duplicate anything
        async with get_sessionmaker()() as session:
            await runs.start_run(session, site.id, mode="initial")
        await runs.wait_idle()
    statuses = (await db.execute(select(models.AnalysisRun.status, models.AnalysisRun.error))).all()
    assert [s for s, _ in statuses] == ["completed", "completed"], statuses

    counts = {
        m.__tablename__: await db.scalar(select(func.count()).select_from(m))
        for m in (models.Entity, models.Assertion, models.Relationship, models.AssertionEvidence)
    }
    # assertions: cabinet board, tank 300 l, tank 200 l, boiler, wish, relationship = 6
    # evidence: photo 1 + 3 video claims x (keyframe + clip second) + transcript 1 + relationship 2 = 10
    assert counts == {"entities": 4, "assertions": 6, "relationships": 1, "assertion_evidence": 10}

    g = (await client.get(f"/api/v1/sites/{site.id}/graph")).json()
    by_type = {e["type"]: e for e in g["entities"]}
    tank = by_type["hot_water_tank"]
    assert tank["status"] == "conflict" and {a["disputed"] for a in tank["attributes"]} == {True}
    locs = {(r["source_id"], r["locator"]["type"]) for r in tank["evidence"]}
    assert locs == {
        ("video-01@1s", "whole_image"),
        ("video-01", "video_time"),
        ("video-01@2s", "whole_image"),
    }
    assert by_type["meter_cabinet"]["zone"] == "basement"
    assert by_type["customer_requirement"]["evidence"][0]["locator"] == {
        "type": "transcript_segment",
        "segment": 1,
        "quote": "we want a wallbox",
    }
    assert g["relationships"][0]["predicate"] == "CONNECTED_TO"


async def test_areas_resolved_apart_share_one_entity_unless_identifiers_differ(db):
    """Each house area is resolved by its own call (D26), so two of them can name the same thing."""
    from reonsight.knowledge.service import apply_patch
    from reonsight.pipeline.stages.resolver import ValidAssertion, ValidEntity, ValidPatch

    from .. import factories as f

    site = await f.site(db, await f.user(db))
    ev = models.Evidence(
        site_id=site.id,
        source_id="photo-01",
        kind="photo",
        sha256="0" * 64,
        content_type="image/jpeg",
        size_bytes=1,
        uploaded_by="professional",
    )
    db.add(ev)
    await db.flush()

    def area(label, value, identifiers=None):
        entity = ValidEntity("n1", "pv_system", label, "roof", identifiers or {})
        claim = ValidAssertion("n1", "size", value, "visual_observation", [OBS["photo-01#o0"]])
        return ValidPatch(entities={"n1": entity}, assertions=[claim])

    ids = []
    for patch_ in [
        area("Planned rooftop PV system", "10 kWp"),
        area("planned rooftop PV system ", "12 modules"),
        area("Planned rooftop PV system", "x", {"serial": "A1"}),
        area("Planned rooftop PV system", "y", {"serial": "B2"}),
    ]:
        _, refs = await apply_patch(db, site.id, uuid4(), patch_, {"photo-01": ev.id}, {})
        ids.append(refs["n1"])
    assert ids[0] == ids[1] == ids[2] != ids[3]
