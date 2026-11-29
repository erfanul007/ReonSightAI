"""Promise ledger: meter numbers and register readings said aloud, parsed in code (spec decision 6)."""

import json
from pathlib import Path

import pytest

from reonsight.promises.readings import extract, largest_number, meter_numbers, parse_number_words

pytestmark = pytest.mark.unit

ROOT = Path(__file__).resolve().parents[3]


def visit(name: str) -> list[dict]:
    return json.loads((ROOT / f"evaluation/fixtures/{name}/inputs/transcript.json").read_text())["segments"]


@pytest.mark.parametrize(
    ("words", "value"),
    [
        ("sixty-one thousand eight hundred seventy-four", 61874),
        ("thirty-seven thousand nine hundred six", 37906),
        ("one hundred twelve", 112),
        ("forty-eight thousand two hundred thirteen", 48213),
        ("twenty-seven hundred", 2700),
    ],
)
def test_number_words(words, value):
    assert parse_number_words(words.split()) == value


def test_largest_number_ignores_other_words():
    assert largest_number("there. One hundred twelve kilowatt hours.") == 112
    assert largest_number("No numbers here.") is None


@pytest.mark.parametrize(
    ("text", "ids"),
    [
        ("Main meter... one E S Y, one one six one, eight four two, nine zero seven.", ["1ESY1161842907"]),
        (
            "And your mother's. One E B Z, zero one zero four, four seven two, three one eight. Photo.",
            ["1EBZ0104472318"],
        ),
        (
            "The meter number is one, I, T, R, zero zero five seven, two one four eight, six nine.",
            ["1ITR0057214869"],
        ),
        ("One E M H, zero zero one five, eight eight two three zero six.", ["1EMH0015882306"]),
        ("One, two, three, I am counting.", []),
        ("Is it an A B C type?", []),
    ],
)
def test_meter_numbers(text, ids):
    assert meter_numbers(text) == ids


def kv(name):
    return [(r.kind, r.value, r.meter, r.segment) for r in extract(visit(name), "Speaker 1")]


def test_v1_readings():
    assert kv("V1") == [
        ("meter_number", "1ESY1161204937", None, 151),
        ("register_1_8_0", "37906", "1ESY1161204937", 153),
        ("meter_number", "1EMH0015882306", None, 155),
    ]


def test_v2_readings_two_meters_and_feed_in():
    assert kv("V2") == [
        ("meter_number", "1ESY1161842907", None, 118),
        ("register_1_8_0", "61874", "1ESY1161842907", 120),
        ("meter_number", "1EBZ0104472318", None, 121),
        ("register_2_8_0", "112", None, 124),  # "Does yours show a 2.8.0?" two segments before
    ]


def test_v3_reading_in_the_same_sentence():
    assert kv("V3") == [
        ("meter_number", "1ITR0057214869", None, 126),
        ("register_1_8_0", "48213", "1ITR0057214869", 126),
    ]


def test_annual_consumption_is_not_a_register_reading():
    segments = [
        {"timeSeconds": 1.0, "speaker": "A", "text": "Forty-six thousand kilowatt hours last year."},
        {"timeSeconds": 2.0, "speaker": "A", "text": "No two point eight point zero, nothing fed in yet."},
    ]
    assert extract(segments, "A") == []
