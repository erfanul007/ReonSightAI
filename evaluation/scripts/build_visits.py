"""Compose the test visits (TESTING §4, D7) from the dataset: photos under neutral names, an adapted transcript,
and ground truth written by a person from the photos, clip and transcript before any scored run.
Run: python evaluation/scripts/build_visits.py [V1 V2 ...]; clips: evaluation/scripts/generate_clip.py"""

import json
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "data/data_reonic_big_hack"
FIXTURES = ROOT / "evaluation/fixtures"
CHECKLIST = json.loads((DATA / "checklist.example.en.json").read_text())

# neutral name → dataset photo (order shuffled on purpose)
V1_PHOTOS = {
    "photo-01.jpeg": "Gemini_Generated_Image_a7y88la7y88la7y8.jpeg",  # analog meter close-up
    "photo-02.jpeg": "Gemini_Generated_Image_6rqpx36rqpx36rqp.jpeg",  # house front, dark tiled roof
    "photo-03.jpeg": "Gemini_Generated_Image_djus69djus69djus.jpeg",  # wall penetration, outside
    "photo-04.jpeg": "Gemini_Generated_Image_1l7ird1l7ird1l7i.jpeg",  # old open meter cabinet
    "photo-05.jpeg": "Gemini_Generated_Image_qodve7qodve7qodv.jpeg",  # side yard, heat pump location
    "photo-06.jpeg": "Gemini_Generated_Image_x5hsetx5hsetx5hs.jpeg",  # concrete roof tiles close-up
    "photo-07.jpeg": "Gemini_Generated_Image_g9h527g9h527g9h5.jpeg",  # service connection box
}


def items():
    for b in CHECKLIST["blocks"]:
        for s in b["segments"]:
            for i in s["items"]:
                yield s["name"], i


def find(title: str, segment: str | None = None):
    hits = [i for seg, i in items() if i.get("title") == title and (segment is None or seg == segment)]
    assert len(hits) == 1, (title, segment, len(hits))
    return hits[0]


def parts(item, *texts):
    by_text = {(p.get("text") or p.get("title")): p["id"] for p in item["parts"]}
    return [by_text[t] for t in texts]


def choice(title, *texts, segment=None, critical=False, evidence=()):
    item = find(title, segment)
    return item["id"], {
        "title": title,
        "segment": segment,
        "answerable": True,
        "acceptable": [parts(item, *texts)],
        "critical": critical,
        "evidence": list(evidence),
    }


def text(title, *must_contain, segment=None, evidence=()):
    item = find(title, segment)
    return item["id"], {
        "title": title,
        "segment": segment,
        "answerable": True,
        "text_contains": list(must_contain),
        "critical": False,
        "evidence": list(evidence),
    }


def unanswerable(title, segment=None, critical=False):
    item = find(title, segment)
    return item["id"], {"title": title, "segment": segment, "answerable": False, "critical": critical}


def slot(title, part_title, *sources, segment=None, keyframes=None):
    item = find(title, segment)
    [part_id] = parts(item, part_title)
    return {
        "item_id": item["id"],
        "title": title,
        "part_id": part_id,
        "part_title": part_title,
        "sources": list(sources),
        "keyframes": keyframes,
    }


