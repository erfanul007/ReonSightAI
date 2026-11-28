"""Gemini via the official google-genai SDK (D4). The only module that imports it."""

import asyncio
import logging
import random

from google import genai
from google.genai import errors, types
from pydantic import ValidationError

from reonsight.integrations.model import (
    ImageBytes,
    ModelAuthError,
    ModelRefusal,
    ModelSchemaError,
    ModelUnavailable,
    Part,
    T,
    Text,
    VideoFile,
)
from reonsight.pipeline.routing import Routing

log = logging.getLogger(__name__)

_TRANSIENT_CODES = {408, 429, 500, 502, 503, 504}


def is_transient(exc: BaseException) -> bool:
    if isinstance(exc, TimeoutError):
        return True
    if isinstance(exc, errors.APIError):
        return exc.code in _TRANSIENT_CODES
    return False


def is_auth(exc: BaseException) -> bool:
    return isinstance(exc, errors.APIError) and exc.code in (401, 403)


def _to_part(part: Part) -> list[types.Part]:
    match part:
        case Text(text=text):
            return [types.Part.from_text(text=text)]
        case ImageBytes(data=data, mime_type=mime, label=label):
            return [types.Part.from_text(text=f"[{label}]"), types.Part.from_bytes(data=data, mime_type=mime)]
        case VideoFile(uri=uri, mime_type=mime, label=label, start=start, end=end):
            metadata = None
            if start is not None or end is not None:
                metadata = types.VideoMetadata(
                    start_offset=f"{start or 0:.1f}s", end_offset=f"{end:.1f}s" if end is not None else None
                )
            return [
                types.Part.from_text(text=f"[{label}]"),
                types.Part(file_data=types.FileData(file_uri=uri, mime_type=mime), video_metadata=metadata),
            ]
    raise TypeError(part)


class GeminiClient:
    def __init__(self, api_key: str, routing: Routing):
        self._client = genai.Client(api_key=api_key)
        self._routing = routing
        self._semaphore = asyncio.Semaphore(routing.execution.max_concurrent_requests)

    async def generate(self, *, task: str, key: str, system: str, parts: list[Part], schema: type[T]) -> T:
        cfg = self._routing.for_task(task)
        config = types.GenerateContentConfig(
            system_instruction=system,
            response_mime_type="application/json",
            response_schema=schema,
            automatic_function_calling=types.AutomaticFunctionCallingConfig(disable=True),
        )
        contents = [p for part in parts for p in _to_part(part)]
        for attempt in range(cfg.max_retries + 1):
            try:
                async with self._semaphore:
                    response = await asyncio.wait_for(
                        self._client.aio.models.generate_content(
                            model=cfg.model, contents=contents, config=config
                        ),
                        timeout=cfg.timeout_seconds,
                    )
                break
            except Exception as exc:
                if is_auth(exc):
                    raise ModelAuthError(f"{task}/{key}: {exc}") from exc
                if not is_transient(exc) or attempt == cfg.max_retries:
                    raise ModelUnavailable(f"{task}/{key}: {exc}") from exc
                delay = 2**attempt + random.random()  # noqa: S311 — jitter, not crypto
                log.warning("model %s/%s transient error, retry in %.1fs: %s", task, key, delay, exc)
                await asyncio.sleep(delay)
        text = response.text
        if not text:
            reason = response.candidates[0].finish_reason if response.candidates else "no candidates"
            raise ModelRefusal(f"{task}/{key}: empty response ({reason})")
        try:
            return schema.model_validate_json(text)
        except ValidationError as exc:
            raise ModelSchemaError(f"{task}/{key}: {exc.error_count()} schema errors") from exc

    async def upload_video(self, *, key: str, path: str, mime_type: str) -> VideoFile:
        try:
            uploaded = await self._client.aio.files.upload(
                file=path, config=types.UploadFileConfig(mime_type=mime_type)
            )
            for _ in range(120):  # processing usually takes seconds for ≤ 2 min clips
                if uploaded.state and uploaded.state.name == "ACTIVE":
                    return VideoFile(uri=uploaded.uri, mime_type=mime_type, label=key)
                if uploaded.state and uploaded.state.name == "FAILED":
                    raise ModelUnavailable(f"video {key}: processing failed")
                await asyncio.sleep(1)
                uploaded = await self._client.aio.files.get(name=uploaded.name)
        except errors.APIError as exc:
            if is_auth(exc):
                raise ModelAuthError(f"video {key}: {exc}") from exc
            raise ModelUnavailable(f"video {key}: {exc}") from exc
        raise ModelUnavailable(f"video {key}: still processing after 120 s")
