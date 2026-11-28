import pytest

pytestmark = [pytest.mark.integration, pytest.mark.anyio]


async def test_health_reports_db_ok(client):
    response = await client.get("/api/v1/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "db": "ok"}
