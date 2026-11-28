"""TESTING §5 worked example: 10 answerable + 3 unanswerable, 9 definitive answers, 8 correct, 1 guess."""

import importlib.util
from pathlib import Path

import pytest

pytestmark = pytest.mark.unit

_spec = importlib.util.spec_from_file_location("scorer", Path(__file__).parents[3] / "evaluation/scorer.py")
scorer = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(scorer)

CHECKLIST = {
    "blocks": [
        {
            "segments": [
                {
                    "items": [
                        {
                            "id": f"i{n}",
                            "parts": [
                                {"id": f"i{n}-yes", "text": "Yes"},
                                {"id": f"i{n}-ns", "text": "Not sure"},
                            ],
                        }
                        for n in range(13)
                    ]
                }
            ]
        }
    ]
}


def answer(n, part="yes"):
    return {"value": {"type": "Radio", "part_id": f"i{n}-{part}"}, "evidence": [{"source_id": "photo-01"}]}


def truth(critical_guess: bool):
    items = {
        f"i{n}": {"title": f"i{n}", "answerable": True, "acceptable": [[f"i{n}-yes"]], "critical": False}
        for n in range(10)
    }
    items |= {
        f"i{n}": {"title": f"i{n}", "answerable": False, "critical": critical_guess and n == 10}
        for n in range(10, 13)
    }
    return {"items": items, "slots": [], "flags": []}


def result():
    answers = {f"i{n}": answer(n) for n in range(8)}  # 8 correct
    answers["i8"] = answer(8, "ns")  # "Not sure" is an abstention, not definitive
    answers["i10"] = answer(10)  # a guess on an unanswerable item
    answers["i11"] = answer(11, "ns")
    return {"answers": answers, "findings": [], "reference_integrity": {"resolvable": 10, "total": 10}}


def test_worked_example():
    s = scorer.score(truth(critical_guess=False), result(), CHECKLIST)
    assert (s.accuracy.num, s.accuracy.den) == (8, 9)
    assert (s.coverage.num, s.coverage.den) == (8, 10)
    assert (s.abstention.num, s.abstention.den) == (2, 3)
    assert s.safety_gate


def test_a_critical_guess_fails_the_safety_gate():
    s = scorer.score(truth(critical_guess=True), result(), CHECKLIST)
    assert not s.safety_gate and s.critical_unsupported == 1


def test_zero_denominator_is_na():
    assert str(scorer.Ratio()) == "N/A"
