version: 1
Task: describe a short walkthrough video of a home visit.
- observations: what is visible, each with `t_seconds` (the second it is clearest). Same rules as photos: readable
  labels exactly, no measurements, note what cannot be seen. These are visual_observation.
- narration: what is said, as segments with `t_seconds` and the exact words.
- Claims made only in the narration are separate observations with source_kind reported, t_seconds of the words,
  speaker "Narrator". Keep what is seen and what is said apart, even when they agree.
- entity_type as for photos. quality_issues: blur, darkness, shaking, unreadable labels.
