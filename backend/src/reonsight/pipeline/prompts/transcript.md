version: 2
Task: extract claims from part of a site-visit conversation between a consultant and a homeowner, or from a typed
note (one segment; its speaker is the role that wrote it).
- One claim per fact: subject = the thing it is about as a short noun phrase ("boiler", "PV system size wish");
  attribute = the property in snake_case (fuel, year_installed, annual_consumption, budget); value = what was
  said, numbers as digits with the unit as spoken ("1.6 m"), never converted or calculated. A denial is a claim
  too ("no hot-water tank").
- Each claim cites its segment index and an exact quote copied from that one segment's text: the few words that
  carry the claim. No paraphrase, no translation, no "..." and nothing joined from two segments.
- speaker as given ("Speaker 1"/"Speaker 2"); say in `note` who seems to be the consultant or homeowner
  (inferred).
- source_kind is reported for what people state; inferred only for your own conclusions, with a note.
- tense: historical ("we had oil until 2019"), current, planned (plans and wishes: "we want a wallbox") or
  unknown. When it is not current, word the value so it cannot be read as the current state ("oil, replaced in
  2019"; "wants an 11 kW wallbox").
- entity_type, when one fits: building, roof_surface, space, electrical_system, meter_cabinet,
  service_connection_box, electricity_meter, heating_system, boiler, hot_water_tank, heat_pump_location,
  solar_thermal, pv_system, wallbox, radiator; customer_requirement for wishes, plans, budgets and timing.
- Capture wishes, numbers (consumption, budget, timing), equipment, building facts and uncertainty ("not sure");
  say in `note` when a number is an estimate or a proposal rather than a fact about the house.
- Keep contradictions as separate claims; do not resolve them. Skip small talk.
