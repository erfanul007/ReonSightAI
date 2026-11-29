import asyncio
import json
import subprocess
import tempfile
from pathlib import Path
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, File, UploadFile
from fastapi.responses import StreamingResponse

from reonsight.api.errors import ApiError
from reonsight.api.schemas.copilot import CopilotIn, CopilotReply, Transcript
from reonsight.auth.deps import ProfessionalSite, Session
from reonsight.db.session import get_sessionmaker
from reonsight.evidence import audio
from reonsight.evidence import service as evidence
from reonsight.evidence.limits import VOICE_MAX_BYTES
from reonsight.integrations.gradium import SttError
from reonsight.integrations.model import ModelError
from reonsight.pipeline.routing import get_routing
from reonsight.pipeline.stages import copilot
from reonsight.runs import service as runs

router = APIRouter(tags=["copilot"])


@router.post("/sites/{site_id}/copilot")
async def ask_copilot(
    site_id: UUID, body: CopilotIn, principal: ProfessionalSite, session: Session
) -> CopilotReply:
    try:
        return await copilot.ask(
            session, site_id, body.question, runs.model_factory(), get_routing().defaults.model
        )
    except ModelError as exc:
        raise ApiError(503, "model_unavailable", f"The copilot could not answer right now: {exc}") from None


@router.post(
    "/sites/{site_id}/copilot/stream",
    response_class=StreamingResponse,
    responses={
        200: {
            "content": {"application/x-ndjson": {}},
            "description": "thinking lines, then one reply or error",
        }
    },
)
async def ask_copilot_stream(
    site_id: UUID, body: CopilotIn, principal: ProfessionalSite
) -> StreamingResponse:
    """The same answer as `/copilot`, preceded by what the model is thinking about (D47). NDJSON lines:
    `{"type":"thinking","topic"}` any number of times, then `{"type":"reply","reply"}` or
    `{"type":"error","code","message"}`."""

    async def lines():
        topics: asyncio.Queue[str | None] = asyncio.Queue()

        async def answer() -> dict:
            try:
                # its own session: the request's is closed by the time the body streams
                async with get_sessionmaker()() as session:
                    reply = await copilot.ask(
                        session,
                        site_id,
                        body.question,
                        runs.model_factory(),
                        get_routing().defaults.model,
                        on_thought=topics.put_nowait,
                    )
                return {"type": "reply", "reply": reply.model_dump(mode="json")}
            except ModelError as exc:
                message = f"The copilot could not answer right now: {exc}"
                return {"type": "error", "code": "model_unavailable", "message": message}
            finally:
                topics.put_nowait(None)

        task = asyncio.create_task(answer())
        try:
            while (line := await topics.get()) is not None:
                yield json.dumps({"type": "thinking", "topic": line}) + "\n"
            yield json.dumps(await task) + "\n"
        finally:
            task.cancel()  # the client went away: stop paying for the answer

    return StreamingResponse(lines(), media_type="application/x-ndjson")


@router.post("/sites/{site_id}/copilot/transcribe")
async def transcribe_question(
    site_id: UUID,
    principal: ProfessionalSite,
    file: Annotated[UploadFile, File(description="Recorded audio")],
) -> Transcript:
    """A spoken question → text (D46). The audio is input, not evidence: nothing is stored."""
    data = await file.read(VOICE_MAX_BYTES + 1)
    if len(data) > VOICE_MAX_BYTES:
        raise ApiError(413, "too_large", "Spoken questions are limited to 25 MB.")
    with tempfile.NamedTemporaryFile() as tmp:
        tmp.write(data)
        tmp.flush()
        try:
            wav = audio.to_wav(Path(tmp.name))
        except subprocess.CalledProcessError, subprocess.TimeoutExpired:
            raise ApiError(422, "not_audio", "That file is not audio I can read.") from None
    stt = evidence.stt_factory()
    try:
        if stt is None:
            raise SttError("Voice transcription is not configured")
        heard = await stt.transcribe(wav)
    except SttError as exc:
        raise ApiError(503, "stt_unavailable", f"I could not transcribe that right now: {exc}") from None
    text = " ".join(t for _, t in heard).strip()
    if not text:
        raise ApiError(422, "nothing_heard", "I did not hear a question in that recording.")
    return Transcript(
        text=text[0].upper() + text[1:]
    )  # Gradium returns lowercase; it shows as a chat message
