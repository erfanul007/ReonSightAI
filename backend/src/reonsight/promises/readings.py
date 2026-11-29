"""Spoken readings: meter numbers spelled aloud and OBIS register readings (spec decision 6), in code.

"one E S Y, one one six one, eight four two, nine zero seven" → 1ESY1161842907
"One-point-eight-point-zero... sixty-one thousand eight hundred seventy-four" → 1.8.0 = 61874 kWh
"""

import re
from dataclasses import dataclass

DIGITS = {
    "zero": 0,
    "oh": 0,
    "one": 1,
    "two": 2,
    "three": 3,
    "four": 4,
    "five": 5,
    "six": 6,
    "seven": 7,
    "eight": 8,
    "nine": 9,
}
TEENS = {
    "ten": 10,
    "eleven": 11,
    "twelve": 12,
    "thirteen": 13,
    "fourteen": 14,
    "fifteen": 15,
    "sixteen": 16,
    "seventeen": 17,
    "eighteen": 18,
    "nineteen": 19,
}
TENS = {
    "twenty": 20,
    "thirty": 30,
    "forty": 40,
    "fifty": 50,
    "sixty": 60,
    "seventy": 70,
    "eighty": 80,
    "ninety": 90,
}
SCALES = {"hundred": 100, "thousand": 1000}

# German meter IDs (DIN 43863-5): one digit, a 3-letter manufacturer code, 8 to 10 digits.
METER_ID = re.compile(r"^\d[A-Z]{3}\d{8,10}$")
_REGISTER = re.compile(
    r"\b(?P<a>one|two|1|2)[\s-]*point[\s-]*eight(?:[\s-]*point[\s-]*(?:zero|oh))?\b|\b(?P<b>[12])\.8\.0\b"
    r"|\b(?P<c>eins|zwei)[\s,.-]*(?:punkt[\s,.-]*)?acht(?:[\s,.-]*(?:punkt[\s,.-]*)?null)?\b",
    re.I,
)
_TOKEN = re.compile(r"[^\W\d_]+|\d+")

# German, as read aloud at a German meter ("eins E S Y, eins eins sechs eins …", "einundsechzigtausend …")
DE_DIGITS = {
    "null": 0,
    "eins": 1,
    "zwei": 2,
    "zwo": 2,
    "drei": 3,
    "vier": 4,
    "fünf": 5,
    "sechs": 6,
    "sieben": 7,
    "acht": 8,
    "neun": 9,
}
_DE_UNITS = {**DE_DIGITS, "ein": 1, "eine": 1}
_DE_TEENS = {
    "zehn": 10,
    "elf": 11,
    "zwölf": 12,
    "dreizehn": 13,
    "vierzehn": 14,
    "fünfzehn": 15,
    "sechzehn": 16,
    "siebzehn": 17,
    "achtzehn": 18,
    "neunzehn": 19,
}
_DE_TENS = {
    "zwanzig": 20,
    "dreißig": 30,
    "vierzig": 40,
    "fünfzig": 50,
    "sechzig": 60,
    "siebzig": 70,
    "achtzig": 80,
    "neunzig": 90,
}


def _de_below_100(w: str) -> int | None:
    if w == "":
        return 0
    for table in (_DE_UNITS, _DE_TEENS, _DE_TENS):
        if w in table:
            return table[w]
    if "und" in w:
        unit, _, tens = w.partition("und")
        if unit in _DE_UNITS and tens in _DE_TENS:
            return _DE_UNITS[unit] + _DE_TENS[tens]
    return None


def _de_below_1000(w: str) -> int | None:
    if "hundert" not in w:
        return _de_below_100(w)
    left, _, right = w.partition("hundert")
    hundreds, rest = (_de_below_100(left) or 1) if left else 1, _de_below_100(right)
    return None if rest is None else hundreds * 100 + rest


def parse_german_number(word: str) -> int | None:
    """German cardinal, written as one word ("einundsechzigtausendachthundertvierundsiebzig" → 61874)."""
    w = word.lower()
    if "tausend" in w:
        left, _, right = w.partition("tausend")
        thousands = _de_below_1000(left) if left else 1
        rest = _de_below_1000(right)
        return None if thousands is None or rest is None else thousands * 1000 + rest
    value = _de_below_1000(w)
    return value if value is not None and w not in ("ein", "eine") else None


@dataclass(frozen=True)
class SpokenReading:
    kind: str  # meter_number | register_1_8_0 | register_2_8_0
    value: str  # "1ESY1161842907" or "61874"
    segment: int
    t_seconds: float
    quote: str  # the exact segment text
    meter: str | None = None  # the meter a register reading belongs to, when one was just read
    unit: str | None = None  # kWh for registers


def _digit(tok: str) -> str | None:
    if tok.isdigit() and len(tok) <= 4:
        return tok
    d = DIGITS.get(tok.lower(), DE_DIGITS.get(tok.lower()))
    return str(d) if d is not None else None


