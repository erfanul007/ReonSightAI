"""Evidence ingestion: validate, store, assign neutral IDs, bump site revisions."""

import asyncio
import hashlib
import json
import subprocess
from collections.abc import AsyncIterator, Callable
from pathlib import Path
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from reonsight.db import models
from reonsight.evidence import audio, photos, storage, transcripts, videos
from reonsight.evidence.errors import EvidenceRejected
from reonsight.evidence.limits import (
    MAX_UPLOAD_BYTES,
    NOTE_MAX_CHARS,
    TRANSCRIPT_MAX_BYTES,
    VOICE_MAX_BYTES,
    VOICE_MAX_SECONDS,
)
from reonsight.integrations.gradium import GradiumClient, SpeechToText, SttError
from reonsight.settings import get_settings
from reonsight.sites.service import bump_revision
from reonsight.vocab import Actor

PREFIX = {
    "photo": "photo",
    "video": "video",
    "transcript": "transcript",
    "note": "note",
    "voice_note": "voice",
}


async def next_source_id(session: AsyncSession, site_id: UUID, kind: str) -> str:
    """photo-01, photo-02, … per site and kind; the site row lock serialises concurrent uploads."""
    site = await session.scalar(select(models.Site).where(models.Site.id == site_id).with_for_update())
    counter = dict(site.evidence_counter)
    counter[kind] = counter.get(kind, 0) + 1
    site.evidence_counter = counter
    return f"{PREFIX[kind]}-{counter[kind]:02d}"


async def _check_links(
    session: AsyncSession, site_id: UUID, actor: Actor, visit_id: UUID | None, clarification_id: UUID | None
) -> None:
    if visit_id is not None:
        visit = await session.get(models.Visit, visit_id)
        if visit is None or visit.site_id != site_id:
            raise EvidenceRejected("unknown_visit", "Visit not found on this site.", 404)
    if actor == "homeowner":
        if clarification_id is None:
            raise EvidenceRejected("clarification_required", "Homeowners upload only for a request.", 403)
        request = await session.get(models.Clarification, clarification_id)
        if (
            request is None
            or request.site_id != site_id
            or request.target_role != "homeowner"
            or request.state != "open"
        ):
            raise EvidenceRejected("unknown_request", "This request is not open for you.", 403)
    elif clarification_id is not None:
        request = await session.get(models.Clarification, clarification_id)
        if request is None or request.site_id != site_id:
            raise EvidenceRejected("unknown_request", "Request not found on this site.", 404)


def _classify(staged: storage.Staged) -> tuple[str, dict]:
    """Detect the evidence kind from content, never from the filename."""
    if transcripts.looks_like_json(staged.path):
        if staged.size_bytes > TRANSCRIPT_MAX_BYTES:
            raise EvidenceRejected("too_large", "Transcript exceeds 5 MB.", 413)
        transcript = transcripts.parse(staged.path)
        return "transcript", {
            "content_type": "application/json",
            "meta": {"meeting_name": transcript.meetingName, "segment_count": len(transcript.segments)},
        }
    if info := photos.inspect(staged.path, staged.size_bytes):
        return "photo", {
            "content_type": info.content_type,
            "meta": {"width": info.width, "height": info.height},
        }
    if audio_info := audio.probe(staged.path):
        seconds, content_type = audio_info
        if staged.size_bytes > VOICE_MAX_BYTES or seconds > VOICE_MAX_SECONDS:
            raise EvidenceRejected("too_large", "Voice notes are limited to 2 minutes and 25 MB.", 413)
        return "voice_note", {"content_type": content_type, "duration_seconds": seconds, "meta": {}}
    if info := videos.probe(staged.path):
        return "video", {
            "content_type": info.content_type,
            "duration_seconds": info.duration_seconds,
            "meta": {"codec": info.codec, "has_audio": info.has_audio},
        }
    raise EvidenceRejected(
        "unsupported_type", "Upload a JPEG/PNG/WebP photo, MP4/MOV/WebM video, voice note or transcript."
    )


async def ingest_file(
    session: AsyncSession,
    site_id: UUID,
    chunks: AsyncIterator[bytes],
    *,
    filename: str | None,
    actor: Actor,
    user_id: UUID | None,
    visit_id: UUID | None = None,
    clarification_id: UUID | None = None,
) -> models.Evidence:
    await _check_links(session, site_id, actor, visit_id, clarification_id)
    staged = await storage.stage(chunks, MAX_UPLOAD_BYTES)
    try:
        kind, fields = await asyncio.to_thread(_classify, staged)
        # Serialize duplicate detection with source ID allocation for concurrent retries.
        await session.scalar(select(models.Site.id).where(models.Site.id == site_id).with_for_update())
        existing = await session.scalar(
            select(models.Evidence).where(
                models.Evidence.site_id == site_id,
                models.Evidence.sha256 == staged.sha256,
                models.Evidence.kind == kind,
                models.Evidence.uploaded_by == actor,
                models.Evidence.uploaded_by_user_id == user_id,
                models.Evidence.visit_id == visit_id,
                models.Evidence.clarification_id == clarification_id,
            )
        )
        if existing is not None:  # same bytes again: idempotent, no new evidence
            storage.discard(staged)
            return existing
        key = storage.commit(staged, site_id)
    except BaseException:
        storage.discard(staged)
        raise
    row = models.Evidence(
        site_id=site_id,
        visit_id=visit_id,
        source_id=await next_source_id(session, site_id, kind),
        kind=kind,
        filename=Path(filename).name[:200] if filename else None,  # display only, never a path
        size_bytes=staged.size_bytes,
        sha256=staged.sha256,
        storage_key=key,
        clarification_id=clarification_id,
        uploaded_by=actor,
        uploaded_by_user_id=user_id,
        **fields,
    )
    session.add(row)
    await bump_revision(session, site_id, input_changed=True)
    await session.flush()
    if kind == "voice_note":
        # shortcut: STT (~4 s) runs inside the upload transaction, holding the site lock; move to a
        # background task if notes get long or uploads concurrent
        await _transcribe(session, row)
    return row


