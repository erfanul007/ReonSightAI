"""Constrained ontology driven by the checklist (ARCHITECTURE §6); add types only when an item needs them."""

from typing import get_args

from reonsight.vocab import Zone

ENTITY_TYPES: dict[str, str] = {
    # type → default zone for the schematic 3D house (D15)
    "site": "outside",
    "building": "outside",
    "roof_surface": "roof",
    "space": "unplaced",
    "electrical_system": "utility_room",
    "meter_cabinet": "utility_room",
    "electricity_meter": "utility_room",
    "service_connection_box": "grid_connection",
    "heating_system": "utility_room",
    "boiler": "utility_room",
    "hot_water_tank": "utility_room",
    "heat_pump_location": "outside",
    "solar_thermal": "roof",
    "pv_system": "roof",
    "wallbox": "outside",
    "radiator": "living",
    "customer_requirement": "unplaced",
}

PREDICATES = {"LOCATED_IN", "CONNECTED_TO", "PART_OF", "SUPPLIES", "REPLACES", "ACCESS_VIA"}
ZONES = set(get_args(Zone))

# Entity types each checklist segment is about (D22: a touched entity of such a type re-runs the segment's
# unresolved items). Keys are segment names of the Reonic example; unknown segments map to all types.
SEGMENT_TYPES: dict[str, set[str]] = {
    "PV: Basic customer information": {"customer_requirement", "pv_system"},
    "PV: Building and scaffolding": {"building", "site"},
    "PV: Roof planning": {"roof_surface", "building"},
    "PV: Meter cabinet": {"meter_cabinet", "electrical_system", "electricity_meter"},
    "HP: Basic planning information": {
        "hot_water_tank",
        "heating_system",
        "solar_thermal",
        "customer_requirement",
    },
    "HP: Indoor technical feasibility": {"heating_system", "boiler", "space", "hot_water_tank"},
    "HP: Outdoor technical feasibility": {"heat_pump_location", "building", "site"},
    "PV system": {"electricity_meter", "service_connection_box", "pv_system", "meter_cabinet", "building"},
    "Heat pump": {"electricity_meter", "heating_system", "meter_cabinet"},
}


def segment_types(segment_name: str) -> set[str]:
    return SEGMENT_TYPES.get(segment_name, set(ENTITY_TYPES))


def zone_for(entity_type: str, proposed: str | None) -> str:
    if proposed in ZONES:
        return proposed
    return ENTITY_TYPES.get(entity_type, "unplaced")
