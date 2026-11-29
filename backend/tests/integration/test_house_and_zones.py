"""Spec D6 (H3): clarification zones, homeowners see their answered requests and a label-free house."""

import pytest

from reonsight.checklists import service as checklists
from reonsight.db import models
from reonsight.runs import service as runs

from . import factories as f

pytestmark = [pytest.mark.integration, pytest.mark.anyio]


@pytest.fixture
async def world(db, fake_model):
    pro = await f.user(db)
    site = await f.site(db, pro)
    await checklists.instantiate(db, site.id, None)  # an answer starts a run, which needs a checklist
    heat_pump = models.Entity(site_id=site.id, type="heat_pump_location", label="Garden spot", zone="outside")
    meter = models.Entity(site_id=site.id, type="meter_cabinet", label="Meter cabinet", zone="utility_room")
    db.add_all([heat_pump, meter])
    await db.flush()

    def finding(fingerprint, *entities):
        return models.Finding(
            site_id=site.id,
            kind="missing",
            severity="medium",
            title=fingerprint,
            source_kind="inferred",
            fingerprint=fingerprint,
            entity_ids=[str(e.id) for e in entities],
        )

    hp_finding, both_finding = finding("hp", heat_pump), finding("both", heat_pump, meter)
    db.add_all([hp_finding, both_finding])
    await db.flush()

    def ask(question, finding_id=None):
        return models.Clarification(
            site_id=site.id,
            kind="free_text",
            question=question,
            target_role="homeowner",
            finding_id=finding_id,
        )

    qs = {
        "hp": ask("Where would the outdoor unit go?", hp_finding.id),
        "both": ask("How far is the cabinet from the garden?", both_finding.id),
        "none": ask("When was the house built?"),
    }
    db.add_all(qs.values())
    await db.commit()
    pro_client = f.new_client()
    home = await f.homeowner_client(pro_client, site.id)
    yield site, qs, pro_client, home
    await pro_client.aclose()
    await home.aclose()


async def test_clarification_zone_follows_its_linked_entities(world):
    site, qs, pro, _ = world
    zones = {c["id"]: c["zone"] for c in (await pro.get(f"/api/v1/sites/{site.id}/clarifications")).json()}
    assert zones[str(qs["hp"].id)] == "outside"
    assert zones[str(qs["both"].id)] is None  # outside vs utility_room disagree
    assert zones[str(qs["none"].id)] is None


async def test_homeowner_sees_own_answered_request_but_not_one_answered_by_the_professional(world):
    site, qs, pro, home = world
    base = f"/api/v1/sites/{site.id}/clarifications"
    mine = await home.post(f"{base}/{qs['hp'].id}/response", json={"text": "By the garage"})
    assert mine.status_code == 200, mine.text
    theirs = await pro.post(f"{base}/{qs['none'].id}/response", json={"text": "1970"})
    assert theirs.status_code == 200, theirs.text
    await runs.wait_idle()

    listed = {c["id"]: c for c in (await home.get(base)).json()}
    assert set(listed) == {str(qs["hp"].id), str(qs["both"].id)}
    answered = listed[str(qs["hp"].id)]
    assert answered["state"] == "answered" and answered["zone"] == "outside"
    assert answered["response"]["text"] == "By the garage"
    assert answered["response"]["responded_by"] == "homeowner"


async def test_house_gives_a_homeowner_only_type_zone_and_existing(world):
    site, _, _, home = world
    r = await home.get(f"/api/v1/sites/{site.id}/house")
    assert r.status_code == 200, r.text
    assert all(set(e) == {"type", "zone", "existing"} for e in r.json())
    assert sorted(r.json(), key=lambda e: e["type"]) == [
        {"type": "heat_pump_location", "zone": "outside", "existing": False},
        {"type": "meter_cabinet", "zone": "utility_room", "existing": True},
    ]
