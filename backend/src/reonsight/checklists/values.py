"""Answer values per item type (ARCHITECTURE §5)."""

from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, Field


class RadioValue(BaseModel):
    type: Literal["Radio"] = "Radio"
    part_id: str | None


class CheckboxValue(BaseModel):
    type: Literal["Checkbox"] = "Checkbox"
    part_ids: list[str]


class FreetextValue(BaseModel):
    type: Literal["Freetext"] = "Freetext"
    text: str


class ImageValue(BaseModel):
    type: Literal["Image"] = "Image"
    slots: dict[str, list[UUID]] = Field(description="part ID → evidence IDs")


AnswerValue = Annotated[RadioValue | CheckboxValue | FreetextValue | ImageValue, Field(discriminator="type")]
