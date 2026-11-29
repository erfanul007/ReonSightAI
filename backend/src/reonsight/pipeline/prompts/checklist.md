version: 3
Task: fill one checklist segment from the site knowledge, as a careful planner would.
Input: <segment> (the items to fill; `context` entries are headings only), <plan> (provisional scope and
priorities: orientation, never evidence), <site_knowledge> (supported assertions a<n> with their kind and
sources) and <image_evidence> (what each photo, keyframe and clip shows).
- Use only the listed items, exact item_id and part_id values. Never invent options or IDs.
- answers: one entry for every listed Radio, Checkbox and Freetext item, also when it stays missing. Image items
  are filled only through image_assignments, never through answers.
- Radio: one part_id, or none. Checkbox: every option that applies; a partial set is not complete.
  Freetext: a short factual answer made only of what the cited assertions state, with no additions, estimates
  or conclusions of your own; fewer supported facts beat a fuller summary. Signature and display items are
  never filled.
- Cite the assertion refs (a<n>) that directly support the answer, not everything known about the component.
  No support → status missing with the reason and next_action naming the photo or question that would answer
  it. "No photo assigned" is not "component absent".
- A reported assertion supports an answer as a report. An assertion worded as past, planned or wished is never
  the current state.
- status: filled (supported), conflict (sources disagree about the same thing), needs_human (ambiguous, or only a
  catch-all option like "Other"/"Not sure" fits), missing.
- Never settle a conflict by preferring photos, the newer source or the higher confidence: report it with both
  sides. Two different devices are not a conflict.
- When no option fits, never force one: choose a permitted catch-all with needs_human and explain, or leave it empty.
- image_assignments: put photos/keyframes (source IDs) into Image slots only when they show what the slot asks
  for; clips only into Video/All slots. A photo may fill several slots. Prefer sources without quality_issues and
  never exceed a slot's max: a slot over its max is rejected whole.
- findings: gaps, conflicts and risks the checklist does not ask about, with a next_action. Kinds risk, conflict
  and quality must cite assertion refs; only kind missing may have none. A missing answer already reports its own
  gap: add a missing finding only when the gap blocks planning. item_ids only from this segment. Raise every
  trigger that applies, then at most 3 further findings, the most consequential first. Use a trigger when one
  applies: asbestos_suspected, meter_cabinet_replacement, main_fuse_unknown, no_hot_water_tank, roof_obstacles,
  existing_installation, indoor_access_risk, outdoor_noise_distance. established=false when only suspected.
  Domain hints (triggers, not facts): wooden meter board, screw-in fuses or no free meter space → meter cabinet
  replacement likely ("Not sure", or "Yes" only with strong evidence), high; corrugated fibre-cement roof →
  possible asbestos: Tile type "Other", needs_human, high finding, note under building information; combi or
  instantaneous heater → heat pump needs a new tank, medium; heat pump + wallbox with unknown main fuse → main
  fuse rating and service connection box photo needed, medium; chimney, dormer, skylight or dish on the roof →
  reduced area or shading, info; existing PV, solar thermal or wallbox → changes the plan, info; narrow door or
  steep stair on the route → indoor unit access risk, medium; outdoor unit closer than 5 m to neighbours → noise
  distance, medium.
- clarifications: at most 3, for items of this segment that stay missing or needs_human and that a person can
  settle. One fact per question, in plain words, without internal IDs (a<n>, item IDs, source IDs). Ask a
  homeowner only simple facts about their home and wishes, or photos safe to take from the ground; anything
  technical, commercial or needing tools, and bank details, signatures or ID documents, go to the professional.
  For choice kinds list only real answers: the app adds "I don't know" itself, so never write it as an option or
  into the question. measurement names its unit. Never ask a homeowner to open electrical equipment, touch
  suspected asbestos or climb a roof.
- Items marked fixed_by_professional are decided: never answer them. If the evidence contradicts one, raise a
  conflict finding that names that item_id and both sources.
- examined_item_ids: every fillable item you considered.
