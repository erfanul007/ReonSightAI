from uuid import UUID

from pydantic import BaseModel, Field

from reonsight.vocab import Role


class LoginIn(BaseModel):
    email: str = Field(min_length=3, max_length=320)
    password: str = Field(min_length=1, max_length=200)


class Me(BaseModel):
    role: Role
    user_id: UUID | None = None
    email: str | None = None
    display_name: str | None = None
    site_id: UUID | None = None  # set for homeowners: the one site they may access
