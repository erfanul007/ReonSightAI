"""Small builders for integration tests."""

import json

import httpx

from reonsight.auth.service import DEMO_EMAIL
from reonsight.db.models import User
from reonsight.main import create_app
from reonsight.sites import service as sites


async def user(db, email=DEMO_EMAIL, name="Pro"):
    row = User(email=email, display_name=name, password_hash="-")
    db.add(row)
    await db.flush()
    return row


async def site(db, owner, name="House"):
    row = await sites.create_site(db, name=name, address=None, owner_id=owner.id)
    await db.commit()
    return row


def new_client() -> httpx.AsyncClient:
    return httpx.AsyncClient(transport=httpx.ASGITransport(app=create_app()), base_url="http://test")


async def homeowner_client(pro_client, site_id) -> httpx.AsyncClient:
    invite = await pro_client.post(f"/api/v1/sites/{site_id}/invites", json={})
    assert invite.status_code == 201, invite.text
    token = invite.json()["url"].rsplit("/", 1)[-1]
    client = new_client()
    accepted = await client.post(f"/api/v1/invites/{token}/accept")
    assert accepted.status_code == 200, accepted.text
    return client


def parse_sse(text: str) -> list[dict]:
    out = []
    for block in text.strip().split("\n\n"):
        fields = dict(
            line.split(": ", 1) for line in block.splitlines() if ": " in line and not line.startswith(":")
        )
        if "data" in fields:
            out.append(
                {"id": int(fields["id"]), "event": fields["event"], "data": json.loads(fields["data"])}
            )
    return out
