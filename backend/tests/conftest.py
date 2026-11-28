import os
import socket
import subprocess
import tempfile
from pathlib import Path

import psycopg
import pytest

# Point the app at a separate test database before anything reads settings.
_BASE_URL = os.environ.get(
    "TEST_DATABASE_ADMIN_URL", "postgresql://reonsight:reonsight@localhost:5432/reonsight"
)
TEST_DB = "reonsight_test"
os.environ["DATABASE_URL"] = (
    _BASE_URL.replace("postgresql://", "postgresql+psycopg://").rsplit("/", 1)[0] + f"/{TEST_DB}"
)
LIVE = bool(os.environ.get("RUN_LIVE_TESTS"))
os.environ.setdefault("AUTH_SECRET", "test-secret-" + "x" * 52)
if not LIVE:  # live tests read the real model ID and key from .env
    os.environ["AI_DEFAULT_MODEL"] = "fake-model"
    os.environ["GEMINI_API_KEY"] = ""
os.environ["EVIDENCE_STORAGE_PATH"] = tempfile.mkdtemp(prefix="reonsight-evidence-")

_LOCAL_HOSTS = {"localhost", "127.0.0.1", "::1"}
_real_connect = socket.socket.connect


def _guarded_connect(self, address):
    host = address[0] if isinstance(address, tuple) else None
    if host is not None and host not in _LOCAL_HOSTS:
        raise RuntimeError(f"Network access blocked in tests: {address!r}")
    return _real_connect(self, address)


def pytest_configure(config):
    if not LIVE:
        socket.socket.connect = _guarded_connect
    with psycopg.connect(_BASE_URL, autocommit=True) as conn:
        exists = conn.execute("SELECT 1 FROM pg_database WHERE datname = %s", (TEST_DB,)).fetchone()
        if not exists:
            conn.execute(f'CREATE DATABASE "{TEST_DB}"')


@pytest.fixture
def anyio_backend():
    return "asyncio"


DATASET = Path(__file__).resolve().parents[2] / "data/data_reonic_big_hack"
PHOTOS = sorted((DATASET / "Hackathon Images").glob("*.jpeg"))


def make_clip(path: Path, seconds: float, rate: int = 10) -> Path:
    """A tiny generated MP4 with audio (never committed)."""
    if not path.exists():
        subprocess.run(
            [
                "ffmpeg",
                "-v",
                "error",
                "-y",
                "-f",
                "lavfi",
                "-i",
                f"testsrc=duration={seconds}:size=160x120:rate={rate}",
                "-f",
                "lavfi",
                "-i",
                f"sine=duration={seconds}",
                "-c:v",
                "libx264",
                "-pix_fmt",
                "yuv420p",
                "-c:a",
                "aac",
                "-shortest",
                str(path),
            ],
            check=True,
        )
    return path


@pytest.fixture(scope="session")
def clips(tmp_path_factory):
    base = tmp_path_factory.mktemp("clips")
    return {"tiny": make_clip(base / "tiny.mp4", 3), "long": make_clip(base / "long.mp4", 121, rate=1)}
