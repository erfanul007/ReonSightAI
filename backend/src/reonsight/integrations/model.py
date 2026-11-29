"""Provider-neutral model interface. Stages depend on this; only gemini.py knows the SDK."""

from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Protocol, TypeVar

from pydantic import BaseModel

T = TypeVar("T", bound=BaseModel)


@dataclass(frozen=True)
class Text:
    text: str


@dataclass(frozen=True)
class ImageBytes:
    data: bytes = field(repr=False)
    mime_type: str
    label: str  # neutral source ID shown to the model, e.g. photo-07


@dataclass(frozen=True)
class VideoFile:
    """An uploaded clip; `start`/`end` (seconds) restrict the model to a segment (Skeptic ± 3 s)."""

    uri: str
    mime_type: str
    label: str
    start: float | None = None
    end: float | None = None


Part = Text | ImageBytes | VideoFile


class ModelError(Exception):
    """Base for provider failures that the pipeline records per source/segment."""


class ModelAuthError(ModelError):
    """Bad key or no access: never retried."""


class ModelSchemaError(ModelError):
    """The response did not match the schema: never retried blindly."""


class ModelRefusal(ModelError):
    """The model declined or returned nothing."""


class ModelUnavailable(ModelError):
    """Transient failure that survived the retries (rate limit, 5xx, timeout)."""


class ModelClient(Protocol):
    async def generate(
        self,
        *,
        task: str,
        key: str,
        system: str,
        parts: list[Part],
        schema: type[T],
        on_thought: Callable[[str], None] | None = None,
    ) -> T:
        """One structured call. `key` names the unit of work (source or segment ID) for logs and fakes.
        `on_thought` receives a short topic line each time the model moves on while thinking (D47)."""
        ...

    async def upload_video(self, *, key: str, path: str, mime_type: str) -> VideoFile: ...
