import pytest

from . import factories as f

pytestmark = [pytest.mark.integration, pytest.mark.anyio]


async def test_create_site_checklist_and_read_it(db):
    await f.user(db)
    await db.commit()
    async with f.new_client() as c:
        await f.login(c)
        site = (await c.post("/api/v1/sites", json={"name": "House"})).json()
        assert [s["id"] for s in (await c.get("/api/v1/sites")).json()] == [site["id"]]
        visit = await c.post(f"/api/v1/sites/{site['id']}/visits", json={"label": "First visit"})
        assert visit.status_code == 201
        view = await c.post(f"/api/v1/sites/{site['id']}/checklists", json={})
        assert view.status_code == 201
        body = view.json()
        assert len(body["items"]) == 76
        assert body["applicability"] == {k: "shown" for k in body["applicability"]}
        assert {i["status"] for i in body["items"] if i["item_type"] in ("Radio", "Freetext")} == {"missing"}
        assert {i["status"] for i in body["items"] if i["item_type"] in ("Title", "Signature")} == {None}
        assert body["readiness"]["ready"] is False

        detail = (await c.get(f"/api/v1/sites/{site['id']}")).json()
        assert detail["checklist_id"] == body["id"]
        assert detail["counts"]["missing"] > 0
        assert detail["revision"] == 1 and detail["input_revision"] == 1


async def test_invalid_template_is_rejected(db):
    await f.user(db)
    await db.commit()
    async with f.new_client() as c:
        await f.login(c)
        site = (await c.post("/api/v1/sites", json={"name": "House"})).json()
        bad = {
            "type": "h360Offer",
            "blocks": [
                {
                    "name": "x",
                    "textColor": "",
                    "backgroundColor": "",
                    "segments": [
                        {
                            "name": "s",
                            "textColor": "",
                            "backgroundColor": "",
                            "items": [{"id": "1", "type": "Slider"}],
                        }
                    ],
                }
            ],
        }
        r = await c.post(f"/api/v1/sites/{site['id']}/checklists", json={"template": bad})
        assert r.status_code == 422 and r.json()["error"]["code"] == "invalid_template"


async def test_homeowner_site_detail_hides_readiness(db):
    pro = await f.user(db)
    site = await f.site(db, pro)
    async with f.new_client() as c:
        await f.login(c)
        await c.post(f"/api/v1/sites/{site.id}/checklists", json={})
        home = await f.homeowner_client(c, site.id)
        detail = (await home.get(f"/api/v1/sites/{site.id}")).json()
        await home.aclose()
    assert detail["readiness"] is None and detail["counts"] is None and detail["latest_run"] is None
