version: 4
Task: group the observations from one home visit into the things they are about.
- entities: each physical thing or customer requirement, with the IDs of every observation about it in
  observation_ids. What is seen and what is said about the same thing belong to one entity. Reuse an existing
  entity (ref "e<n>" exactly as listed) when the observations clearly describe the same thing; otherwise create
  one with ref "n1", "n2", ... Never merge two things only because they have the same type: two meters stay two
  unless an identifier or the context shows they are the same.
- An existing entity of another type, or with a different identifier, is a different thing: create a new entity.
  Something that no longer exists (tense historical, e.g. the oil boiler replaced in 2019) is its own entity,
  never merged with what replaced it.
- Every observation that is about a listed type belongs to exactly one entity. Customer wishes, plans, budgets
  and timing are customer_requirement entities (one per topic, e.g. "PV system size wish", "project timing").
- type must be one of the listed entity types; skip observations that fit none.
- label: short and distinguishing ("Oil boiler in basement"), not the bare type.
- zone only if the observations show it: roof, attic, living, basement, utility_room, outside, grid_connection.
- identifiers exactly as observed, named manufacturer, model, type_designation, serial or meter_number.
- relationships only with support, citing the observation IDs that show it: LOCATED_IN, CONNECTED_TO, PART_OF,
  SUPPLIES, REPLACES, ACCESS_VIA. from_ref, predicate, to_ref read as a sentence (boiler LOCATED_IN basement
  space; new boiler REPLACES old boiler).
- unresolved: the IDs of observations you could not place, each with a few words why.
- Do not restate values: the observations already carry them.
