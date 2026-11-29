from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, File, Form, UploadFile
from fastapi.responses import FileResponse, PlainTextResponse, Response

from reonsight.api import views
from reonsight.api.errors import ApiError
from reonsight.api.schemas.evidence import Evidence
from reonsight.auth.deps import ProfessionalSite, Session, SiteMember
from reonsight.evidence import service, storage
from reonsight.evidence.errors import EvidenceRejected

router = APIRouter(prefix="/sites/{site_id}/evidence", tags=["evidence"])

_CHUNK = 1024 * 1024


async def _chunks(upload: UploadFile):
    while chunk := await upload.read(_CHUNK):
        yield chunk


@router.get("")
async def list_evidence(site_id: UUID, _: ProfessionalSite, session: Session) -> list[Evidence]:
    return [views.evidence(e) for e in await service.list_for_site(session, site_id)]


@router.post("", status_code=201)
async def upload_evidence(
    site_id: UUID,
    principal: SiteMember,
    session: Session,
    file: Annotated[UploadFile | None, File(description="Photo, video or Reonic transcript JSON")] = None,
    note: Annotated[str | None, Form(max_length=10_000)] = None,
    visit_id: Annotated[UUID | None, Form()] = None,
    clarification_id: Annotated[UUID | None, Form(description="Required for homeowners")] = None,
) -> Evidence:
    if (file is None) == (note is None):
        raise ApiError(422, "file_or_note", "Send exactly one of `file` or `note`.")
    common = {
        "actor": principal.role,
        "user_id": principal.user_id,
        "visit_id": visit_id,
        "clarification_id": clarification_id,
    }
    try:
        if file is not None:
            row = await service.ingest_file(session, site_id, _chunks(file), filename=file.filename, **common)
        else:
            row = await service.ingest_note(session, site_id, note, **common)
    except EvidenceRejected as exc:
        raise ApiError(exc.status_code, exc.code, str(exc)) from None
    await session.commit()
    return views.evidence(row)


@router.get(
    "/{evidence_id}/content",
    response_class=FileResponse,
    responses={200: {"description": "The original file", "content": {"application/octet-stream": {}}}},
)
async def evidence_content(
    site_id: UUID, evidence_id: UUID, principal: SiteMember, session: Session
) -> Response:
    row = await service.get(session, site_id, evidence_id)
    # Homeowners may open only what they uploaded themselves.
    if row is None or (principal.role == "homeowner" and row.uploaded_by != "homeowner"):
        raise ApiError(404, "not_found", "Not found.")
    if row.kind == "note":
        return PlainTextResponse(row.meta["text"])
    try:
        path = storage.path_for(row.storage_key)
    except EvidenceRejected:
        raise ApiError(404, "not_found", "Not found.") from None
    if not path.is_file():  # the row outlived its file (store moved or cleaned)
        raise ApiError(404, "not_found", "Not found.")
    return FileResponse(path, media_type=row.content_type, headers={"Cache-Control": "private, max-age=3600"})
