"""Builds the offline replay fixtures (hand-labelled by the team) with real checklist ids.

These fixtures stand in for the two Gemini stages when no API key is set. They are labelled
"replay" in the UI. With GEMINI_API_KEY set, the same stages run live and are cached instead.
"""
import json, pathlib
ROOT = pathlib.Path(__file__).resolve().parent.parent
CL = json.loads((ROOT / "data/checklist.example.en.json").read_text())

def item(bi, title):
    for s in CL["blocks"][bi]["segments"]:
        for it in s["items"]:
            if it.get("title", "").startswith(title):
                return it
    raise KeyError((bi, title))

def part(it, text):
    for p in it.get("parts", []):
        if (p.get("text") or p.get("title", "")).startswith(text):
            return p["id"]
    raise KeyError((it["title"], text))

def slot(bi, title, ptext, conf):
    it = item(bi, title)
    return {"itemId": it["id"], "partId": part(it, ptext), "confidence": conf}

def opt(bi, title, ptexts, conf, why):
    it = item(bi, title)
    if isinstance(ptexts, str): ptexts = [ptexts]
    return {"itemId": it["id"], "partIds": [part(it, t) for t in ptexts], "confidence": conf, "why": why}

def txt(bi, title, text, conf, why):
    return {"itemId": item(bi, title)["id"], "text": text, "confidence": conf, "why": why}

# ---------- photo analyses (vision stage replay) ----------
P = {}
def photo(pid, description, slots=(), obs=(), answers=(), readings=None, issues=()):
    P[pid] = {"photoId": pid, "description": description, "slots": list(slots), "observations": list(obs),
              "answers": list(answers), "readings": readings or {}, "issues": list(issues)}

MC = (0, "Photos of the meter cabinet", "Open meter cabinet")
photo("p00", "Old grey wall-mounted meter box, screw-in fuses, no free meter space", [slot(*MC, .8)], ["old_meter_cabinet", "screw_fuses", "no_free_meter_space"],
      [opt(0, "Meter cabinet replacement", "Yes", .75, "screw-in fuses and no free meter space")])
photo("p01", "Detached house, solar collectors on the roof", [slot(0, "Photos of the roof surfaces", "Roof surfaces to cover", .5)], ["existing_solar_or_pv"])
photo("p02", "Open meter cabinet, old wiring, single meter", [slot(*MC, .8)], ["old_meter_cabinet"])
photo("p03", "House front almost hidden by a large tree", [slot(0, "Photos of the roof surfaces", "Roof surfaces to cover", .4)], ["shading_tree"])
photo("p04", "Oil boiler with burner, oil tanks behind a wall", [slot(1, "Photos of the current heating system", "Current heating system", .85)], ["oil_boiler", "oil_tanks"])
photo("p05", "Basement corridor with pipes and shelving", [], ["access_path"])
photo("p06", "Lawn strip between house wall and wooden fence, neighbour house close", [slot(1, "Heat pump location outdoors", "Location", .7)], ["tight_space_neighbour"])
photo("p07", "House side with conservatory, overgrown garden", [slot(0, "Scaffolding area", "Scaffolding", .4)], [])
photo("p08", "Street view of the house, tiled roof with chimney", [slot(0, "Photos of the roof surfaces", "Roof surfaces to cover", .75)], ["roof_obstacle_chimney"])
photo("p09", "Digital meter display reading 1.8.0 48312.7 kWh; meter number not in frame", [slot(2, "Photo of meter 1.8.0", "Meter 1.8.0", .9), slot(3, "Photo of meter 1.8.0", "Meter 1.8.0", .9)], ["digital_meter"],
      readings={"reading180": "48312.7"})
photo("p10", "House with solar thermal collectors on the roof", [slot(1, "Photos of the solar thermal system", "Solar thermal", .8)], ["existing_solar_thermal"],
      [opt(1, "Is there a solar thermal system?", "Yes", .8, "collectors visible on the roof")])