def _default_stt() -> SpeechToText | None:
    key = get_settings().gradium_api_key
    return GradiumClient(key.get_secret_value()) if key and key.get_secret_value() else None


stt_factory: Callable[[], SpeechToText | None] = _default_stt


async def _one(data: bytes) -> AsyncIterator[bytes]:
    yield data


async def _transcribe(session: AsyncSession, row: models.Evidence) -> None:
    """Voice note → derived Reonic transcript evidence (D30). Failure keeps the audio with a fallback hint."""
    stt = stt_factory()
    try:
        if stt is None:
            raise SttError("Voice transcription is not configured")
        wav = await asyncio.to_thread(audio.to_wav, storage.root() / row.storage_key)
        parts = await stt.transcribe(wav)
        if not parts:
            raise SttError("No speech recognised")
    except (SttError, subprocess.CalledProcessError, subprocess.TimeoutExpired) as exc:
        row.processing = "failed"
        row.meta = {"error": f"{str(exc)[:160]}. Upload a transcript or type a note instead."}
        return
    speaker = "Consultant" if row.uploaded_by == "professional" else "Homeowner"
    data = json.dumps(
        {
            "meetingName": f"Voice note {row.source_id}",
            "segments": [{"timeSeconds": round(t, 2), "speaker": speaker, "text": text} for t, text in parts],
        },
        ensure_ascii=False,
    ).encode()
    staged = await storage.stage(_one(data), TRANSCRIPT_MAX_BYTES)
    session.add(
        models.Evidence(
            site_id=row.site_id,
            visit_id=row.visit_id,
            source_id=await next_source_id(session, row.site_id, "transcript"),
            kind="transcript",
            filename=None,
            content_type="application/json",
            size_bytes=staged.size_bytes,
            sha256=staged.sha256,
            storage_key=storage.commit(staged, row.site_id),
            derived_from_id=row.id,
            derived_t_seconds=0.0,
            clarification_id=row.clarification_id,
            uploaded_by=row.uploaded_by,
            uploaded_by_user_id=row.uploaded_by_user_id,
            meta={"meeting_name": f"Voice note {row.source_id}", "segment_count": len(parts)},
        )
    )
    row.processing = "processed"
    await session.flush()


async def ingest_note(
    session: AsyncSession,
    site_id: UUID,
    text: str,
    *,
    actor: Actor,
    user_id: UUID | None,
    visit_id: UUID | None = None,
    clarification_id: UUID | None = None,
) -> models.Evidence:
    text = text.strip()
    if not text or len(text) > NOTE_MAX_CHARS:
        raise EvidenceRejected("invalid_note", f"A note needs 1 to {NOTE_MAX_CHARS} characters.")
    await _check_links(session, site_id, actor, visit_id, clarification_id)
    data = text.encode()
    row = models.Evidence(
        site_id=site_id,
        visit_id=visit_id,
        source_id=await next_source_id(session, site_id, "note"),
        kind="note",
        content_type="text/plain",
        size_bytes=len(data),
        sha256=hashlib.sha256(data).hexdigest(),
        clarification_id=clarification_id,
        uploaded_by=actor,
        uploaded_by_user_id=user_id,
        meta={"text": text},
    )
    session.add(row)
    await bump_revision(session, site_id, input_changed=True)
    await session.flush()
    return row


async def list_for_site(session: AsyncSession, site_id: UUID) -> list[models.Evidence]:
    rows = await session.scalars(
        select(models.Evidence).where(models.Evidence.site_id == site_id).order_by(models.Evidence.created_at)
    )
    return list(rows)


async def get(session: AsyncSession, site_id: UUID, evidence_id: UUID) -> models.Evidence | None:
    row = await session.get(models.Evidence, evidence_id)
    return row if row is not None and row.site_id == site_id else None


def load_transcript(row: models.Evidence) -> transcripts.Transcript:
    return transcripts.parse(storage.path_for(row.storage_key))


async def add_keyframe(
    session: AsyncSession, video: models.Evidence, t_seconds: float, jpeg: bytes
) -> models.Evidence:
    """Derived photo evidence at a cited second of a clip (D12). Idempotent per (clip, second)."""
    source_id = f"{video.source_id}@{round(t_seconds)}s"
    existing = await session.scalar(
        select(models.Evidence).where(
            models.Evidence.site_id == video.site_id, models.Evidence.source_id == source_id
        )
    )
    if existing is not None:
        return existing

    async def chunks():
        yield jpeg

    staged = await storage.stage(chunks(), MAX_UPLOAD_BYTES)
    key = storage.commit(staged, video.site_id)
    row = models.Evidence(
        site_id=video.site_id,
        visit_id=video.visit_id,
        source_id=source_id,
        kind="keyframe",
        content_type="image/jpeg",
        size_bytes=staged.size_bytes,
        sha256=staged.sha256,
        storage_key=key,
        derived_from_id=video.id,
        derived_t_seconds=float(round(t_seconds)),
        uploaded_by="ai",
        processing="processed",
    )
    session.add(row)
    await session.flush()
    return row
