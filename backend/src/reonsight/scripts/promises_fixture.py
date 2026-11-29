"""Write the frontend's demo-replay promise fixture from the real detector (spec 2026-11-29-promise-ledger).

    uv run python -m reonsight.scripts.promises_fixture
A unit test fails when the committed fixture drifts from the detector.
"""

import json
import sys

from reonsight.checklists.model import FreetextItem, ImageItem, load_example
from reonsight.pipeline.validate import is_unsafe
from reonsight.promises import detect, readings
from reonsight.settings import REPO_ROOT

TRANSCRIPT = REPO_ROOT / "data/data_reonic_big_hack/transcript-2.json"
OUT = REPO_ROOT / "frontend/src/features/promises/fixtures/transcript-2.promises.json"
SOURCE_ID = "transcript-1"  # the demo replay's neutral ID for this transcript


def build() -> dict:
    checklist, _ = load_example()
    images = [i for i in checklist.items() if isinstance(i, ImageItem)]
    meter_fields = [
        i.id for i in checklist.items() if isinstance(i, FreetextItem) and "meter number" in i.title.lower()
    ]
    segments = json.loads(TRANSCRIPT.read_text())["segments"]
    said = readings.extract(segments, None)
    speaker, found = detect.detect(segments, {r.segment for r in said if r.kind == "meter_number"})
    promises = []
    for p in found:
        rule = p.rule
        targets = [i for i in images if rule and rule.title and rule.title.search(i.title)]
        promises.append(
            {
                "id": f"{SOURCE_ID}-s{p.segment}",
                "sourceId": SOURCE_ID,
                "segment": p.segment,
                "tSeconds": p.t_seconds,
                "quote": p.quote,
                "medium": p.medium,
                "subject": rule.subject if rule else "Unclear subject",
                "rule": rule.key if rule else None,
                "itemIds": [i.id for i in targets],
                "itemTitle": targets[0].title if targets else None,
                "shots": p.shots,
                "requestQuestion": rule.ask if rule and rule.ask and not is_unsafe(rule.ask) else None,
            }
        )
    return {
        "consultantSpeaker": speaker,
        "meterNumberItemIds": meter_fields,
        "promises": promises,
        "readings": [
            {
                "id": f"{SOURCE_ID}-s{r.segment}-{r.kind}",
                "sourceId": SOURCE_ID,
                "kind": r.kind,
                "value": r.value,
                "unit": r.unit,
                "meter": r.meter,
                "segment": r.segment,
                "tSeconds": r.t_seconds,
                "quote": r.quote,
            }
            for r in said
        ],
    }


def render() -> str:
    return json.dumps(build(), indent=2, ensure_ascii=False) + "\n"


if __name__ == "__main__":
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(render())
    sys.stdout.write(f"wrote {OUT}\n")
