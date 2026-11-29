import asyncio
import hashlib
import json
from pathlib import Path

import pytest

from reonsight.evidence import service as evidence_service
from reonsight.settings import get_settings
from tests.conftest import DATASET, PHOTOS

from . import factories as f

pytestmark = [pytest.mark.integration, pytest.mark.anyio]


def stored_files() -> list[Path]:
    root = Path(get_settings().evidence_storage_path)
    return [p for p in root.rglob("*") if p.is_file()]


@pytest.fixture
async def pro(db):
    user = await f.user(db)
    a = await f.site(db, user, "A")
    b = await f.site(db, user, "B")
    client = f.new_client()
    yield {"client": client, "a": a, "b": b}
    await client.aclose()


async def upload(
    client, site_id, path: Path | None = None, *, content: bytes | None = None, name=None, **form
):
    files = None
    if path is not None or content is not None:
        files = {"file": (name or (path.name if path else "upload.bin"), content or path.read_bytes())}
    return await client.post(f"/api/v1/sites/{site_id}/evidence", files=files, data=form)


async def test_photo_upload_assigns_neutral_ids_and_serves_the_original(pro):
    client, a = pro["client"], pro["a"]
    r1 = await upload(client, a.id, PHOTOS[0])
    r2 = await upload(client, a.id, PHOTOS[1])
    assert (r1.status_code, r2.status_code) == (201, 201)
    first = r1.json()
    assert (first["source_id"], first["kind"], r2.json()["source_id"]) == ("photo-01", "photo", "photo-02")
    assert first["sha256"] == hashlib.sha256(PHOTOS[0].read_bytes()).hexdigest()
    content = await client.get(f"/api/v1/sites/{a.id}/evidence/{first['id']}/content")
    assert content.content == PHOTOS[0].read_bytes()
    assert content.headers["content-type"] == "image/jpeg"
    # filenames never become storage paths
    assert all(PHOTOS[0].name not in str(p) for p in stored_files())


async def test_same_bytes_twice_is_idempotent(pro):
    client, site_id = pro["client"], pro["a"].id
    first, again = await asyncio.gather(*(upload(client, site_id, PHOTOS[0]) for _ in range(2)))
    assert first.status_code == again.status_code == 201
    assert first.json()["id"] == again.json()["id"]
    visit = (await client.post(f"/api/v1/sites/{site_id}/visits", json={"label": "Follow-up"})).json()
    followup = await upload(client, site_id, PHOTOS[0], visit_id=visit["id"])
    assert followup.status_code == 201
    assert followup.json()["id"] != first.json()["id"]


async def test_transcript_video_and_note(pro, clips):
    client, a = pro["client"], pro["a"]
    transcript = await upload(client, a.id, DATASET / "transcript-1.json")
    assert transcript.status_code == 201 and transcript.json()["source_id"] == "transcript-01"
    video = await upload(client, a.id, clips["tiny"])
    assert video.status_code == 201, video.text
    assert video.json()["source_id"] == "video-01" and video.json()["content_type"] == "video/mp4"
    assert video.json()["duration_seconds"] == pytest.approx(3, abs=0.2)
    note = await upload(client, a.id, note="Customer wants a wallbox.")
    assert note.status_code == 201 and note.json()["source_id"] == "note-01"
    text = await client.get(f"/api/v1/sites/{a.id}/evidence/{note.json()['id']}/content")
    assert text.text == "Customer wants a wallbox."
    listed = await client.get(f"/api/v1/sites/{a.id}/evidence")
    assert [e["source_id"] for e in listed.json()] == ["transcript-01", "video-01", "note-01"]


async def test_upload_bumps_input_revision(pro):
    await upload(pro["client"], pro["a"].id, PHOTOS[0])
    detail = (await pro["client"].get(f"/api/v1/sites/{pro['a'].id}")).json()
    assert detail["input_revision"] == 1


@pytest.mark.parametrize(
    ("content", "code"),
    [
        (PHOTOS[0].read_bytes()[:5000], "corrupt_image"),
        (b"just some text, not evidence", "unsupported_type"),
        (json.dumps({"meetingName": "x", "segments": []}).encode(), "invalid_transcript"),
        (b"{not json", "invalid_transcript"),
    ],
)
async def test_invalid_uploads_are_rejected_and_leave_no_file(pro, content, code):
    before = stored_files()
    r = await upload(pro["client"], pro["a"].id, content=content)
    assert r.status_code == 422 and r.json()["error"]["code"] == code
    assert stored_files() == before


async def test_too_long_video_is_rejected(pro, clips):
    r = await upload(pro["client"], pro["a"].id, clips["long"])
    assert r.status_code == 422 and r.json()["error"]["code"] == "too_long"


async def test_oversized_upload_is_rejected_while_streaming(pro, monkeypatch):
    monkeypatch.setattr(evidence_service, "MAX_UPLOAD_BYTES", 10_000)
    before = stored_files()
    r = await upload(pro["client"], pro["a"].id, PHOTOS[0])
    assert r.status_code == 413
    assert stored_files() == before


async def test_traversal_filename_is_only_display_text(pro):
    r = await upload(pro["client"], pro["a"].id, PHOTOS[0], name="../../../etc/passwd.jpeg")
    assert r.json()["filename"] == "passwd.jpeg"


async def test_content_of_a_lost_file_is_404(pro):
    row = (await upload(pro["client"], pro["a"].id, PHOTOS[0])).json()
    for file in stored_files():
        file.unlink()
    r = await pro["client"].get(f"/api/v1/sites/{pro['a'].id}/evidence/{row['id']}/content")
    assert r.status_code == 404


async def test_cross_site_content_is_404(pro):
    row = (await upload(pro["client"], pro["a"].id, PHOTOS[0])).json()
    r = await pro["client"].get(f"/api/v1/sites/{pro['b'].id}/evidence/{row['id']}/content")
    assert r.status_code == 404


async def test_exactly_one_of_file_or_note(pro):
    r = await upload(pro["client"], pro["a"].id)
    assert r.status_code == 422 and r.json()["error"]["code"] == "file_or_note"


async def test_homeowner_needs_an_open_request_and_cannot_open_professional_uploads(pro):
    row = (await upload(pro["client"], pro["a"].id, PHOTOS[0])).json()
    home = await f.homeowner_client(pro["client"], pro["a"].id)
    try:
        r = await upload(home, pro["a"].id, PHOTOS[1])
        assert r.status_code == 403 and r.json()["error"]["code"] == "clarification_required"
        r = await home.get(f"/api/v1/sites/{pro['a'].id}/evidence/{row['id']}/content")
        assert r.status_code == 404
    finally:
        await home.aclose()


async def test_body_over_the_app_limit_is_refused_before_the_handler(db):
    import httpx

    from reonsight.main import create_app

    user = await f.user(db)
    site = await f.site(db, user)
    app = create_app(max_body_size=50_000)
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
        before = stored_files()
        r = await client.post(
            f"/api/v1/sites/{site.id}/evidence", files={"file": ("a.jpeg", PHOTOS[0].read_bytes())}
        )
    assert r.status_code == 413
    assert stored_files() == before
