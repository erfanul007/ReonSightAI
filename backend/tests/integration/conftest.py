import os

import httpx
import psycopg
import pytest
from alembic import command
from alembic.config import Config

from reonsight.db import session
from reonsight.db.models import Base
from reonsight.main import create_app

BACKEND = os.path.dirname(os.path.dirname(os.path.dirname(__file__)))
SYNC_URL = os.environ["DATABASE_URL"].replace("postgresql+psycopg://", "postgresql://")


@pytest.fixture(scope="session", autouse=True)
def _schema():
    """Fresh schema per test session, built by the real migrations."""
    with psycopg.connect(SYNC_URL, autocommit=True) as conn:
        conn.execute("DROP SCHEMA public CASCADE; CREATE SCHEMA public")
    command.upgrade(Config(os.path.join(BACKEND, "alembic.ini")), "head")


@pytest.fixture(autouse=True)
def _clean_tables(_schema):
    yield
    tables = ", ".join(t.name for t in Base.metadata.sorted_tables)
    with psycopg.connect(SYNC_URL, autocommit=True) as conn:
        conn.execute(f"TRUNCATE {tables} RESTART IDENTITY CASCADE")


@pytest.fixture(autouse=True)
async def _fresh_engine():
    """Engines are bound to an event loop; each test gets its own."""
    yield
    if session.get_engine.cache_info().currsize:
        await session.get_engine().dispose()
    session.get_engine.cache_clear()
    session.get_sessionmaker.cache_clear()


@pytest.fixture
async def db():
    async with session.get_sessionmaker()() as s:
        yield s


@pytest.fixture
async def client():
    transport = httpx.ASGITransport(app=create_app())
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as c:
        yield c


@pytest.fixture
def fake_model(monkeypatch):
    """Install a scripted model for background runs: `fake_model.script.update({...})`."""
    from reonsight.runs import service as runs
    from tests.fakes.model import ScriptedModel

    # Planner and per-segment analysis default to "nothing found"; tests script what they assert on.
    model = ScriptedModel(
        {},
        fallback={
            "planner": {"scope": []},
            "checklist": {},
            "skeptic": {"judgments": []},
            "entity_resolution": {"entities": []},
        },
    )
    monkeypatch.setattr(runs, "model_factory", lambda: model)
    return model
