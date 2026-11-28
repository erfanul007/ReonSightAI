"""Draft labels for the 48 dataset photos (T13a). Labels are evaluation-only and never reach the pipeline.
Run: cd backend && uv run python ../evaluation/scripts/label_photos.py"""

import asyncio
import json
from pathlib import Path

from pydantic import BaseModel

from reonsight.checklists.model import ImageItem, load_example
from reonsight.integrations.gemini import GeminiClient
from reonsight.integrations.model import ImageBytes, Text
from reonsight.pipeline.routing import load_routing
from reonsight.settings import REPO_ROOT, get_settings

PHOTOS = sorted((REPO_ROOT / "data/data_reonic_big_hack/Hackathon Images").glob("*.jpeg"))
OUT = REPO_ROOT / "evaluation/fixtures/photo_labels.json"


class Slot(BaseModel):
    item_title: str
    part_title: str


class Label(BaseModel):
    content: str
    subjects: list[str]
    readable_text: list[str]
    quality_issues: list[str]
    risk_cues: list[
        str
    ]  # e.g. wooden meter board, screw-in fuses, corrugated fibre cement, no hot water tank
    slots: list[Slot]


def slot_catalogue() -> str:
    checklist, _ = load_example()
    lines = []
    for item in checklist.items():
        if isinstance(item, ImageItem):
            lines += [f"- {item.title} / {p.title}" for p in item.parts if p.allowedAttachmentType != "Pdf"]
    return "\n".join(dict.fromkeys(lines))


async def main() -> None:
    settings = get_settings()
    client = GeminiClient(settings.gemini_api_key.get_secret_value(), load_routing())
    catalogue = slot_catalogue()
    system = (
        "You label photos for an evaluation dataset of renewable-energy home visits. Describe only what is "
        "visible. slots: which of these checklist photo slots the photo would satisfy (exact titles), possibly "
        "none:\n" + catalogue
    )
    existing = json.loads(OUT.read_text()) if OUT.exists() else {}

    async def one(path: Path):
        if path.name in existing:
            return path.name, existing[path.name]
        label = await client.generate(
            task="vision",
            key=path.name,
            system=system,
            parts=[ImageBytes(path.read_bytes(), "image/jpeg", "photo"), Text("Label this photo.")],
            schema=Label,
        )
        print("labelled", path.name, "|", label.content[:80], flush=True)
        return path.name, label.model_dump()

    results = await asyncio.gather(*(one(p) for p in PHOTOS), return_exceptions=True)
    labels = dict(existing)
    for r in results:
        if isinstance(r, BaseException):
            print("failed:", r, flush=True)
        else:
            labels[r[0]] = r[1]
    OUT.write_text(json.dumps(dict(sorted(labels.items())), indent=2, ensure_ascii=False) + "\n")
    print(f"wrote {len(labels)}/{len(PHOTOS)} labels to {OUT}", flush=True)


if __name__ == "__main__":
    asyncio.run(main())
