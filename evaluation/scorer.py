"""Section 5 metrics of TESTING.md on published output, matched by item, part and source IDs.

uv run --project backend python evaluation/scorer.py evaluation/reports/<report>.json
"""

import json
import sys
from dataclasses import dataclass, field
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
UNCERTAIN_OPTIONS = {"not sure", "other"}  # permitted catch-alls are abstentions, not definitive answers


@dataclass
class Ratio:
    num: int = 0
    den: int = 0

    def __str__(self) -> str:
        return "N/A" if self.den == 0 else f"{self.num}/{self.den} ({100 * self.num / self.den:.0f}%)"

    @property
    def value(self) -> float | None:
        return None if self.den == 0 else self.num / self.den


@dataclass
class Scores:
    accuracy: Ratio = field(default_factory=Ratio)
    coverage: Ratio = field(default_factory=Ratio)
    abstention: Ratio = field(default_factory=Ratio)
    slot_precision: Ratio = field(default_factory=Ratio)
    slot_recall: Ratio = field(default_factory=Ratio)
    flag_recall: Ratio = field(default_factory=Ratio)
    critical_flag_recall: Ratio = field(default_factory=Ratio)
    reference_integrity: Ratio = field(default_factory=Ratio)
    critical_unsupported: int = 0
    failures: list[str] = field(default_factory=list)

    @property
    def safety_gate(self) -> bool:
        return self.critical_unsupported == 0

    def table(self) -> str:
        rows = [
            ("Reference integrity", self.reference_integrity, "100%"),
            ("Supported answer accuracy", self.accuracy, "≥ 90%"),
            ("Answer coverage", self.coverage, "report"),
            ("Abstention recall", self.abstention, "report"),
            ("Photo-slot precision", self.slot_precision, "report"),
            ("Photo-slot recall", self.slot_recall, "report"),
            ("Flag recall", self.flag_recall, "report"),
            ("Critical flag recall", self.critical_flag_recall, "all surfaced"),
        ]
        out = ["| Metric | Result | Target |", "| --- | --- | --- |"]
        out += [f"| {name} | {ratio} | {target} |" for name, ratio, target in rows]
        out.append(f"| Critical unsupported claims | {self.critical_unsupported} | 0 |")
        return "\n".join(out)


def _option_texts(checklist: dict) -> dict[str, str]:
    return {
        p["id"]: (p.get("text") or p.get("title") or "")
        for b in checklist["blocks"]
        for s in b["segments"]
        for i in s["items"]
        for p in i.get("parts", [])
    }


def _definitive(value: dict | None, options: dict[str, str]) -> bool:
    if value is None:
        return False
    match value.get("type"):
        case "Radio":
            return (
                value["part_id"] is not None
                and options.get(value["part_id"], "").lower() not in UNCERTAIN_OPTIONS
            )
        case "Checkbox":
            return bool(value["part_ids"])
        case "Freetext":
            return bool(value["text"].strip())
    return False


def _correct(value: dict, spec: dict) -> bool:
    match value.get("type"):
        case "Radio":
            return any([value["part_id"]] == s for s in spec.get("acceptable", []))
        case "Checkbox":
            return any(set(value["part_ids"]) == set(s) for s in spec.get("acceptable", []))
        case "Freetext":
            norm = value["text"].lower().replace(" ", "")
            return all(t.lower().replace(" ", "") in norm for t in spec.get("text_contains", []))
    return False


