from typing import Annotated, Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from reonsight.db.session import get_session

router = APIRouter(tags=["health"])


class Health(BaseModel):
    status: Literal["ok"]
    db: Literal["ok", "down"]


@router.get("/health")
async def health(session: Annotated[AsyncSession, Depends(get_session)]) -> Health:
    try:
        await session.execute(text("SELECT 1"))
        db = "ok"
    except Exception:  # noqa: BLE001 — health reports DB state instead of failing
        db = "down"
    return Health(status="ok", db=db)
