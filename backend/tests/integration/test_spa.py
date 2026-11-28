import httpx
import pytest
from fastapi import FastAPI

from reonsight.main import create_app

pytestmark = [pytest.mark.integration, pytest.mark.anyio]


@pytest.fixture
def dist(tmp_path):
    (tmp_path / "assets").mkdir()
    (tmp_path / "index.html").write_text("<html>app</html>")
    (tmp_path / "assets/app.js").write_text("console.log(1)")
    (tmp_path / "favicon.svg").write_text("<svg/>")
    return tmp_path


async def test_spa_fallback_assets_and_api_404_stays_json(dist, monkeypatch):
    monkeypatch.setattr("reonsight.main.SPA_DIST", dist)
    app: FastAPI = create_app()
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as c:
        assert (await c.get("/")).text == "<html>app</html>"
        assert (await c.get("/sites/123/checklist")).text == "<html>app</html>"  # client-side route
        assert (await c.get("/assets/app.js")).text == "console.log(1)"
        assert (await c.get("/favicon.svg")).text == "<svg/>"
        assert (await c.get("/../../etc/passwd")).text == "<html>app</html>"
        api = await c.get("/api/v1/nope")
        assert api.status_code == 404 and api.json()["error"]["code"] == "not_found"
        assert (await c.get("/api/v1/health")).json()["status"] == "ok"