photo("p11", "Flat gravel roof with skylight, stitched panorama", [slot(0, "Photos of the roof surfaces", "Roof surfaces to cover", .6)], ["flat_roof"])
photo("p12", "Old Ferraris meter with spinning disc and screw fuses", [slot(*MC, .6)], ["ferraris_meter", "screw_fuses"])
photo("p13", "Empty basement room with old boiler against the wall", [slot(1, "Location of the new heat pump's indoor unit", "Location", .75)], [])
photo("p14", "House corner with paved path and garden", [slot(0, "Scaffolding area", "Scaffolding", .5)], [])
photo("p15", "Modern meter cabinet with digital meter and free space", [slot(*MC, .85)], ["modern_meter_cabinet"],
      [opt(0, "Meter cabinet replacement", "No", .6, "modern cabinet with free space")])
photo("p16", "Outside wall above a basement window, penetration point marked with a cross", [slot(1, "Wall penetration, outside", "Wall penetration", .85)], [])
photo("p17", "Meter display hidden by a strong reflection", [slot(2, "Photo of meter 1.8.0", "Meter 1.8.0", .4)], ["reflection"], issues=["reflection"])
photo("p18", "Cluttered basement with wall-hung gas boiler and washing machine", [slot(1, "Photos of the current heating system", "Current heating system", .6)], ["gas_boiler"])
photo("p19", "House exterior, a finger covers the corner and the sun flares", [], ["finger_in_frame"], issues=["finger", "glare"])
photo("p20", "Rear of a house with red tiled roof and dormer", [slot(0, "Photos of the roof surfaces", "Roof surfaces to cover", .7)], ["roof_obstacle_dormer"])
photo("p21", "Open house connection box with three fuse holders", [slot(2, "Photo of the service connection box", "Service connection box", .8)], [])
photo("p22", "Old meter cabinet on a wooden board with screw-in fuses, three meter places", [slot(*MC, .9)], ["old_meter_cabinet", "wooden_board", "screw_fuses", "no_free_meter_space"],
      [opt(0, "Meter cabinet replacement", "Yes", .85, "wooden board with screw-in fuses: will not pass the grid operator")])
photo("p23", "Corrugated fibre-cement sheet roof on an outbuilding, weathered", [slot(0, "Photos of the roof surfaces", "Roof surfaces not to cover", .75)], ["corrugated_fibre_cement", "asbestos_suspect"])
photo("p24", "Meter cabinet with old screw fuses next to a newer digital meter", [slot(*MC, .8)], ["screw_fuses", "mixed_old_new"])
photo("p25", "House connection box, label reads 3 x 35 A", [slot(2, "Photo of the service connection box", "Service connection box", .9)], ["main_fuse_label"], readings={"mainFuse": "3 x 35 A"})
photo("p26", "Garage with a wall-mounted wallbox and a car", [], ["existing_wallbox"])
photo("p27", "Street view, tiled roof with dormer", [slot(0, "Photos of the roof surfaces", "Roof surfaces to cover", .75)], ["roof_obstacle_dormer"])
photo("p28", "Boiler room with wall-hung boiler and a hot water cylinder", [slot(1, "Photos of the current heating system", "Current heating system", .8)], ["gas_boiler", "hot_water_tank"],
      [opt(1, "How is hot water supplied?", "Hot water storage tank", .7, "cylinder next to the boiler")])
photo("p29", "Two solar thermal collectors on a tiled roof", [slot(1, "Photos of the solar thermal system", "Solar thermal", .9)], ["existing_solar_thermal"],
      [opt(1, "Is there a solar thermal system?", "Yes", .9, "collectors visible")])
photo("p30", "Beaver tail tiles seen from a roof window", [slot(0, "Photo of a roof tile", "Roof tile", .7)], ["beaver_tail"],
      [opt(0, "Tile type", "Beaver tail", .8, "flat tiles with rounded ends")])
photo("p31", "Terrace with paving and covered furniture", [slot(0, "Scaffolding area", "Scaffolding", .6)], [])
photo("p32", "Narrow side passage with a bin", [slot(1, "Heat pump location outdoors", "Location", .4)], ["narrow_passage"])
photo("p33", "Side path between house wall and hedge", [slot(0, "Scaffolding area", "Scaffolding", .75)], [],
      [opt(0, "Can scaffolding be put up?", "Yes", .6, "about a metre and a half of firm ground between wall and hedge")])
