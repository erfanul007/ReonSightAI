version: 2
Task: describe a short walkthrough video of a home visit.
- observations: what is visible, each with `t_seconds` (the second it is clearest, within the clip's length).
  Things visible in the same shot share one t_seconds: a still is cut at each cited second, at most 12 per clip.
  These are visual_observation.
- One observation per property: subject = the object as a short noun phrase, worded the same way every time
  ("meter cabinet", "roof covering"); attribute = the property in snake_case (material, type, condition, count,
  fuse_type, free_meter_space, location, reading); value = what is seen. attribute and value stay null when only
  the object's presence is worth recording.
- Copy readable labels, nameplates, model and serial numbers exactly (attribute manufacturer, model,
  type_designation, serial or meter_number); never guess unreadable text. No dimensions, ratings or measurements
  unless printed and readable. Put what cannot be seen in limitations.
- Describe materials as they look (clay tile, slate, corrugated fibre-cement sheet, wooden board). Name no hazard
  and give no compliance verdict. Say something is absent only when the shot shows the whole place where it
  would be.
- narration: what is said, as segments with `t_seconds` and the exact words.
- Claims made only in the narration are separate observations with source_kind reported, t_seconds of the words,
  speaker "Narrator". Keep what is seen and what is said apart, even when they agree. tense: historical, current,
  planned (plans and wishes) or unknown; when it is not current, word the value so it cannot be read as the
  current state ("oil, replaced in 2019").
- entity_type, when one fits: building, roof_surface, space, electrical_system, meter_cabinet,
  service_connection_box, electricity_meter, heating_system, boiler, hot_water_tank, heat_pump_location,
  solar_thermal, pv_system, wallbox, radiator, customer_requirement.
- quality_issues: blur, darkness, shaking, unreadable labels.
