from uuid import UUID

from pydantic import BaseModel

from reonsight.vocab import Role


class Me(BaseModel):
    role: Role
    user_id: UUID | None = None
    email: str | None = None
    display_name: str | None = None
    site_id: UUID | None = None  # set for homeowners: the one site they may access


class PersonaIn(BaseModel):
    role: Role
    site_id: UUID | None = None  # required for homeowner
