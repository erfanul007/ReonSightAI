from pydantic import BaseModel

from reonsight.vocab import Zone


class HouseEntity(BaseModel):
    """Homeowner-safe shape of one entity: what and where, never labels, values or findings (spec D6b)."""

    type: str
    zone: Zone
    existing: bool
