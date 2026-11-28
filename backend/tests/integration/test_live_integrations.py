"""One real call per P1 provider (D30). Opt-in: RUN_LIVE_TESTS=1 pytest -m live."""

import asyncio
import os
import shutil
import subprocess

import pytest

from reonsight.evidence import audio
from reonsight.integrations.gradium import GradiumClient
from reonsight.integrations.tavily import TavilyClient
from reonsight.settings import get_settings

pytestmark = [
    pytest.mark.live,
    pytest.mark.anyio,
    pytest.mark.skipif(not os.environ.get("RUN_LIVE_TESTS"), reason="set RUN_LIVE_TESTS=1"),
]


@pytest.mark.skipif(not shutil.which("say"), reason="needs macOS say")
async def test_gradium_transcribes_a_spoken_note(tmp_path):
    key = get_settings().gradium_api_key
    assert key, "GRADIUM_API_KEY"
    note = tmp_path / "note.aiff"
    await asyncio.to_thread(
        subprocess.run, ["say", "-o", str(note), "The main fuse is sixty three amps."], check=True
    )
    wav = await asyncio.to_thread(audio.to_wav, note)
    parts = await GradiumClient(key.get_secret_value()).transcribe(wav)
    print(parts)
    assert "fuse" in " ".join(t for _, t in parts).lower()


async def test_tavily_finds_equipment_references():
    key = get_settings().tavily_api_key
    assert key, "TAVILY_API_KEY"
    hits = await TavilyClient(key.get_secret_value()).search("heat pump Vaillant aroTHERM plus VWL 75/6")
    print([h["url"] for h in hits])
    assert hits and all(h["url"].startswith("http") for h in hits)
