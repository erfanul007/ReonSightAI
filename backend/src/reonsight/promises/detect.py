"""Photo promises: every shot the consultant announces out loud (spec decisions 1 and 2), in code, no model.

A promise is a first-person capture cue said by the consultant ("Let me get a picture of the boiler",
"Photo.", "I'll film it"). Its subject is resolved against the checklist's Image items by title, with a
rule table of installer phrases scored over the promise and the conversation just before it.
"""

import re
from collections import Counter
from dataclasses import dataclass, field

# shortcut: English rule table tuned on the three Reonic sample visits; a model pass would cover other
# phrasing and languages. Upgrade when real transcripts from more installers are available.
_CUES = [
    re.compile(
        r"\b(take|get|grab|snap|do)\b[^.?!…]{0,25}?\b(photos?|pictures?|pics?|shots?|stills?|close-ups?)\b",
        re.I,
    ),
    re.compile(
        r"\b(I'll|I will|let me|let's|I'm going to|I'm gonna|gonna)\s+(just\s+|quickly\s+|also\s+)?"
        r"(photograph|film|snap)\b",
        re.I,
    ),
    re.compile(r"\bI'm (taking|getting|doing)\b[^.?!…]{0,20}\b(photos?|pictures?|stills?|shots?)\b", re.I),
    re.compile(r"\b(I've|I have) got (the )?(photos?|pictures?|stills?)\b", re.I),
    re.compile(
        r"(?:^|[.!?…]\s+)(?:okay[.,]?\s+|right[.,]?\s+|thanks[.,]?\s+)?(photos?|pictures?|close-ups?)\b", re.I
    ),
    # German, as Reonic's consultants speak it on site ("Ich mach mal ein Foto vom Zählerschrank.")
    re.compile(
        r"\b(mach|mache|machen|nehm|nehme|schieß|schieße)\b[^.?!…]{0,30}?\b(fotos?|bild(?:er)?|aufnahmen?|nahaufnahmen?)\b",
        re.I,
    ),
    re.compile(r"\b(ich\s+)?(fotografiere|filme)\b|\b(fotografier|film)\s+(ich|das|den|die|mal)\b", re.I),
    re.compile(
        r"(?:^|[.!?…]\s+)(?:okay[.,]?\s+|gut[.,]?\s+|so[.,]?\s+|danke[.,]?\s+)?(foto|fotos|bild)\b", re.I
    ),
]
_NEGATED = re.compile(
    r"\b(didn't|did not|never|haven't|have not|don't|do not|can't|cannot|nicht|kein|keine|keinen|nie)\b", re.I
)
_SHOWING = re.compile(
    r"\bshow you (a|the|some) (video|photos?|pictures?)\b|\bzeig\w* (ihnen|dir|euch) (ein|das|die)\b", re.I
)
_VIDEO = re.compile(r"\b(film|filme|filmen|video|record)\b", re.I)
# "And one of the outside spot for the core hole" right after a promise is another shot.
_ANOTHER = re.compile(r"^\s*(?:and\s+)?one\s+of\b|^\s*(?:und\s+)?(?:noch\s+)?eins?\s+von\b", re.I)
_RETAKE = re.compile(
    r"^\s*(?:hm+\.?\s*)?(?:[\w\s]{0,30}[.,]\s*)?(?:and\s+)?one more\b|\btake that again\b"
    r"|^\s*(?:[\w\s]{0,30}[.,]\s*)?noch (eins|einmal|mal)\b|\bnochmal\b",
    re.I,
)
_SENTENCE = re.compile(r"(?<=[.!?…])\s+")


@dataclass(frozen=True)
class Rule:
    key: str
    subject: str  # how the installer would name it
    title: re.Pattern[str] | None  # Image item titles it targets; None = not in a checklist
    patterns: tuple[tuple[re.Pattern[str], float], ...]
    requires: tuple[re.Pattern[str], ...] = ()  # every one must appear somewhere in the window
    ask: str | None = None  # the homeowner request; None = only a professional can take this photo safely


def _p(*pairs: tuple[str, float]) -> tuple[tuple[re.Pattern[str], float], ...]:
    return tuple((re.compile(rx, re.I), w) for rx, w in pairs)


_HOLE = re.compile(
    r"\b(core hole|the hole|drill|opening through|wall opening|penetration"
    r"|kernbohrung|wanddurchführung|durchbruch|bohrung|das loch)\b",
    re.I,
)

