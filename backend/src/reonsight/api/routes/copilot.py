from uuid import UUID

from fastapi import APIRouter

from reonsight.api.errors import ApiError
from reonsight.api.schemas.copilot import CopilotIn, CopilotReply
from reonsight.auth.deps import ProfessionalSite, Session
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
