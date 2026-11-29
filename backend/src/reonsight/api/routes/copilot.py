import subprocess
import tempfile
from pathlib import Path
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, File, UploadFile

from reonsight.api.errors import ApiError
from reonsight.api.schemas.copilot import CopilotIn, CopilotReply, Transcript
from reonsight.auth.deps import ProfessionalSite, Session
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