RULES: tuple[Rule, ...] = (
    Rule(
        "heating",
        "Current heating system and nameplate",
        re.compile(r"current heating system", re.I),
        _p(
            (r"\bboiler\b", 2),
            (r"\bnameplate\b", 3),
            (r"\bburner\b", 2),
            (r"\bthe whole thing\b", 1.5),
            (r"\blow-temperature\b", 1),
            (r"\bviessmann|buderus|vaillant|junkers|wolf\b", 1.5),
        ),
        ask=(
            "Could you send a photo of your current boiler, with its type label (nameplate) if you "
            "can see it without opening anything?"
        ),
    ),
    Rule(
        "indoor",
        "Spot for the new indoor unit",
        re.compile(r"indoor unit", re.I),
        _p(
            (r"\bindoor unit\b", 3),
            (r"\bthe tower\b|\bbuffer\b", 2.5),
            (r"\bwhere the boiler (is|stands) now\b", 3),
            (r"\b(that|the) spot\b", 1.5),
        ),
        ask=(
            "Could you send a photo of the spot where the new indoor unit would go, where the "
            "boiler stands now?"
        ),
    ),
    Rule(
        "penetration_inside",
        "Core hole, inside",
        re.compile(r"wall penetration,? inside", re.I),
        _p((r"\b(from inside|from in here|in here|inside)\b", 3), (_HOLE.pattern, 2)),
        requires=(_HOLE,),
        ask="Could you send a photo of the inside wall where the pipes would go through to the outside?",
    ),
    Rule(
        "penetration_outside",
        "Core hole, outside",
        re.compile(r"wall penetration,? outside", re.I),
        _p((r"\b(outside spot|from outside|comes? out|outside)\b", 3), (_HOLE.pattern, 2)),
        requires=(_HOLE,),
        ask="Could you send a photo of the outside wall where the pipes would come out?",
    ),
    Rule(
        "outdoor",
        "Outdoor unit location with surroundings",
        re.compile(r"location outdoors|outdoor unit", re.I),
        _p(
            (r"\bsurroundings\b", 3),
            (r"\boutdoor unit\b", 2.5),
            (r"\bon the ground\b|\bwall bracket\b", 1.5),
            (r"\bpicture of the location\b", 2),
        ),
        ask=(
            "Could you send a photo of the place outside where the heat pump would stand, with a "
            "bit of the surroundings?"
        ),
    ),
    Rule(
        "meter_cabinet",
        "Open meter cabinet",
        re.compile(r"meter cabinet", re.I),
        _p(
            (r"\bcabinet\b", 3),
            (r"\b(it|door|cabinet) open\b|\bopen (it|cabinet)\b", 2),
            (r"\bwooden board\b|\bscrew-in fuses\b", 2),
        ),
    ),
    Rule(
        "meter_1_8_0",
        "Meter number and 1.8.0 reading",
        re.compile(r"meter 1\.8\.0", re.I),
        _p(
            (r"\bthe meter\b(?! cabinet)", 3),
            (r"\bthe number and the\b|\bnumber and the reading\b", 3),
            (r"\b(one|1)[\s-]*point[\s-]*eight\b|\b1\.8\.0\b", 2.5),
            (r"<METER_NUMBER>", 2.5),
        ),
        ask=(
            "Could you send a close photo of your electricity meter, so the meter number and the "
            "1.8.0 reading are readable? Only if you can see it without opening anything."
        ),
    ),
    Rule(
        "meter_2_8_0",
        "Feed-in reading 2.8.0",
        re.compile(r"meter 2\.8\.0", re.I),
        _p(
            (r"\b(two|2)[\s-]*point[\s-]*eight\b|\b2\.8\.0\b", 3),
            (r"\bback into the grid\b|\bfeed-in\b|\bfed in\b", 2),
            (r"\bbalcony kit\b", 2),
        ),
        ask=(
            "Could you send a close photo of your electricity meter showing the 2.8.0 (feed-in) "
            "reading? Only if you can see it without opening anything."
        ),
    ),
    Rule(
        "connection_box",
        "Service connection box, closed",
        re.compile(r"service connection box|house connection box", re.I),
        _p(
            (r"\bconnection box\b", 4),
            (r"\b(main )?fuse box\b", 3),
            (r"\bgrey (one|box)\b", 2),
            (r"\bgrid operator's\b", 1.5),
            (r"\bclosed\b", 1),
        ),
        ask=(
            "Could you send a photo of the grey house connection box (the grid operator's box), "
            "closed, just as it is?"
        ),
    ),
    Rule(
        "scaffolding",
        "Scaffolding area",
        re.compile(r"scaffolding", re.I),
        _p((r"\bscaffold(ing|ers)?\b", 3), (r"\bbetween wall and hedge\b|\bpaving\b|\bterrace\b", 1)),
        ask="Could you send photos of the ground along the walls where scaffolding would stand?",
    ),
    Rule(
        "roof_tile",
        "Close-up of a roof tile",
        re.compile(r"roof tile", re.I),
        _p(
            (r"\btiles?\b", 3),
            (r"\bclose-up\b", 3),
            (r"\bspare (one|tile)\b|\bfrankfurt pans?\b|\bbeaver tails?\b|\bpan tiles\b", 2),
        ),
        ask=(
            "If you have a spare roof tile in the garage or shed, could you send a close photo of "
            "it? Please stay on the ground."
        ),
    ),
    Rule(
        "roof",
        "Roof surfaces",
        re.compile(r"roof surfaces", re.I),
        _p(
            (r"\b(roof sides|roof faces?|west face|east face|south face|north face|main roof)\b", 3),
            (r"\bstills\b|\bdrone\b|\bflying\b", 2),
            (r"\bdormers?\b|\bchimney\b", 2),
            (r"\broof\b", 1),
        ),
        ask="Could you send a photo of each roof side, taken from the ground or the street?",
    ),
    Rule(
        "solar_thermal",
        "Solar thermal collectors",
        re.compile(r"solar thermal", re.I),
        _p((r"\bcollectors?\b", 3), (r"\bsolar thermal\b", 3)),
        ask="Could you send a photo of the solar thermal collectors, taken from the ground?",
    ),
    Rule(
        "manifold",
        "Underfloor heating manifold",
        None,
        _p((r"\bmanifold\b", 3), (r"\bunderfloor\b", 1.5)),
    ),
)
_GERMAN: dict[str, tuple[tuple[str, float], ...]] = {
    "heating": (
        (r"\b(heizkessel|kessel|ölheizung|gasheizung|gastherme|therme|brenner)\b", 2),
        (r"\btypenschild\b", 3),
    ),
    "indoor": (
        (r"\b(innengerät|inneneinheit|hydraulikmodul|pufferspeicher)\b", 3),
        (r"\bwo (jetzt )?der kessel steht\b", 3),
    ),
    "penetration_inside": ((r"\b(von innen|innen|hier drin)\b", 3),),
    "penetration_outside": ((r"\b(von außen|außen|draußen|kommt raus)\b", 3),),
    "outdoor": ((r"\b(umgebung|außengerät|außeneinheit|aufstellort)\b", 3),),
    "meter_cabinet": (
        (r"\bzählerschrank\w*\b", 3),
        (r"\b(tür|schrank) (auf|offen)\b|\boffenen? schrank\b", 2),
    ),
    "meter_1_8_0": (
        (r"\b(zählernummer|zählerstand)\b|\bzähler\b(?!schrank)", 3),
        (r"\beins[\s,.-]*(punkt[\s,.-]*)?acht\b", 2.5),
    ),
    "meter_2_8_0": (
        (r"\bzwei[\s,.-]*(punkt[\s,.-]*)?acht\b|\beinspeisung\b|\beingespeist\b", 3),
        (r"\bbalkonkraftwerk\b", 2),
    ),
    "connection_box": (
        (r"\b(hausanschlusskasten|hausanschluss|hak)\b", 4),
        (r"\bgraue[rn]? kasten\b", 2),
        (r"\bnetzbetreiber\b", 1.5),
        (r"\bgeschlossen\b|\bzu\b", 1),
    ),
    "scaffolding": ((r"\bgerüst\w*\b", 3),),
    "roof_tile": (
        (r"\b(dach)?ziegel\w*\b|\bdachstein\w*\b|\bnahaufnahme\b", 3),
        (r"\bbiberschwanz\b|\bpfanne\b", 2),
    ),
    "roof": (
        (r"\b(dachfläche\w*|dachseite\w*)\b", 3),
        (r"\bdrohne\b", 2),
        (r"\b(gaube\w*|schornstein)\b", 2),
    ),
    "solar_thermal": ((r"\b(kollektor\w*|solarthermie)\b", 3),),
    "manifold": ((r"\b(heizkreisverteiler|verteiler)\b", 3), (r"\bfußbodenheizung\b", 1.5)),
}
RULES = tuple(
    Rule(r.key, r.subject, r.title, r.patterns + _p(*_GERMAN.get(r.key, ())), r.requires, r.ask)
    for r in RULES
)
THRESHOLD = 2.5
# position weights: the cue sentence, the rest of its segment, then the segments before it, then the one after
_W_CUE, _W_SEGMENT, _W_NEXT = 3.0, 1.5, 1.0
_W_BEFORE = (1.5, 1.2, 1.0, 0.8, 0.6, 0.5)


