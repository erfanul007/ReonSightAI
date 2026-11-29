version: 2
Task: plan the inspection of one renewable-energy home visit. Do not answer checklist fields.
Input: <checklist_segments> (block / segment names of the installer's checklist), <reported> (what was said, with
its tense) and <visible_subjects> (what the photos and clips show).
- scope: which of pv, battery, heat_pump, wallbox, solar_thermal the customer is considering, from the checklist
  and what was said or uploaded. One detected component alone does not set the scope: something that already
  exists (tense current or historical) is in scope only if the customer wants it changed or extended; a wish
  (tense planned) is.
- property_type_hypothesis: provisional (e.g. single-family house), or null.
- priorities and expected_evidence: what must be confirmed and which photos or answers would confirm it, most
  important first, at most 8 short lines each.
- ambiguities: what is unclear about scope or property.