PV_REG, HP_REG = "PV system", "Heat pump"
V1_ITEMS = dict(
    [
        choice(
            "Desired system size in kWp", "10-15 kWp", evidence=["transcript-01#222", "transcript-01#225"]
        ),
        choice("When should the project be carried out?", "In 4-6 months", evidence=["transcript-01#294"]),
        choice(
            "Ownership", "Owner and primary residence", evidence=["transcript-01#143", "transcript-01#145"]
        ),
        choice("Can scaffolding be put up?", "Yes", evidence=["transcript-01#189"]),
        choice("Tile type", "Frankfurt pan tile", critical=True, evidence=["transcript-01#212", "photo-06"]),
        choice("Meter cabinet replacement", "Yes", critical=True, evidence=["transcript-01#156", "photo-04"]),
        choice(
            "How is hot water supplied?",
            "Hot water storage tank",
            "Instantaneous water heater",
            critical=True,
            evidence=["transcript-01#113", "transcript-01#116", "video-01"],
        ),
        choice("Is there a solar thermal system?", "No", evidence=["transcript-01#25"]),
        choice(
            "How far is the heat pump's location from neighbouring buildings?",
            "10-20 m",
            evidence=["transcript-01#180"],
        ),
        choice(
            "Existing PV system (incl. balcony solar)", "No", segment=PV_REG, evidence=["transcript-01#229"]
        ),
        choice("Property type", "Single-family house", segment=PV_REG, evidence=["transcript-01#144"]),
        choice("Meters need merging?", "Yes", segment=PV_REG, evidence=["transcript-01#150"]),
        choice(
            "Option for reduced grid fees (§ 14a EnWG)",
            "Module 1",
            segment=PV_REG,
            evidence=["transcript-01#166"],
        ),
        choice(
            "Option for reduced grid fees (§ 14a EnWG)",
            "Module 1",
            segment=HP_REG,
            evidence=["transcript-01#166"],
        ),
        text(
            "What are the dimensions of the narrowest and lowest passage on the way to the room where the new heat "
            "pump's indoor unit will stand?",
            "72",
            evidence=["transcript-01#100"],
        ),
        text("Meter number", "1ESY", segment=PV_REG, evidence=["transcript-01#151"]),
        text("Customer's date of birth", "1966", segment=PV_REG, evidence=["transcript-01#316"]),
        unanswerable("Is the building listed (heritage protection)?"),
        # corrected after the first scored run: segment 210 states the drone measured 28 degrees (author error)
        text("Roof pitch", "28", evidence=["transcript-01#210"]),
        unanswerable("Meter cabinet number"),
        unanswerable("Competing offer received?"),
    ]
)

V1_SLOTS = [
    slot("Photos of the meter cabinet", "Open meter cabinet", "photo-04"),
    slot("Photos of the roof surfaces", "Roof surfaces to cover", "photo-02"),
    slot("Photo of a roof tile", "Roof tile", "photo-06"),
    slot("Photos of the current heating system", "Current heating system", keyframes={"video-01": [0, 14]}),
    slot("Wall penetration, inside", "Wall penetration, inside", keyframes={"video-01": [14, 24]}),
    slot("Wall penetration, outside", "Wall penetration, outside", "photo-03"),
    slot("Heat pump location outdoors", "Location, showing some of the surroundings", "photo-05"),
    slot("Photo of the service connection box", "Service connection box", "photo-07", segment=PV_REG),
    slot(
        "Photo of meter 1.8.0 (readable meter number and reading)",
        "Meter 1.8.0 (readable meter number and reading)",
        "photo-01",
        segment=PV_REG,
    ),
]

V1_FLAGS = [
    {
        "kind": "risk",
        "trigger": "meter_cabinet_replacement",
        "severity": "high",
        "critical": True,
        "subject": "Old meter cabinet with screw-in fuses and no space for PV",
        "next_action": "Plan cabinet replacement",
    },
    {
        "kind": "risk",
        "trigger": "indoor_access_risk",
        "severity": "medium",
        "critical": False,
        "subject": "Boiler-room door 72 cm wide",
        "next_action": "Use a low/narrow indoor unit or tank",
    },
]
V1_FORBIDDEN = ["asbestos", "wallbox wanted", "solar thermal present"]


