"""Record a live model run once, replay it later without a key or network (demo safety net).

`MODEL_RECORD_PATH` wraps the live client and writes every successful structured call to a JSON file.
`MODEL_REPLAY_PATH` serves those answers back: checklist, findings and promise ledger
come out the same as in the recorded run, in seconds. A call the recording does not hold fails like an
unavailable model, so the run ends `partial` instead of inventing an answer.
"""

import hashlib
import json
import os
from collections import defaultdict
from pathlib import Path
from typing import TypeVar

from pydantic import BaseModel

from reonsight.integrations.model import (
    ImageBytes,
    ModelClient,
    ModelUnavailable,
    Part,
    Text,
    VideoFile,
)

T = TypeVar("T", bound=BaseModel)
FORMAT = 1


def digest(task: str, key: str, system: str, parts: list[Part], schema: type[BaseModel]) -> str:
    """Stable across sites and uploads: image bytes by hash, a video by label and window (its URI changes)."""
    h = hashlib.sha256()
    for piece in (task, key, schema.__name__, system):
        h.update(piece.encode())
        h.update(b"\0")
    for part in parts:
        if isinstance(part, Text):
            h.update(b"T" + part.text.encode())
        elif isinstance(part, ImageBytes):
            h.update(b"I" + hashlib.sha256(part.data).digest() + part.label.encode())
        elif isinstance(part, VideoFile):
            h.update(f"V{part.label}|{part.start}|{part.end}".encode())
        h.update(b"\0")
    return h.hexdigest()


class RecordingModel:
    """Passes every call to the live client and keeps the successful answers."""

    def __init__(self, inner: ModelClient, path: Path):
        self.inner, self.path = inner, path
        self.calls: list[dict] = []
        if path.exists():  # several runs (initial, then incremental) add to one recording
            self.calls = json.loads(path.read_text())["calls"]

    async def generate(self, *, task: str, key: str, system: str, parts: list[Part], schema: type[T]) -> T:
        result = await self.inner.generate(task=task, key=key, system=system, parts=parts, schema=schema)
        self.calls.append(
            {
                "task": task,
                "key": key,
                "digest": digest(task, key, system, parts, schema),
                "response": result.model_dump(mode="json"),
            }
        )
        self._save()
        return result

    async def upload_video(self, *, key: str, path: str, mime_type: str) -> VideoFile:
        return await self.inner.upload_video(key=key, path=path, mime_type=mime_type)

    def _save(self) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        tmp = self.path.with_suffix(".tmp")
        tmp.write_text(json.dumps({"format": FORMAT, "calls": self.calls}, ensure_ascii=False, indent=1))
        os.replace(tmp, self.path)


class ReplayModel:
    """Answers from a recording: the exact prompt first, else the same task and unit of work, in order."""

    def __init__(self, path: Path):
        data = json.loads(path.read_text())
        if data.get("format") != FORMAT:
            raise ValueError(f"{path.name}: not a model recording (format {data.get('format')!r})")
        self.by_digest: dict[str, list[dict]] = defaultdict(list)
        self.by_unit: dict[tuple[str, str], list[dict]] = defaultdict(list)
        for call in data["calls"]:
            self.by_digest[call["digest"]].append(call)
            self.by_unit[(call["task"], call["key"])].append(call)
        self.served: dict[tuple[str, str], int] = defaultdict(int)
        self.misses: list[tuple[str, str]] = []

    async def generate(self, *, task: str, key: str, system: str, parts: list[Part], schema: type[T]) -> T:
        exact = self.by_digest.get(digest(task, key, system, parts, schema))
        unit = self.by_unit.get((task, key))
        if exact:
            call = exact[-1]
        elif unit:  # the prompt carries run-specific text (IDs, revisions): serve the unit's answers in order
            n = self.served[(task, key)]
            call = unit[min(n, len(unit) - 1)]
            self.served[(task, key)] = n + 1
        else:
            self.misses.append((task, key))
            raise ModelUnavailable(f"{task}/{key}: not in the recording")
        return schema.model_validate(call["response"])

    async def upload_video(self, *, key: str, path: str, mime_type: str) -> VideoFile:
        return VideoFile(uri=f"replay://{key}", mime_type=mime_type, label=key)
