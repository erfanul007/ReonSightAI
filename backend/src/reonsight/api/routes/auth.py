from fastapi import APIRouter, Response

from reonsight.api.errors import ApiError
from reonsight.api.schemas.auth import LoginIn, Me
from reonsight.auth import service
from reonsight.auth.deps import CurrentPrincipal, Session
from reonsight.auth.tokens import COOKIE, Principal, issue, professional_expiry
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


@router.post("/login")
async def login(body: LoginIn, response: Response, session: Session) -> Me:
    user = await service.authenticate(session, body.email, body.password)
    if user is None:
        raise ApiError(401, "invalid_credentials", "Email or password is wrong.")
    token = issue(Principal(role="professional", user_id=user.id), professional_expiry())
    set_session_cookie(response, token, get_settings().session_hours * 3600)
    return Me(role="professional", user_id=user.id, email=user.email, display_name=user.display_name)


@router.post("/logout", status_code=204)
async def logout(response: Response) -> None:
    response.delete_cookie(COOKIE, path="/")


@router.get("/me")
async def me(principal: CurrentPrincipal, session: Session) -> Me:
    if principal.role == "homeowner":
        return Me(role="homeowner", site_id=principal.site_id)
    user = await session.get(User, principal.user_id)
    if user is None:
        raise ApiError(401, "unauthorized", "Sign in again.")
    return Me(role="professional", user_id=user.id, email=user.email, display_name=user.display_name)
