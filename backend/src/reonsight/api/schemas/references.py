from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel


class ExternalReference(BaseModel):
    """A web reference for identified equipment (FR-12). Never evidence of the site's condition."""

    id: UUID
    query: str
    title: str
    url: str
    snippet: str
    source_kind: Literal["external"] = "external"
    fetched_at: datetime
