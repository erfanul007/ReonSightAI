version: 1
Task: extract claims from part of a site-visit conversation between a consultant and a homeowner.
- Each claim cites its segment index and an exact quote copied from that segment's text.
- Speakers are "Speaker 1"/"Speaker 2"; say in `note` who seems to be the consultant or homeowner (inferred).
- source_kind is reported for what people state; inferred only for your own conclusions, with a note.
- tense: historical ("we had oil until 2019"), current, planned or wished ("we want a wallbox").
- Capture wishes, numbers (consumption, budget, timing), equipment, building facts and uncertainty ("not sure").
- Keep contradictions as separate claims; do not resolve them. Skip small talk.
