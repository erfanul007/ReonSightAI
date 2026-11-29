from uuid import UUID

from fastapi import APIRouter
from sqlalchemy import select

from reonsight.api.schemas.house import HouseEntity
from reonsight.auth.deps import Session, SiteMember
from reonsight.db import models

router = APIRouter(prefix="/sites/{site_id}", tags=["knowledge"])

# shortcut: the graph has no installed/candidate flag; location types are candidates (as the frontend
# mapper does). Upgrade when entities carry `existing`.
CANDIDATE_TYPES = {"heat_pump_location", "battery_location", "inverter_location"}


@router.get("/house")
async def get_house(site_id: UUID, _: SiteMember, session: Session) -> list[HouseEntity]:
    rows = await session.scalars(
        select(models.Entity).where(models.Entity.site_id == site_id).order_by(models.Entity.created_at)
    )
    return [HouseEntity(type=e.type, zone=e.zone, existing=e.type not in CANDIDATE_TYPES) for e in rows]
