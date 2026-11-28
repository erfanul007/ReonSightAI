"""ffprobe / ffmpeg via subprocess (D12). Arguments are lists; paths are generated, never user input."""

import json
import shutil
import subprocess
from dataclasses import dataclass
from pathlib import Path

from reonsight.evidence.errors import EvidenceRejected
from reonsight.evidence.limits import VIDEO_CODECS, VIDEO_FORMATS, VIDEO_MAX_SECONDS


def _tool(name: str) -> str:
    path = shutil.which(name)
    if path is None:
        raise RuntimeError(f"{name} is not installed (brew install ffmpeg)")
    return path


_CONTENT_TYPES = {"mp4": "video/mp4", "mov": "video/quicktime", "webm": "video/webm"}


@dataclass(frozen=True)
class VideoInfo:
    content_type: str
    duration_seconds: float
    codec: str
    has_audio: bool


def probe(path: Path) -> VideoInfo | None:
    """None when ffprobe does not see a supported video container."""
    result = subprocess.run(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_entries",
            "format=format_name,duration:stream=codec_type,codec_name",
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
    formats = set(data.get("format", {}).get("format_name", "").split(","))
    if not formats & VIDEO_FORMATS:
        return None
    streams = data.get("streams", [])
    video = next((s for s in streams if s.get("codec_type") == "video"), None)
    if video is None:
        return None
    if video.get("codec_name") not in VIDEO_CODECS:
        raise EvidenceRejected(
            "unsupported_codec", f"Video codec {video.get('codec_name')} is not supported."
        )
    duration = float(data["format"].get("duration") or 0)
    if duration <= 0:
        raise EvidenceRejected("corrupt_video", "Video duration could not be read.")
    if duration > VIDEO_MAX_SECONDS:
        raise EvidenceRejected("too_long", "Video exceeds 2 minutes.")
    container = "webm" if "webm" in formats else "mp4" if "mp4" in formats else "mov"
    return VideoInfo(
        content_type=_CONTENT_TYPES[container],
        duration_seconds=duration,
        codec=video["codec_name"],
        has_audio=any(s.get("codec_type") == "audio" for s in streams),
    )


def extract_frame(path: Path, t_seconds: float, out: Path) -> None:
    """One JPEG still at t_seconds (keyframes, D12)."""
    subprocess.run(
        [
            "ffmpeg",
            "-v",
            "error",
            "-y",
            "-ss",
            f"{t_seconds:.3f}",
            "-i",
            str(path),
            "-frames:v",
            "1",
            "-q:v",
            "2",
            str(out),
        ],
        capture_output=True,
        timeout=60,
        check=True,
    )