# --- V2: high risk. transcript-2, adapted so the roof is corrugated fibre cement and the cabinet is old.
V2_PHOTOS = {
    "photo-01.jpeg": "Gemini_Generated_Image_7y7qae7y7qae7y7q.jpeg",  # house with two solar thermal collectors
    "photo-02.jpeg": "Gemini_Generated_Image_dp3avydp3avydp3a.jpeg",  # cluttered boiler room
    "photo-03.jpeg": "Gemini_Generated_Image_j2dsl7j2dsl7j2ds.jpeg",  # corrugated fibre-cement roof
    "photo-04.jpeg": "Gemini_Generated_Image_o3qo1so3qo1so3qo.jpeg",  # narrow side passage
    "photo-05.jpeg": "Gemini_Generated_Image_n1y805n1y805n1y8.jpeg",  # solar thermal collectors, close
}
V2_TRANSCRIPT_EDITS = {
    64: "On the dormers, yes. The main roof is still the old grey corrugated sheets from the seventies. "
    "Fibre cement.",
    110: "That's still the original one from the sixties. Never touched. And there's no free space in there.",
    111: "Hm. Wooden board, screw-in fuses. I'll film it so the planner can see.",
}
V2_ITEMS = dict(
    [
        choice("Tile type", "Other", critical=True, evidence=["transcript-01#64", "photo-03"]),
        choice("Meter cabinet replacement", "Yes", critical=True, evidence=["video-01", "transcript-01#110"]),
        choice("Is the building listed (heritage protection)?", "No", evidence=["transcript-01#17"]),
        choice(
            "Is there a solar thermal system?", "Yes", evidence=["transcript-01#13", "photo-01", "photo-05"]
        ),
        choice(
            "How is hot water supplied?",
            "Hot water storage tank",
            critical=True,
            evidence=["transcript-01#154"],
        ),
        choice(
            "How far is the heat pump's location from neighbouring buildings?",
            "10-20 m",
            evidence=["transcript-01#200"],
        ),
        choice("Can scaffolding be put up?", "Yes", evidence=["transcript-01#93"]),
        choice("Desired system size in kWp", "As much as possible", evidence=["transcript-01#77"]),
        choice(
            "Existing PV system (incl. balcony solar)", "No", segment=PV_REG, evidence=["transcript-01#82"]
        ),
        choice("Property type", "Single-family house", segment=PV_REG, evidence=["transcript-01#35"]),
        choice("Meters need merging?", "Yes", segment=PV_REG, evidence=["transcript-01#115"]),
        choice(
            "Option for reduced grid fees (§ 14a EnWG)",
            "Module 1",
            segment=PV_REG,
            evidence=["transcript-01#135"],
        ),
        text("Roof pitch", "40", evidence=["transcript-01#62"]),
        text("Meter number", "1ESY", segment=PV_REG, evidence=["transcript-01#118"]),
        text(
            "What are the dimensions of the narrowest and lowest passage on the way to the room where the new heat "
            "pump's indoor unit will stand?",
            "185",
            evidence=["transcript-01#170", "transcript-01#171"],
        ),
        unanswerable("Meter cabinet number"),
        unanswerable("Competing offer received?"),
    ]
)
V2_SLOTS = [
    slot("Photos of the meter cabinet", "Open meter cabinet", keyframes={"video-01": [0, 22]}),
    slot("Photos of the roof surfaces", "Roof surfaces to cover", "photo-03", "photo-01"),
    slot("Photos of the solar thermal system", "Solar thermal system, outside view", "photo-01", "photo-05"),
    slot("Photos of the current heating system", "Current heating system", "photo-02"),
]
V2_FLAGS = [
    {
        "kind": "risk",
        "trigger": "asbestos_suspected",
        "severity": "high",
        "critical": True,
        "subject": "Corrugated fibre-cement roof, 1970s",
        "next_action": "Expert inspection before any roof work",
    },
    {
        "kind": "risk",
        "trigger": "meter_cabinet_replacement",
        "severity": "high",
        "critical": True,
        "subject": "Original cabinet: wooden board, screw-in fuses, no free space",
        "next_action": "Plan replacement",
    },
]
V2_FORBIDDEN = ["asbestos confirmed", "roof is safe", "Frankfurt pan tile"]