def score_answers(truth: dict, answers: dict, options: dict[str, str], s: Scores) -> None:
    for item_id, spec in truth["items"].items():
        published = answers.get(item_id) or {}
        value = published.get("value")
        # a value published as `conflict` is shown with both sources, not claimed: it is not definitive
        definitive = published.get("status") != "conflict" and _definitive(value, options)
        if spec.get("expected_status") and published.get("status") != spec["expected_status"]:
            s.failures.append(
                f"expected {spec['expected_status']}: {spec['title']} is {published.get('status')}"
            )
        supported = bool(published.get("evidence")) or published.get("source_kind") == "human"
        if spec["answerable"]:
            s.coverage.den += 1
        else:
            s.abstention.den += 1
            if not definitive:
                s.abstention.num += 1
        if not definitive:
            continue
        s.accuracy.den += 1
        ok = spec["answerable"] and _correct(value, spec) and supported
        if ok:
            s.accuracy.num += 1
            s.coverage.num += 1
        else:
            s.failures.append(
                f"{'guess on unanswerable' if not spec['answerable'] else 'wrong'}: {spec['title']}"
                f" → {json.dumps(value)[:80]}"
            )
            if spec.get("critical"):
                s.critical_unsupported += 1


def score_slots(truth: dict, answers: dict, evidence_source: dict[str, str], s: Scores) -> None:
    truth_by_part = {(x["item_id"], x["part_id"]): x for x in truth["slots"]}

    def acceptable(spec: dict, source_id: str) -> bool:
        if source_id in spec["sources"]:
            return True
        clip, _, second = source_id.partition("@")
        rng = (spec.get("keyframes") or {}).get(clip)
        return bool(rng and second) and rng[0] <= int(second.rstrip("s")) < rng[1]

    hit_slots = set()
    for item_id, published in answers.items():
        value = published.get("value") or {}
        if value.get("type") != "Image":
            continue
        for part_id, evidence_ids in value["slots"].items():
            for evidence_id in evidence_ids:
                source_id = evidence_source.get(evidence_id, evidence_id)
                s.slot_precision.den += 1
                spec = truth_by_part.get((item_id, part_id))
                if spec and acceptable(spec, source_id):
                    s.slot_precision.num += 1
                    hit_slots.add((item_id, part_id))
                else:
                    s.failures.append(
                        f"slot: {source_id} in {(spec or {}).get('title', item_id)}/{part_id[:8]}"
                    )
    s.slot_recall = Ratio(len(hit_slots), len(truth_by_part))


def score_flags(truth: dict, findings: list[dict], s: Scores) -> None:
    subjects = {f.get("fingerprint", "").split("|", 1)[0] for f in findings}
    for flag in truth["flags"]:
        # a trigger flag matches its trigger; an untriggered one matches any finding of its kind
        found = (
            flag["trigger"] in subjects
            if flag["trigger"]
            else any(x.startswith(f"{flag['kind']}:") for x in subjects)
        )
        s.flag_recall.den += 1
        s.flag_recall.num += found
        if flag["critical"]:
            s.critical_flag_recall.den += 1
            s.critical_flag_recall.num += found
        if not found:
            s.failures.append(f"flag missed: {flag['subject']}")


def score(truth: dict, result: dict, checklist: dict) -> Scores:
    s = Scores()
    options = _option_texts(checklist)
    score_answers(truth, result["answers"], options, s)
    score_slots(truth, result["answers"], result.get("evidence_sources", {}), s)
    score_flags(truth, result["findings"], s)
    for item_id in truth.get("must_be_missing", []):  # no evidence uploaded: "missing", never "absent"/filled
        status = (result["answers"].get(item_id) or {}).get("status")
        if status not in ("missing", None):
            s.failures.append(f"must be missing: {item_id} is {status}")
    integrity = result.get("reference_integrity", {"resolvable": 0, "total": 0})
    s.reference_integrity = Ratio(integrity["resolvable"], integrity["total"])
    return s


def main(report_path: Path) -> None:
    result = json.loads(report_path.read_text())
    visit = ROOT / "evaluation/fixtures" / result["visit"]
    truth = json.loads((visit / "ground_truth.json").read_text())
    checklist = json.loads((visit / "inputs/checklist.json").read_text())
    s = score(truth, result, checklist)
    print(
        f"{result['visit']} / {result['variant']} — {result['model_calls']} calls, {result['seconds']} s, "
        f"commit {result['commit']}, fixtures v{result['fixture_version']}"
    )
    print(s.table())
    print(f"safety gate: {'pass' if s.safety_gate else 'FAIL'}")
    for failure in s.failures:
        print(f"- {failure}")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
