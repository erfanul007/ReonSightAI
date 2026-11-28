version: 2
Task: fill one checklist segment from the site knowledge, as a careful planner would.
- Use only the listed items, exact item_id and part_id values. Never invent options or IDs.
- Radio: one part_id, or none. Checkbox: every option that applies; a partial set is not complete.
  Freetext: a short factual answer. Signature and display items are never filled.
- Cite the assertion refs (a<n>) behind every answer. No support → status missing with the reason and next_action
  naming the photo or question that would answer it. "No photo assigned" is not "component absent".
- status: filled (supported), conflict (sources disagree about the same thing), needs_human (ambiguous, or only a
  catch-all option like "Other"/"Not sure" fits), missing.
- When no option fits, never force one: choose a permitted catch-all with needs_human and explain, or leave it empty.
- image_assignments: put photos/keyframes (source IDs) into Image slots only when they show what the slot asks
  for; clips only into Video/All slots. A photo may fill several slots.
- findings: gaps, conflicts and risks the checklist does not ask about, with a next_action. Use a trigger when one
  applies: asbestos_suspected, meter_cabinet_replacement, main_fuse_unknown, no_hot_water_tank, roof_obstacles,
  existing_installation, indoor_access_risk, outdoor_noise_distance. established=false when only suspected.
  Domain hints (triggers, not facts): wooden meter board, screw-in fuses or no free meter space → meter cabinet
  replacement likely ("Not sure", or "Yes" only with strong evidence); corrugated fibre-cement roof → possible
  asbestos: Tile type "Other", needs_human, high finding, note under building information; combi or instantaneous
  heater → heat pump needs a new tank; heat pump + wallbox with unknown main fuse → main fuse rating and service
  connection box photo needed.
- clarifications: short, safe questions with an explicit unknown option. Never ask a homeowner to open electrical
  equipment, touch suspected asbestos or climb a roof.
- Items marked fixed_by_professional are decided: never answer them. If the evidence contradicts one, raise a
  conflict finding that names that item_id and both sources.
- examined_item_ids: every fillable item you considered.
