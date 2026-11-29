"""Promise ledger in German, as Reonic's consultants speak on site (spec 2026-11-29-promise-ledger)."""

import pytest

from reonsight.promises import detect, readings

pytestmark = pytest.mark.unit

C, H = "Sprecher 1", "Sprecher 2"
VISIT = [
    (C, "So, das ist der alte Kessel. Ich mach mal ein Foto vom Typenschild."),  # 0 heating
    (H, "Der ist von 1997."),
    (
        C,
        "Das Innengerät würde hier hinkommen, wo jetzt der Kessel steht. Davon mache ich ein Bild.",
    ),  # 2 indoor
    (C, "Die Kernbohrung käme hier oben hin. Ich fotografiere das von innen."),  # 3 inside
    (H, "Und wo ist der Zählerschrank?"),
    (C, "Ich mach den Schrank auf und mache ein Foto vom offenen Zählerschrank."),  # 5 cabinet
    (C, "Zählernummer eins E S Y, eins eins sechs eins, acht vier zwei, neun null sieben."),
    (C, "Eins Punkt acht Punkt null: einundsechzigtausend achthundertvierundsiebzig. Foto."),  # 7 meter 1.8.0
    (C, "Noch eins von der Seite."),  # retake of 7
    (C, "Der graue Kasten unten ist der Hausanschlusskasten? Den fotografier ich geschlossen."),  # 9 box
    (H, "Ich habe damals keine Fotos gemacht."),  # homeowner, negated
    (C, "Draußen käme das Außengerät hin. Ich mache ein Foto mit etwas Umgebung."),  # 11 outdoor
    (C, "Und eins von der Stelle, wo die Kernbohrung außen rauskommt."),  # 12 outside
    (C, "Ich zeige Ihnen ein Video von einem Kunden."),  # not a promise
]
SEGMENTS = [{"timeSeconds": float(i * 10), "speaker": s, "text": t} for i, (s, t) in enumerate(VISIT)]


def test_german_promises_are_found_and_resolved():
    said = readings.extract(SEGMENTS, None)
    speaker, found = detect.detect(SEGMENTS, {r.segment for r in said if r.kind == "meter_number"})
    assert speaker == C
    assert {p.segment: p.rule.key for p in found} == {
        0: "heating",
        2: "indoor",
        3: "penetration_inside",
        5: "meter_cabinet",
        7: "meter_1_8_0",
        9: "connection_box",
        11: "outdoor",
        12: "penetration_outside",
    }
    assert next(p for p in found if p.segment == 7).shots == 2


def test_german_meter_number_and_reading():
    said = [(r.kind, r.value, r.meter) for r in readings.extract(SEGMENTS, C)]
    assert said == [
        ("meter_number", "1ESY1161842907", None),
        ("register_1_8_0", "61874", "1ESY1161842907"),
    ]


@pytest.mark.parametrize(
    ("word", "value"),
    [
        ("einundsechzigtausendachthundertvierundsiebzig", 61874),
        ("achtundvierzigtausendzweihundertdreizehn", 48213),
        ("hundertzwölf", 112),
        ("dreitausendfünfhundert", 3500),
        ("Kessel", None),
    ],
)
def test_german_number_words(word, value):
    assert readings.parse_german_number(word) == value