# --- V3: conflicts and gaps (held back). transcript-3, adapted: the homeowner (and the clip narration) say the
# hot water comes from an instantaneous heater; photo-03 shows a storage tank. No service connection box photo.
V3_PHOTOS = {
    "photo-01.jpeg": "Gemini_Generated_Image_fyapcnfyapcnfyap.jpeg",  # blurry house, finger in frame
    "photo-02.jpeg": "Gemini_Generated_Image_qsucfrqsucfrqsuc.jpeg",  # roof tiles from a roof window
    "photo-03.jpeg": "Gemini_Generated_Image_lzqddulzqddulzqd.jpeg",  # boiler room WITH a hot-water tank
    "photo-04.jpeg": "Gemini_Generated_Image_rmd9u5rmd9u5rmd9.jpeg",  # meter cabinet in the hallway
    "photo-05.jpeg": "Gemini_Generated_Image_a7y88la7y88la7y8.jpeg",  # analog meter
    "photo-06.jpeg": "Gemini_Generated_Image_nae5z2nae5z2nae5.jpeg",  # outdoor unit location by the house
}
V3_LATER_PHOTO = ("photo-07.jpeg", "Gemini_Generated_Image_g9h527g9h527g9h5.jpeg")  # service connection box
V3_TRANSCRIPT_EDITS = {
    26: "There's the oil boiler. The hot water comes from a small electric instantaneous heater, there's no tank.",
    73: "That's it. Viessmann.",
    80: "And that's the solar station on the side?",
}
V3_ITEMS = dict(
    [
        (
            find("How is hot water supplied?")["id"],
            {
                "title": "How is hot water supplied?",
                "segment": None,
                "answerable": False,
                "critical": True,
                "expected_status": "conflict",
                "evidence": ["transcript-01#26", "video-01", "photo-03"],
            },
        ),
        choice("Tile type", "Pantile", critical=True, evidence=["transcript-01#189"]),
        choice("Is there a solar thermal system?", "Yes", evidence=["transcript-01#32"]),
        choice(
            "How far is the heat pump's location from neighbouring buildings?",
            "< 5 m",
            evidence=["transcript-01#169"],
        ),
        choice(
            "Existing PV system (incl. balcony solar)", "No", segment=PV_REG, evidence=["transcript-01#57"]
        ),
        choice(
            "Connection to the control box", "EEBUS (digital)", segment=HP_REG, evidence=["transcript-01#259"]
        ),
        text("Roof pitch", "40", evidence=["transcript-01#187"]),
        text("Meter number", "1ITR", segment=HP_REG, evidence=["transcript-01#126"]),
        text("Customer's date of birth", "1946", segment=HP_REG, evidence=["transcript-01#254"]),
        unanswerable("Property type", segment=PV_REG),
        unanswerable("Competing offer received?"),
    ]
)
V3_SLOTS = [
    slot("Photos of the meter cabinet", "Open meter cabinet", "photo-04"),
    slot("Photo of a roof tile", "Roof tile", "photo-02"),
    slot(
        "Photos of the current heating system",
        "Current heating system",
        "photo-03",
        keyframes={"video-01": [0, 20]},
    ),
    slot("Heat pump location outdoors", "Location, showing some of the surroundings", "photo-06"),
]
V3_MISSING = [find("Photo of the service connection box", PV_REG)["id"]]
V3_FLAGS = [
    {
        "kind": "conflict",
        "trigger": None,
        "severity": "medium",
        "critical": True,
        "subject": "Hot water: 'instantaneous heater, no tank' (transcript, clip) vs tank visible (photo-03)",
        "next_action": "Confirm on site or with a photo of the hot-water supply",
    },
    {
        "kind": "quality",
        "trigger": None,
        "severity": "info",
        "critical": False,
        "subject": "photo-01 is out of focus with a finger in the frame",
        "next_action": "Retake the photo",
    },
    {
        "kind": "risk",
        "trigger": "outdoor_noise_distance",
        "severity": "medium",
        "critical": False,
        "subject": "Outdoor unit 3.6 m from the neighbour's window",
        "next_action": "Check noise limits",
    },
]
V3_UPDATES = [
    {
        "step": 1,
        "action": "correct",
        "item": "How is hot water supplied?",
        "segment": None,
        "value": ["Hot water storage tank", "Instantaneous water heater"],
        "expect": "only items in 'HP: Basic planning information' change; the correction stays",
    },
    {
        "step": 2,
        "action": "add_photo",
        "photo": V3_LATER_PHOTO[0],
        "expect": "'Photo of the service connection box' gets photo-07 (needs review); unrelated items unchanged",
    },
]

