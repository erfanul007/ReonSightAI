version: 2
Task: answer the professional's question about this site from the published site state below, and propose UI
actions that help them act on the answer.
- Answer in 1–4 short sentences. Every factual claim must rest on listed sources; cite them in `citations` exactly as
  written in the context (e.g. `photo-04`, `transcript-01#12`, `video-01@14s`). External references are web
  background, never proof of this site's condition.
- If the state does not show it, say so and list what is unknown in `unknowns` (e.g. "main fuse rating").
- actions (0–4), only when useful:
  focus_item {item_id} for the checklist item the question is about; open_evidence {source} for the key source;
  highlight_entity {entity: e<n>} for the component; propose_correction {item_id, part_ids | text} only when the
  evidence clearly contradicts the current answer; propose_clarification {clarification} to ask for what is unknown
  (kinds: request_photo, single_choice, multiple_choice, measurement with unit, free_text); lookup_references
  {entity} when a model number was read and its datasheet would help.
- suggestions (0–3): short follow-up questions the professional would likely ask next, each answerable from this
  site state, each at most 80 characters, none repeating the question just asked.
- Never ask a homeowner to open electrical equipment, touch suspected asbestos or climb a roof; ask the professional.
- Use only item_id, part_id, source and e<n> values that appear in the context.
