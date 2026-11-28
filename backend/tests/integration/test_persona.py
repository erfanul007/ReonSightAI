"""D31: the navbar persona switch flips one browser between the fixed installer and a site's homeowner."""

from uuid import uuid4

import pytest

from . import factories as f

pytestmark = [pytest.mark.integration, pytest.mark.anyio]


async def test_switch_to_homeowner_and_back(db):
    pro = await f.user(db)
    site = await f.site(db, pro)
    async with f.new_client() as c:
        r = await c.post("/api/v1/demo/persona", json={"role": "homeowner", "site_id": str(site.id)})
        assert r.status_code == 200, r.text
        assert r.json()["role"] == "homeowner" and r.json()["site_id"] == str(site.id)
        assert (await c.get("/api/v1/auth/me")).json()["role"] == "homeowner"
        assert (await c.get("/api/v1/sites")).status_code == 403

        r = await c.post("/api/v1/demo/persona", json={"role": "professional"})
        assert r.status_code == 200 and r.json()["user_id"] == str(pro.id)
        assert (await c.get("/api/v1/auth/me")).json()["role"] == "professional"
        assert (await c.get("/api/v1/sites")).status_code == 200


async def test_unknown_site_or_missing_site_id(db):
    await f.user(db)
    await db.commit()
    async with f.new_client() as c:
        r = await c.post("/api/v1/demo/persona", json={"role": "homeowner", "site_id": str(uuid4())})
        assert r.status_code == 404
        assert (await c.post("/api/v1/demo/persona", json={"role": "homeowner"})).status_code == 422
