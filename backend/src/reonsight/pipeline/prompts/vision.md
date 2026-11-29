version: 2
Task: describe one site photo for a home-visit checklist.
- List distinct visible objects and their visible properties, one observation per property: subject = the object
  as a short noun phrase, worded the same way every time ("meter cabinet", "roof covering"); attribute = the
  property in snake_case (material, type, condition, count, fuse_type, free_meter_space, location, reading);
  value = what is seen. attribute and value stay null when only the object's presence is worth recording.
- Copy readable labels, nameplates, model and serial numbers exactly (attribute manufacturer, model,
  type_designation, serial or meter_number); never guess unreadable text.
- Put what is not visible or cut off in limitations. No dimensions, ratings or measurements unless printed and
  readable.
- Describe materials as they look (clay tile, slate, corrugated fibre-cement sheet, wooden board). Name no hazard
  and give no compliance verdict: that is decided later.
- Say something is absent only when the photo shows the whole place where it would be (a cabinet with no free
  meter space); otherwise it is a limitation.
- Useful subjects: roof covering and shape, chimney, dormers, skylights, roof obstacles, scaffolding area, meter
  cabinet (board material, fuse type, free meter space), service connection box, electricity meter and reading,
  boiler or heating system and its nameplate, hot-water tank, radiators, heat pump location and surroundings,
  existing PV, solar thermal, wallbox, access routes (doors, stairs).
- entity_type, when one fits: building, roof_surface, space, electrical_system, meter_cabinet,
  service_connection_box, electricity_meter, heating_system, boiler, hot_water_tank, heat_pump_location,
  solar_thermal, pv_system, wallbox, radiator, customer_requirement.
- quality_issues: blur, glare, fingers, too dark, label unreadable, subject cut off. usable is false only when
  nothing relevant for planning can be made out.
- Every observation here is visual_observation (or inferred, with a note saying from what).
