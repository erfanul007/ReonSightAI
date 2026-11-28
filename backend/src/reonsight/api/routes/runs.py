from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Header, Query
from fastapi.sse import EventSourceResponse, ServerSentEvent

from reonsight.api import views
from reonsight.api.errors import ApiError
from reonsight.api.schemas.runs import Run, RunEvent
from reonsight.auth.deps import ProfessionalSite, Session, SiteMember
from reonsight.db import models
from reonsight.runs import events as run_events
from reonsight.runs import service

router = APIRouter(prefix="/sites/{site_id}", tags=["runs"])


@router.post("/runs", status_code=202)
async def start_run(site_id: UUID, _: ProfessionalSite, session: Session) -> Run:
    try:
        run = await service.start_run(session, site_id)
    except service.RunRejected as exc:
        raise ApiError(409, "run_rejected", str(exc)) from None
    return views.run(run)


@router.get("/runs/{run_id}")
async def get_run(site_id: UUID, run_id: UUID, _: ProfessionalSite, session: Session) -> Run:
    run = await session.get(models.AnalysisRun, run_id)
    if run is None or run.site_id != site_id:
        raise ApiError(404, "not_found", "Not found.")
    return views.run(run)


@router.get(
    "/events",
    response_class=EventSourceResponse,
    responses={
        200: {
            "description": "Server-sent events; each `data` is a RunEvent. Resume with Last-Event-ID.",
            "content": {"text/event-stream": {"schema": RunEvent.model_json_schema()}},
        }
    },
)
async def events(
    site_id: UUID,
    principal: SiteMember,
    last_event_id: Annotated[int | None, Header()] = None,
    after: Annotated[int, Query(ge=0, description="Cursor to resume from (or Last-Event-ID)")] = 0,
    follow: Annotated[bool, Query(description="false: send the backlog and close")] = True,
):
    cursor = last_event_id if last_event_id is not None else after
    async for row in run_events.stream(site_id, principal.role, cursor, follow=follow):
        if row is None:
            yield ServerSentEvent(comment="keep-alive")
            continue
        event = RunEvent.model_validate(row, from_attributes=True)
        yield ServerSentEvent(data=event, event=event.kind, id=str(event.cursor))
