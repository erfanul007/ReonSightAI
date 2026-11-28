from fastapi import APIRouter, Response

from reonsight.api.errors import ApiError
from reonsight.api.schemas.auth import Me
from reonsight.auth.deps import CurrentPrincipal, Session
from reonsight.auth.tokens import COOKIE
from reonsight.db.models import User
from reonsight.settings import get_settings

router = APIRouter(prefix="/auth", tags=["auth"])


def set_session_cookie(response: Response, token: str, max_age: int) -> None:
    response.set_cookie(
        COOKIE,
        token,
        max_age=max_age,
        httponly=True,
        samesite="lax",
        secure=get_settings().app_base_url.startswith("https://"),
        path="/",
    )


@router.get("/me")
async def me(principal: CurrentPrincipal, session: Session) -> Me:
    if principal.role == "homeowner":
        return Me(role="homeowner", site_id=principal.site_id)
    user = await session.get(User, principal.user_id)
    if user is None:
        raise ApiError(503, "demo_user_missing", "Run make seed to prepare the demo installer.")
    return Me(role="professional", user_id=user.id, email=user.email, display_name=user.display_name)
