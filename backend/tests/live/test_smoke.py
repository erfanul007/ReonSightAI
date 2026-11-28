"""Live smoke test (D4): image input and a short video with structured output. RUN_LIVE_TESTS=1."""

import pytest
from pydantic import BaseModel

from reonsight.integrations.gemini import GeminiClient
from reonsight.integrations.model import ImageBytes, Text
from reonsight.pipeline.routing import load_routing
from reonsight.settings import get_settings
from tests.conftest import PHOTOS

pytestmark = [pytest.mark.live, pytest.mark.anyio]


class Seen(BaseModel):
    objects: list[str]
    readable_text: list[str]
    quality_issues: list[str]


class ClipSeen(BaseModel):
    observations: list[str]
    seconds: list[float]


@pytest.fixture
def client():
    settings = get_settings()
    assert settings.gemini_api_key and settings.gemini_api_key.get_secret_value(), "GEMINI_API_KEY missing"
    return GeminiClient(settings.gemini_api_key.get_secret_value(), load_routing())


async def test_image_structured_output(client):
    result = await client.generate(
        task="vision",
        key="photo-01",
        system="List what is visible. Return only the schema.",
        parts=[ImageBytes(PHOTOS[0].read_bytes(), "image/jpeg", "photo-01"), Text("Describe photo-01.")],
        schema=Seen,
    )
    print(get_settings().ai_default_model, result)
    assert result.objects


async def test_video_structured_output(client, clips):
    video = await client.upload_video(key="video-01", path=str(clips["tiny"]), mime_type="video/mp4")
    result = await client.generate(
        task="video",
        key="video-01",
        system="Describe what is visible, with the second it is visible at. Return only the schema.",
        parts=[video, Text("Describe video-01.")],
        schema=ClipSeen,
    )
    print(result)
    assert result.observations