photo("p34", "Modern meter cabinet, fully occupied", [slot(*MC, .85)], ["modern_meter_cabinet"])
photo("p35", "Lawn strip along a fence, neighbour houses in the background", [slot(1, "Heat pump location outdoors", "Location", .8)], [])
photo("p36", "Half-timbered house in an old town street, stitched panorama", [slot(0, "Photos of the roof surfaces", "Roof surfaces to cover", .3)], ["half_timbered", "listed_suspect"])
photo("p37", "Beaver tail tiles close-up with a roof hook", [slot(0, "Photo of a roof tile", "Roof tile", .85)], ["beaver_tail"],
      [opt(0, "Tile type", "Beaver tail", .85, "flat tiles with rounded ends")])
photo("p38", "Digital meter display reading 1.8.0 48312.7 kWh", [slot(2, "Photo of meter 1.8.0", "Meter 1.8.0", .9)], ["digital_meter"], readings={"reading180": "48312.7"})
photo("p39", "Meter cabinet in a hallway behind coats", [slot(*MC, .6)], [])
photo("p40", "Modern meter cabinet, open, free space visible", [slot(*MC, .85)], ["modern_meter_cabinet"])
photo("p41", "Inside basement wall, planned penetration point", [slot(1, "Wall penetration, inside", "Wall penetration", .8)], [])
photo("p42", "Concrete pan tiles seen from a ladder", [slot(0, "Photo of a roof tile", "Roof tile", .7)], ["frankfurt_pan"],
      [opt(0, "Tile type", "Frankfurt pan tile", .75, "concrete double-roll pan profile")])
photo("p43", "Small instantaneous water heater under a washbasin", [], ["instantaneous_heater"],
      [opt(1, "How is hot water supplied?", "Instantaneous water heater", .8, "electric instantaneous heater under the sink")])
photo("p44", "Concrete Frankfurt pan tiles close-up, ladder at the eaves", [slot(0, "Photo of a roof tile", "Roof tile", .9)], ["frankfurt_pan"],
      [opt(0, "Tile type", "Frankfurt pan tile", .85, "concrete Frankfurt pan profile")])
photo("p45", "Basement with wall-hung gas boiler and a hot water cylinder", [slot(1, "Photos of the current heating system", "Current heating system", .85)], ["gas_boiler", "hot_water_tank"],
      [opt(1, "How is hot water supplied?", "Hot water storage tank", .75, "cylinder next to the boiler")])
photo("p46", "Combi boiler in a kitchen cupboard, no cylinder", [slot(1, "Photos of the current heating system", "Current heating system", .75)], ["combi_boiler_no_tank"])
photo("p47", "Very dark basement corner with a small fuse box", [], ["too_dark"], issues=["too_dark"])
(ROOT / "data/fixtures/photo-analysis.json").write_text(json.dumps(P, indent=1))

# ---------- transcript claims for the Becker visit (transcript-1) ----------
A = []
def claim(answer, segs, role="consultant"):
    answer = dict(answer); answer["segments"] = segs; answer["role"] = role; A.append(answer)

