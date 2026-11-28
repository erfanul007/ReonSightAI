version: 3
Task: group the observations from one home visit into the things they are about.
- entities: each physical thing or customer requirement, with the IDs of every observation about it in
  observation_ids. Reuse an existing entity (ref "e<n>" exactly as listed) when the observations clearly describe
  the same thing; otherwise create one with ref "n1", "n2", ... Never merge two things only because they have the
  same type: two meters stay two unless an identifier or the context shows they are the same.
- Every observation that is about a listed type belongs to exactly one entity. Customer wishes, plans, budgets
  and timing are customer_requirement entities (one per topic, e.g. "PV system size wish", "project timing").
- type must be one of the listed entity types; skip observations that fit none.
- zone only if the observations show it: roof, attic, living, basement, utility_room, outside, grid_connection.
- identifiers exactly as observed, named manufacturer, model, type_designation, serial or meter_number.
- relationships only with support: LOCATED_IN, CONNECTED_TO, PART_OF, SUPPLIES, REPLACES, ACCESS_VIA.
- Do not restate values: the observations already carry them.
