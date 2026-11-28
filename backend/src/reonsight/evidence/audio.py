"""Audio-only uploads (voice notes, FR-05): detect with ffprobe, convert to 16 kHz mono WAV for STT."""

import json
import subprocess
from pathlib import Path

CONTENT_TYPES = {
    "mp3": "audio/mpeg",
    "wav": "audio/wav",
    "ogg": "audio/ogg",
    "aiff": "audio/aiff",
    "webm": "audio/webm",
}


def probe(path: Path) -> tuple[float, str] | None:
    """(duration seconds, content type) when the file has audio and no video stream, else None."""
    result = subprocess.run(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_entries",
            "format=format_name,duration:stream=codec_type",
            "-of",
            "json",
            str(path),
        ],
        capture_output=True,
        text=True,
        timeout=30,
        check=False,
    )
    if result.returncode != 0:
        return None
    data = json.loads(result.stdout or "{}")
    types = {s.get("codec_type") for s in data.get("streams", [])}
    if "audio" not in types or "video" in types:
        return None
    fmt = data.get("format", {})
    names = fmt.get("format_name", "").split(",")
    content_type = next((CONTENT_TYPES[n] for n in names if n in CONTENT_TYPES), None)
    if content_type is None and {"mp4", "m4a", "mov"} & set(names):
        content_type = "audio/mp4"
    return float(fmt.get("duration") or 0.0), content_type or "application/octet-stream"


def to_wav(path: Path) -> bytes:
    result = subprocess.run(
        [
            "ffmpeg",
            "-v",
            "error",
            "-i",
            str(path),
            "-ac",
            "1",
            "-ar",
            "16000",
            "-c:a",
            "pcm_s16le",
            "-f",
            "wav",
            "-",
        ],
        capture_output=True,
        timeout=60,
        check=True,
    )
    return result.stdout