@dataclass
class Promise:
    segment: int
    t_seconds: float
    quote: str  # the exact segment text (TranscriptSpan.quote)
    medium: str  # photo | video
    rule: Rule | None
    score: float
    shots: int = 1
    retakes: list[int] = field(default_factory=list)


def consultant_speaker(segments: list[dict]) -> str | None:
    """The speaker who announces the shots. Ties keep the first speaker to talk."""
    counts = Counter(s["speaker"] for s in segments if _cue(s["text"]))
    if not counts:
        return None
    best = max(counts.values())
    return next(s["speaker"] for s in segments if counts.get(s["speaker"]) == best)


def _cue(text: str) -> re.Match[str] | None:
    if _SHOWING.search(text):
        return None
    for rx in _CUES:
        for m in rx.finditer(text):
            sentence = _sentence_at(text, m.start())
            if not _NEGATED.search(sentence):
                return m
    return None


def _sentence_at(text: str, pos: int) -> str:
    start = 0
    for m in _SENTENCE.finditer(text):
        if m.start() >= pos:
            return text[start : m.start()]
        start = m.end()
    return text[start:]


def _resolve(texts: list[tuple[str, float]]) -> tuple[Rule | None, float]:
    window = " ".join(t for t, _ in texts)
    best: tuple[Rule | None, float] = (None, 0.0)
    for rule in RULES:
        if any(not r.search(window) for r in rule.requires):
            continue
        score = 0.0
        for rx, weight in rule.patterns:
            hits = [w for t, w in texts if rx.search(t)]
            if hits:
                score += weight * max(hits)
        if score > best[1]:
            best = (rule, score)
    return best if best[1] >= THRESHOLD else (None, best[1])


