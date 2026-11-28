import re
from datetime import UTC, datetime, timedelta
from uuid import uuid4

import pytest
from sqlalchemy import func, select, update

from reonsight.api.routes_table import ROUTES
from reonsight.auth.tokens import COOKIE, Principal, issue
from reonsight.db import models
from reonsight.db.models import Base

from . import factories as f

pytestmark = [pytest.mark.integration, pytest.mark.anyio]


@pytest.fixture
async def world(db):
    """Professional with sites A and B; a homeowner invited to A; an outsider professional."""
    pro = await f.user(db)
    outsider = await f.user(db, email="other@example.test")
    a = await f.site(db, pro, "A")
    b = await f.site(db, pro, "B")
    pro_client = f.new_client()
    await f.login(pro_client)
    home = await f.homeowner_client(pro_client, a.id)
    yield {"pro": pro, "outsider": outsider, "a": a, "b": b, "pro_client": pro_client, "home": home}
    await pro_client.aclose()
    await home.aclose()


def fill(path: str, site_id) -> str:
    path = path.replace("{site_id}", str(site_id)).replace("{item_id}", "item").replace("{token}", "tok")
    path = re.sub(r"\{[a-z_]+\}", lambda _: str(uuid4()), path)
    return path + "?follow=false" if path.endswith("/events") else path


async def row_count(db) -> int:
    total = 0
    for table in Base.metadata.sorted_tables:
        total += await db.scalar(select(func.count()).select_from(table))
    return total


async def test_login_me_logout(world):
    client = world["pro_client"]
    me = await client.get("/api/v1/auth/me")
    assert me.json()["role"] == "professional" and me.json()["email"] == "pro@example.test"
    assert (await client.post("/api/v1/auth/logout")).status_code == 204
    assert (await client.get("/api/v1/auth/me")).status_code == 401


async def test_wrong_password_and_unknown_user(db):
    await f.user(db)
    await db.commit()
    async with f.new_client() as client:
        for email in ("pro@example.test", "nobody@example.test"):
            r = await client.post("/api/v1/auth/login", json={"email": email, "password": "wrong"})
            assert r.status_code == 401 and r.json()["error"]["code"] == "invalid_credentials"


async def test_tampered_and_expired_cookie_are_rejected(world):
    pro = world["pro"]
    expired = issue(Principal(role="professional", user_id=pro.id), datetime.now(UTC) - timedelta(seconds=1))
    valid = issue(Principal(role="professional", user_id=pro.id), datetime.now(UTC) + timedelta(hours=1))
    for token in (expired, valid[:-2] + "xx", "garbage"):
        async with f.new_client() as client:
            client.cookies.set(COOKIE, token)
            assert (await client.get("/api/v1/sites")).status_code == 401


async def test_cookie_is_httponly_and_lax(db):
    await f.user(db)
    await db.commit()
    async with f.new_client() as client:
        cookie = (await f.login(client)).headers["set-cookie"].lower()
    assert "httponly" in cookie and "samesite=lax" in cookie


async def test_foreign_origin_mutation_is_rejected(world):
    r = await world["pro_client"].post(
        "/api/v1/sites", json={"name": "X"}, headers={"origin": "https://evil.example"}
    )
    assert r.status_code == 403
    ok = await world["pro_client"].post(
        "/api/v1/sites", json={"name": "X"}, headers={"origin": "http://localhost:5173"}
    )
    assert ok.status_code == 201


async def test_invite_is_single_use(world):
    invite = await world["pro_client"].post(f"/api/v1/sites/{world['a'].id}/invites", json={})
    token = invite.json()["url"].rsplit("/", 1)[-1]
    async with f.new_client() as c:
        assert (await c.post(f"/api/v1/invites/{token}/accept")).status_code == 200
        assert (await c.post(f"/api/v1/invites/{token}/accept")).status_code == 404


async def test_expired_invite_is_rejected(world, db):
    invite = await world["pro_client"].post(f"/api/v1/sites/{world['a'].id}/invites", json={})
    token = invite.json()["url"].rsplit("/", 1)[-1]
    await db.execute(update(models.Invitation).values(expires_at=datetime.now(UTC) - timedelta(minutes=1)))
    await db.commit()
    async with f.new_client() as c:
        assert (await c.post(f"/api/v1/invites/{token}/accept")).status_code == 404


async def test_invite_token_is_stored_hashed(world, db):
    invite = await world["pro_client"].post(f"/api/v1/sites/{world['a'].id}/invites", json={})
    token = invite.json()["url"].rsplit("/", 1)[-1]
    hashes = list(await db.scalars(select(models.Invitation.token_hash)))
    assert token not in hashes and all(len(h) == 64 for h in hashes)


async def test_homeowner_me(world):
    me = (await world["home"].get("/api/v1/auth/me")).json()
    assert me == {
        "role": "homeowner",
        "site_id": str(world["a"].id),
        "user_id": None,
        "email": None,
        "display_name": None,
    }


@pytest.mark.parametrize(
    "route", [r for r in ROUTES if r.access != "public"], ids=lambda r: f"{r.method} {r.path}"
)
async def test_homeowner_access_on_every_route(world, db, route):
    home, a, b = world["home"], world["a"], world["b"]
    before = await row_count(db)

    other = await home.request(route.method, "/api/v1" + fill(route.path, b.id))
    if "{site_id}" in route.path:
        assert other.status_code == 404, other.text
    own = await home.request(route.method, "/api/v1" + fill(route.path, a.id))
    if route.access == "P":
        assert own.status_code in (403, 404), own.text  # /sites list is professional-only → 403
    else:
        assert own.status_code not in (401, 403), own.text
    await db.rollback()
    if route.access == "P" or "{site_id}" in route.path:
        assert await row_count(db) == before


@pytest.mark.parametrize(
    "route", [r for r in ROUTES if "{site_id}" in r.path], ids=lambda r: f"{r.method} {r.path}"
)
async def test_non_member_professional_gets_404(world, route):
    async with f.new_client() as outsider:
        await f.login(outsider, "other@example.test")
        r = await outsider.request(route.method, "/api/v1" + fill(route.path, world["a"].id))
    assert r.status_code == 404, r.text


@pytest.mark.parametrize(
    "route", [r for r in ROUTES if r.access != "public"], ids=lambda r: f"{r.method} {r.path}"
)
async def test_anonymous_gets_401(world, route):
    async with f.new_client() as anon:
        r = await anon.request(route.method, "/api/v1" + fill(route.path, world["a"].id))
    assert r.status_code == 401, r.text


async def test_app_base_url_origin_is_always_allowed(world, monkeypatch):
    from reonsight.settings import get_settings

    monkeypatch.setattr(get_settings(), "app_base_url", "https://demo.example:8443/")
    r = await world["pro_client"].post(
        "/api/v1/sites", json={"name": "X"}, headers={"origin": "https://demo.example:8443"}
    )
    assert r.status_code == 201