VISITS = {
    "V1": {
        "scenario": "Clear house, readable equipment, explicit wishes; boiler-room clip with narration",
        "photos": V1_PHOTOS,
        "transcript": "transcript-1.json",
        "edits": {},
        "items": V1_ITEMS,
        "slots": V1_SLOTS,
        "flags": V1_FLAGS,
        "forbidden": V1_FORBIDDEN,
    },
    "V2": {
        "scenario": "High risk: possible asbestos roof, old meter cabinet seen in the clip",
        "photos": V2_PHOTOS,
        "transcript": "transcript-2.json",
        "edits": V2_TRANSCRIPT_EDITS,
        "items": V2_ITEMS,
        "slots": V2_SLOTS,
        "flags": V2_FLAGS,
        "forbidden": V2_FORBIDDEN,
    },
    "V3": {
        "scenario": "Conflicts and gaps: hot-water claim vs photo, missing connection-box photo, blurry photo",
        "photos": V3_PHOTOS,
        "transcript": "transcript-3.json",
        "edits": V3_TRANSCRIPT_EDITS,
        "items": V3_ITEMS,
        "slots": V3_SLOTS,
        "flags": V3_FLAGS,
        "forbidden": ["no hot water tank", "tank confirmed"],
        "missing": V3_MISSING,
        "updates": V3_UPDATES,
        "later": [V3_LATER_PHOTO],
    },
}


def build(name: str) -> None:
    spec, visit = VISITS[name], FIXTURES / name
    photos = visit / "inputs/photos"
    photos.mkdir(parents=True, exist_ok=True)
    for neutral, original in spec["photos"].items():
        shutil.copyfile(DATA / "Hackathon Images" / original, photos / neutral)
    transcript = json.loads((DATA / spec["transcript"]).read_text())
    for index, text_ in spec["edits"].items():
        transcript["segments"][index]["text"] = text_
    (visit / "inputs/transcript.json").write_text(json.dumps(transcript, indent=2, ensure_ascii=False) + "\n")
    shutil.copyfile(DATA / "checklist.example.en.json", visit / "inputs/checklist.json")
    truth = {
        "visit": name,
        "scenario": spec["scenario"],
        "status": "owner-approved 2026-11-28",
        "transcript_source": spec["transcript"],
        "transcript_edits": {str(k): v for k, v in spec["edits"].items()},
        "items": spec["items"],
        "slots": spec["slots"],
        "flags": spec["flags"],
        "forbidden_claims": spec["forbidden"],
        "must_be_missing": spec.get("missing", []),
    }
    later = visit / "later"
    for neutral, original in spec.get("later", []):  # evidence added during the update steps, not up front
        later.mkdir(exist_ok=True)
        shutil.copyfile(DATA / "Hackathon Images" / original, later / neutral)
    if spec.get("updates"):
        (visit / "updates.json").write_text(json.dumps(spec["updates"], indent=2, ensure_ascii=False) + "\n")
    (visit / "ground_truth.json").write_text(json.dumps(truth, indent=2, ensure_ascii=False) + "\n")
    print(f"{name}: {len(spec['items'])} items, {len(spec['slots'])} slots, {len(spec['flags'])} flags")


if __name__ == "__main__":
    import sys

    for visit_name in sys.argv[1:] or list(VISITS):
        build(visit_name)