def meter_spans(text: str) -> list[tuple[str, int, int]]:
    """Meter IDs spelled out digit by digit with a 3-letter code: (id, start, end) character spans."""
    toks = list(_TOKEN.finditer(text))
    found: list[tuple[str, int, int]] = []
    i = 0
    while i < len(toks):
        first = _digit(toks[i].group())
        if first is None or len(first) != 1:
            i += 1
            continue
        j, letters = i + 1, ""
        while j < len(toks) and len(letters) < 3:
            tok = toks[j].group()
            if tok.isalpha() and tok.isupper() and len(tok) in (1, 3) and len(letters) + len(tok) <= 3:
                letters += tok
                j += 1
            else:
                break
        rest = ""
        while len(letters) == 3 and j < len(toks) and (d := _digit(toks[j].group())) is not None:
            rest += d
            j += 1
        candidate = first + letters + rest
        if METER_ID.match(candidate):
            found.append((candidate, toks[i].start(), toks[j - 1].end()))
            i = j
        else:
            i += 1
    return found


def meter_numbers(text: str) -> list[str]:
    return [m for m, _, _ in meter_spans(text)]


def parse_number_words(words: list[str]) -> int | None:
    """English cardinal words → int ("sixty-one thousand eight hundred seventy-four" → 61874)."""
    total, current, seen = 0, 0, False
    for raw in words:
        for w in raw.lower().split("-"):
            if w in ("and", ""):
                continue
            if w in DIGITS and w != "oh":
                current += DIGITS[w]
            elif w in TEENS:
                current += TEENS[w]
            elif w in TENS:
                current += TENS[w]
            elif w == "hundred":
                current = (current or 1) * 100
            elif w == "thousand":
                total += (current or 1) * 1000
                current = 0
            else:
                return None
            seen = True
    return total + current if seen else None


_NUMBER_WORDS = set(DIGITS) | set(TEENS) | set(TENS) | set(SCALES) | {"and"}


def largest_number(text: str) -> int | None:
    """The largest run of number words (or digits) in the text."""
    best: int | None = None
    run: list[str] = []
    de_run: list[str] = []  # "einundsechzigtausend achthundertvierundsiebzig" is one number in two words
    for tok in [*re.findall(r"[^\W\d_]+", text.lower()), "."]:
        if tok not in _NUMBER_WORDS and parse_german_number(tok) is not None:
            de_run.append(tok)
            continue
        if de_run:
            value = parse_german_number("".join(de_run))
            if value is not None and (best is None or value > best):
                best = value
        de_run = []
    for tok in [*re.findall(r"[A-Za-z]+(?:-[A-Za-z]+)*|\d[\d.,]*", text), "."]:
        parts = tok.lower().split("-")
        if all(p in _NUMBER_WORDS for p in parts):
            run.append(tok)
            continue
        if tok[0].isdigit():
            value = int(re.sub(r"[.,]", "", tok)) if re.fullmatch(r"\d{1,3}([.,]\d{3})*|\d+", tok) else None
            if value is not None and (best is None or value > best):
                best = value
        if run and run != ["and"]:
            value = parse_number_words([w for w in run if w.lower() != "and"] or run)
            if value is not None and (best is None or value > best):
                best = value
        run = []
    return best


def _blank(text: str, spans: list[tuple[int, int]]) -> str:
    for a, b in sorted(spans, reverse=True):
        text = text[:a] + " , " + text[b:]
    return text


def extract(segments: list[dict], consultant: str | None) -> list[SpokenReading]:
    """Readings said by the consultant. A register mention arms the next number said within 2 segments."""
    out: list[SpokenReading] = []
    last_meter: tuple[str, int] | None = None
    armed: tuple[str, int] | None = None  # (register kind, segment it was said in)
    for idx, seg in enumerate(segments):
        if consultant is not None and seg["speaker"] != consultant:
            continue
        text, t = seg["text"], float(seg["timeSeconds"])
        spans = meter_spans(text)
        for mid, _, _ in spans:
            out.append(SpokenReading("meter_number", mid, idx, t, text))
            last_meter = (mid, idx)
        rest = _blank(text, [(a, b) for _, a, b in spans])
        registers = list(_REGISTER.finditer(rest))
        if registers:
            last = registers[-1]
            a = (last.group("a") or last.group("b") or last.group("c") or "").lower()
            armed = ("register_2_8_0" if a in ("two", "2", "zwei") else "register_1_8_0", idx)
        elif (
            re.search(r"\bthe reading is\b|\bzählerstand\b|\bder stand\b", rest, re.I)
            and last_meter
            and idx - last_meter[1] <= 1
        ):
            armed = ("register_1_8_0", idx)
        if armed is None:
            continue
        if idx - armed[1] > 2:
            armed = None
            continue
        value = largest_number(_blank(rest, [m.span() for m in registers]))
        if value is not None and value >= 10:
            meter = last_meter[0] if last_meter and idx - last_meter[1] <= 2 else None
            out.append(SpokenReading(armed[0], str(value), idx, t, text, meter=meter, unit="kWh"))
            armed = None
    return out
