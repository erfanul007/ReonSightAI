"""Pydantic mirror of checklist.types.ts in the dataset (D6). Field names keep the JSON spelling."""

import json
from pathlib import Path
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from reonsight.settings import REPO_ROOT

EXAMPLE_PATH = REPO_ROOT / "data/data_reonic_big_hack/checklist.example.en.json"

AllowedAttachmentType = Literal["Image", "Pdf", "Video", "Both", "All"]
ChecklistParentType = Literal[
    "h360Request",
    "h360Offer",
    "h360Installation",
    "b360Request",
    "b360Offer",
    "b360Installation",
    "electricalRequest",
    "electricalOffer",
    "electricalInstallation",
]


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)


class Condition(_Strict):
    type: Literal["partFilled"]
    filled: bool
    itemId: str
    partId: str


class ConditionalAction(_Strict):
    action: Literal["show", "hide"]
    condition: Condition


class _Item(_Strict):
    id: str
    conditionalAction: ConditionalAction | None = None


class CheckboxPart(_Strict):
    id: str
    text: str
    required: bool


class CheckboxItem(_Item):
    type: Literal["Checkbox"]
    title: str
    description: str
    parts: list[CheckboxPart]


class RadioPart(_Strict):
    id: str
    text: str


class RadioItem(_Item):
    type: Literal["Radio"]
    title: str
    description: str
    required: bool
    isDropdown: bool
    parts: list[RadioPart]


class ImagePart(_Strict):
    id: str
    title: str
    description: str
    required: bool
    maxAttachments: int = Field(ge=1, le=50)
    allowedAttachmentType: AllowedAttachmentType


class ImageItem(_Item):
    type: Literal["Image"]
    title: str
    description: str
    parts: list[ImagePart]


class FreetextItem(_Item):
    type: Literal["Freetext"]
    title: str
    description: str
    required: bool
    rows: int
    isSingleLine: bool


class SignatureItem(_Item):
    type: Literal["Signature"]
    title: str
    description: str
    required: bool
    locksSegment: bool
    signingPersonType: Literal["User", "Customer", "Other"]


class TitleItem(_Item):
    type: Literal["Title"]
    title: str


class DescriptionItem(_Item):
    type: Literal["Description"]
    title: str
    description: str


class PlannedLayoutItem(_Item):
    type: Literal["PlannedLayout"]
    title: str
    itemsToShow: list[str]


class DatasheetsItem(_Item):
    type: Literal["Datasheets"]
    title: str
    datasheetItemsToShow: list[str]
    warrantyItemsToShow: list[str]
    instructionItemsToShow: list[str]


class ComponentListItem(_Item):
    type: Literal["ComponentList"]
    title: str
    itemsToShow: list[str]


class CircuitPlanItem(_Item):
    type: Literal["CircuitPlan"]
    title: str


ChecklistItem = Annotated[
    CheckboxItem
    | RadioItem
    | ImageItem
    | FreetextItem
    | SignatureItem
    | TitleItem
    | DescriptionItem
    | PlannedLayoutItem
    | DatasheetsItem
    | ComponentListItem
    | CircuitPlanItem,
    Field(discriminator="type"),
]

# Items the copilot may write (PRD §8). Signature is human-only; the rest are display-only.
FILLABLE = (RadioItem, CheckboxItem, FreetextItem, ImageItem)
WithParts = CheckboxItem | RadioItem | ImageItem


class ChecklistSegment(_Strict):
    name: str
    textColor: str
    backgroundColor: str
    conditionalAction: ConditionalAction | None = None
    items: list[ChecklistItem]


class ChecklistBlock(_Strict):
    name: str
    textColor: str
    backgroundColor: str
    conditionalAction: ConditionalAction | None = None
    segments: list[ChecklistSegment]


class Checklist(_Strict):
    name: str | None = None
    type: ChecklistParentType
    blocks: list[ChecklistBlock]

    @model_validator(mode="after")
    def _check_references(self) -> Checklist:
        """Unique IDs; conditions point backwards only (block → earlier block, segment → earlier segment
        of the same block, item → earlier item of the same segment) at a Checkbox, Radio or Image part."""
        seen: dict[str, object] = {}
        for item in self.items():
            if item.id in seen:
                raise ValueError(f"duplicate item id {item.id}")
            seen[item.id] = item
        earlier_blocks: dict[str, object] = {}
        for b, block in enumerate(self.blocks):
            _check_condition(block.conditionalAction, earlier_blocks, f"block {b}")
            earlier_segments: dict[str, object] = {}
            for s, segment in enumerate(block.segments):
                _check_condition(segment.conditionalAction, earlier_segments, f"segment b{b}.s{s}")
                earlier_items: dict[str, object] = {}
                for item in segment.items:
                    _check_condition(item.conditionalAction, earlier_items, f"item {item.id}")
                    earlier_items[item.id] = item
                earlier_segments |= earlier_items
            earlier_blocks |= earlier_segments
        return self

    def items(self):
        for block in self.blocks:
            for segment in block.segments:
                yield from segment.items

    def item(self, item_id: str):
        for item in self.items():
            if item.id == item_id:
                return item
        raise KeyError(item_id)

    def dump(self) -> dict:
        return self.model_dump(mode="json", exclude_unset=True)


def _check_condition(action: ConditionalAction | None, allowed: dict[str, object], where: str) -> None:
    if action is None:
        return
    target = allowed.get(action.condition.itemId)
    if target is None:
        raise ValueError(f"{where}: condition must reference an earlier item, got {action.condition.itemId}")
    if not isinstance(target, (CheckboxItem, RadioItem, ImageItem)):
        raise ValueError(f"{where}: condition item must be Checkbox, Radio or Image")
    if action.condition.partId not in {p.id for p in target.parts}:
        raise ValueError(f"{where}: unknown part {action.condition.partId}")


def load_checklist(data: dict) -> Checklist:
    return Checklist.model_validate(data)


def load_example() -> tuple[Checklist, dict]:
    raw = json.loads(Path(EXAMPLE_PATH).read_text())
    return load_checklist(raw), raw
