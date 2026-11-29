from functools import lru_cache
from pathlib import Path

from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

REPO_ROOT = Path(__file__).resolve().parents[3]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=REPO_ROOT / ".env", extra="ignore")

    app_base_url: str = "http://localhost:8000"
    database_url: str
    evidence_storage_path: Path = REPO_ROOT / ".data/evidence"
    auth_secret: SecretStr
    ai_default_model: str
    gemini_api_key: SecretStr | None = None
    # Demo safety net (integrations/recorded.py): record a live run once, replay it without a key
    model_record_path: Path | None = None
    model_replay_path: Path | None = None
    # P1 integrations (D30): each is off while its key is empty
    gradium_api_key: SecretStr | None = None
    tavily_api_key: SecretStr | None = None
    vonage_api_key: SecretStr | None = None
    vonage_api_secret: SecretStr | None = None
    vonage_from: str = "ReonSight"
    # Origins allowed to send mutating requests with the session cookie (Vite dev server included).
    allowed_origins: list[str] = ["http://localhost:8000", "http://localhost:5173"]


@lru_cache
def get_settings() -> Settings:
    return Settings()