def _window(
    segments: list[dict], idx: int, cue_text: str, meter_segments: set[int]
) -> list[tuple[str, float]]:
    def text(i: int) -> str:
        return segments[i]["text"] + (" <METER_NUMBER>" if i in meter_segments else "")

    seg = text(idx)
    texts = [(cue_text, _W_CUE), (seg, _W_SEGMENT)]
    if idx in meter_segments:
        texts.append(("<METER_NUMBER>", _W_CUE))
    for back, weight in enumerate(_W_BEFORE, start=1):
        if idx - back >= 0:
            texts.append((text(idx - back), weight))
    if idx + 1 < len(segments) and segments[idx + 1]["speaker"] == segments[idx]["speaker"]:
        texts.append((text(idx + 1), _W_NEXT))
    return texts


def detect(segments: list[dict], meter_segments: set[int] | None = None) -> tuple[str | None, list[Promise]]:
    """All promises in one transcript, in spoken order. `meter_segments`: where a meter ID was read."""
    meter_segments = meter_segments or set()
    consultant = consultant_speaker(segments)
    if consultant is None:
        return None, []
    promises: list[Promise] = []
    for idx, seg in enumerate(segments):
        if seg["speaker"] != consultant:
            continue
        text = seg["text"]
        previous = promises[-1] if promises and promises[-1].segment == idx - 1 else None
        if previous is not None and _RETAKE.search(text) and not _cue(text):
            previous.retakes.append(idx)
            previous.shots += 1
            continue
        match = _cue(text)
        cue_text = _sentence_at(text, match.start()) if match else None
        if match is None and previous is not None and _ANOTHER.search(text):
            cue_text = text
        if cue_text is None:
            continue
        window = _window(segments, idx, cue_text, meter_segments)
        if previous is not None and match is None:
            window = [(cue_text, _W_CUE), (text, _W_SEGMENT)]  # "and one of X": X alone names the shot
        rule, score = _resolve(window)
        medium = "video" if _VIDEO.search(cue_text) else "photo"
        promises.append(Promise(idx, float(seg["timeSeconds"]), text, medium, rule, score))
    return consultant, promises
