from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field


class FollowupIn(BaseModel):
    clarification_ids: list[UUID] = Field(
        default_factory=list, description="Empty: every open homeowner request"
    )


class FollowupSendIn(BaseModel):
    text: str = Field(
        min_length=1, max_length=600, description="The approved text; the invite link is appended"
    )
    phone: str = Field(pattern=r"^\+[1-9]\d{7,14}$", description="E.164; only the last 3 digits are stored")


class Followup(BaseModel):
    id: UUID
    site_id: UUID
    clarification_ids: list[UUID]
    draft_text: str
    sent_text: str | None
    state: Literal["draft", "sent", "failed"]
    phone_suffix: str | None
    provider_message_id: str | None
    error: str | None
    invite_url: str | None = Field(description="Set once sent (or failed); copy it if the SMS did not go out")
    created_at: datetime
    sent_at: datetime | None