claim(opt(0, "Desired system size in kWp", "10-15 kWp", .8, "10.8 kWp planned; customer: 'ten, eleven is plenty'"), [222, 225], "homeowner")
claim(opt(0, "Does the customer want smart energy management?", "Yes", .75, "agrees to the included energy manager"), [236, 237], "homeowner")
claim(opt(0, "When should the project be carried out?", "In 4-6 months", .85, "'beginning of next year, four, five, six months'"), [294], "homeowner")
claim(opt(0, "Ownership", "Owner and primary residence", .8, "bought and live in the house"), [81, 145], "homeowner")
claim(opt(0, "Can scaffolding be put up?", "Yes", .85, "1.5 m between wall and hedge, paving on the other side"), [189, 192])
claim(opt(0, "Tile type", "Beaver tail", .4, "homeowner guesses beaver tails"), [211], "homeowner")
claim(opt(0, "Tile type", "Frankfurt pan tile", .9, "consultant corrects: concrete Frankfurt pan tiles"), [212])
claim(opt(0, "Meter cabinet replacement", "Yes", .9, "'this whole cabinet has to go'"), [156])
claim(txt(0, "Other customer wishes", "Battery about 10 kWh with backup power (important to customer). Energy manager yes, no dynamic stock-exchange tariff. No wallbox for now. Gas stays for the cooker.", .8, "wishes stated during the visit"), [234, 235, 237, 241, 124], "homeowner")
claim(txt(0, "More information about the building", "Detached, built 1958/59, about 250 m² over 3 floors plus unheated basement. Walls not insulated; roof insulated on top of rafters (14-16 cm); basement ceiling insulated. Former three-family house.", .8, "building questions"), [61, 63, 67, 79, 81, 83, 143], "homeowner")
claim(txt(0, "Roof pitch", "28° (drone measurement)", .9, "drone says twenty-eight degrees"), [210])
claim(opt(1, "How is hot water supplied?", ["Hot water storage tank", "Instantaneous water heater"], .85, "160 l tank on the boiler; electric instantaneous heater in the attic shower"), [114, 116], "homeowner")
claim(opt(1, "Is there a solar thermal system?", "No", .7, "nothing on this roof yet"), [229], "homeowner")
claim(txt(1, "More information about the hot water", "160 l tank heated by the gas boiler serves ground and first floor; runs out with guests. Attic shower has its own electric instantaneous heater. Plan: hybrid tank.", .85, "hot water discussion"), [114, 116, 120, 121], "homeowner")
claim(txt(1, "What are the dimensions of the narrowest", "Door at the bottom of the stairs: 72 cm wide, 192 cm high. Stairs 85 cm wide. Boiler room ceiling 202 cm.", .9, "measured on site"), [99, 100, 103])
claim(txt(1, "Anything else noticeable", "Ceiling only 2.02 m: a standard buffer tank needs about 2.10 m, so a special low tank is needed (+€715). Gas connection stays for the cooker.", .85, "consultant notes"), [103, 105, 107, 125])
claim(opt(1, "How far is the heat pump's location", "10-20 m", .85, "paced: about fourteen metres"), [180])
claim(txt(1, "More information about the outdoor area", "Unit on a small foundation in the garden (where the rhubarb is), level ground, about 7 m of pipe to the core hole.", .8, "outdoor discussion"), [172, 174, 133, 183])
for bi in (2, 3):
    claim(txt(bi, "Customer's date of birth", "17 March 1966 (contract holder)", .85, "electricity contract is in her name"), [314, 316, 317], "homeowner")
    claim(opt(bi, "Option for reduced grid fees", "Module 1", .9, "customer picks module one"), [166], "homeowner")
    claim(txt(bi, "Meter number", "1ESY1161204937", .9, "read out by the consultant"), [151])
    claim(txt(bi, "Meter location", "Hallway, under the basement stairs", .9, "where's your meter cabinet?"), [136], "homeowner")
claim(opt(2, "Existing PV system", "No", .85, "nothing on this roof, no balcony module"), [228, 229], "homeowner")
claim(txt(2, "If meters are merged", "1ESY1161204937 (main) and 1EMH0015882306 (attic)", .9, "both numbers read out"), [151, 155])
claim(opt(2, "Property type", "Single-family house", .85, "former three-family house, now one household"), [144, 145])
claim(opt(2, "Meters need merging?", "Yes", .9, "two active meters, merge into one"), [150])
claim(opt(2, "Meter change needed?", "Yes", .8, "grid operator swaps for a two-way meter"), [158])
claim(opt(3, "Apply for a meter?", "No", .85, "no separate meter for the heat pump"), [166, 167])
def na(bi, title, segs, why, pending=False):
    it = item(bi, title)
    A.append({"itemId": it["id"], "segments": segs, "role": "consultant", "confidence": .8, "why": why, ("pending" if pending else "notApplicable"): True})
na(2, "Photo of meter 2.8.0", [154], "nothing fed in yet, so no 2.8.0 reading")
na(2, "Details of the existing system", [228, 229], "no existing PV system")
na(1, "Photos of the solar thermal system", [229], "no solar thermal system")
na(2, "Photo or file of the power of attorney", [318], "sent with the offer, comes back signed", pending=True)
na(3, "Photo or file of the power of attorney", [318], "sent with the offer, comes back signed", pending=True)
claim(opt(0, "Competing offer received?", "No", .4, "says he is getting more offers; only the brother has an offer so far"), [268, 290], "homeowner")
(ROOT / "data/fixtures/claims.transcript-1.json").write_text(json.dumps(A, indent=1))
print(len(P), "photo analyses,", len(A), "claims")
