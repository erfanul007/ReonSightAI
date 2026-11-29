import pytest
from pydantic import ValidationError

from reonsight.settings import REPO_ROOT, Settings

pytestmark = pytest.mark.unit

REQUIRED = {
    "DATABASE_URL": "postgresql+psycopg://u:p@localhost/db",
    "AUTH_SECRET": "super-secret-value",
    "AI_DEFAULT_MODEL": "gemini-4-neon",
}


@pytest.fixture
def env(monkeypatch):
    for key in [*REQUIRED, "GEMINI_API_KEY"]:
        monkeypatch.delenv(key, raising=False)
    return monkeypatch


@pytest.mark.parametrize("missing", list(REQUIRED))
def test_missing_required_setting_fails(env, missing):
    for key, value in REQUIRED.items():
        if key != missing:
            env.setenv(key, value)
    with pytest.raises(ValidationError, match=missing.lower()):
        Settings(_env_file=None)


def test_model_id_comes_from_env(env):
    for key, value in REQUIRED.items():
        env.setenv(key, value)
    assert Settings(_env_file=None).ai_default_model == "gemini-4-neon"


def test_secrets_are_redacted(env):
    for key, value in REQUIRED.items():
        env.setenv(key, value)
    env.setenv("GEMINI_API_KEY", "AIza-very-secret")
    settings = Settings(_env_file=None)
    rendered = repr(settings) + str(settings) + settings.model_dump_json()
    assert "super-secret-value" not in rendered
    assert "AIza-very-secret" not in rendered


def test_relative_evidence_path_is_anchored_to_the_repo(env):
    for key, value in REQUIRED.items():
        env.setenv(key, value)
    env.setenv("EVIDENCE_STORAGE_PATH", ".data/evidence")
    assert Settings(_env_file=None).evidence_storage_path == REPO_ROOT / ".data/evidence"
