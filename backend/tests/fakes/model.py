"""Scripted fake model (TESTING §2). Replaces the provider at the ModelClient boundary only."""

from collections.abc import Callable
from typing import Any

from reonsight.integrations.model import ModelSchemaError, Part, T, VideoFile

MALFORMED = object()  # script entry: the provider returned JSON that does not match the schema

Entry = dict | BaseException | Callable[[list[Part]], Any] | object


class ScriptedModel:
    """`script[(task, key)]` is a response dict, an exception to raise, MALFORMED, a callable
    `parts -> entry`, or a list of entries consumed one call at a time. Any unscripted call fails the test."""

    def __init__(
        self, script: dict[tuple[str, str], Entry | list[Entry]], fallback: dict[str, Entry] | None = None
    ):
        self.script = {k: list(v) if isinstance(v, list) else [v] for k, v in script.items()}
        self.fallback = fallback or {}  # task → entry for keys a test does not script
        self.calls: list[tuple[str, str]] = []
        self.prompts: dict[tuple[str, str], list[Part]] = {}
        self.uploads: list[str] = []
        self.thoughts: list[str] = []  # thinking topics reported to `on_thought` before each answer

    async def generate(
        self, *, task: str, key: str, system: str, parts: list[Part], schema: type[T], on_thought=None
    ) -> T:
        call = (task, key)
        for thought in self.thoughts if on_thought else []:
            on_thought(thought)
        self.calls.append(call)
        self.prompts[call] = parts
        if call not in self.script and ":" in key and (task, key.split(":")[0]) in self.script:
            # a scripted "graph" sequence serves each "graph:<area>" key with its own copy
            self.script[call] = list(self.script[(task, key.split(":")[0])])
        entries = self.script.get(call) or ([self.fallback[task]] if task in self.fallback else None)
        if not entries:
            raise AssertionError(f"unexpected model call {call}")
        entry = entries.pop(0) if len(entries) > 1 else entries[0]
        if callable(entry) and not isinstance(entry, type):
            entry = entry(parts)
        if entry is MALFORMED:
            raise ModelSchemaError(f"{task}/{key}: malformed (scripted)")
        if isinstance(entry, BaseException):
            raise entry
        return schema.model_validate(entry)

    async def upload_video(self, *, key: str, path: str, mime_type: str) -> VideoFile:
        self.uploads.append(key)
        return VideoFile(uri=f"fake://{key}", mime_type=mime_type, label=key)

    def count(self, task: str | None = None) -> int:
        return sum(1 for t, _ in self.calls if task is None or t == task)
