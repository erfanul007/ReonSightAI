"""Gradium speech-to-text (FR-05, D30): one POST with a WAV body, NDJSON word stream back."""

import json
from typing import Protocol

import httpx

URL = "https://api.gradium.ai/api/speech/asr"


class SttError(Exception):
    pass


class SpeechToText(Protocol):
    async def transcribe(self, wav: bytes, language: str = "en") -> list[tuple[float, str]]:
        """Sentences as (start seconds, text)."""
        ...


def sentences(lines: list[str]) -> list[tuple[float, str]]:
    """Group the word-level `text` messages into sentences at . ? ! (pure; unit-tested)."""
    out, words, start = [], [], 0.0
    for line in filter(None, (s.strip() for s in lines)):
        msg = json.loads(line)
        if msg.get("type") == "error":
            raise SttError(str(msg.get("message", msg))[:200])
        if msg.get("type") != "text" or not msg.get("text", "").strip():
            continue
        if not words:
            start = float(msg.get("start_s", 0.0))
        words.append(msg["text"].strip())
        if words[-1][-1] in ".?!":
            out.append((start, " ".join(words)))
            words = []
    if words:
        out.append((start, " ".join(words)))
    return out


class GradiumClient:
    def __init__(self, api_key: str):
        self._key = api_key

    async def transcribe(self, wav: bytes, language: str = "en") -> list[tuple[float, str]]:
        try:
            async with httpx.AsyncClient(timeout=60) as client:
                r = await client.post(
                    URL,
                    params={"json_config": json.dumps({"language": language})},
                    headers={"x-api-key": self._key, "Content-Type": "audio/wav"},
                    content=wav,
                )
        except httpx.HTTPError as exc:
            raise SttError(f"Gradium unreachable: {type(exc).__name__}") from None
        if r.status_code != 200:
            raise SttError(f"Gradium HTTP {r.status_code}")
        return sentences(r.text.splitlines())
