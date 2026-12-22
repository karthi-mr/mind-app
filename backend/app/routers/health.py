from fastapi import APIRouter
from fastapi.responses import JSONResponse
from sqlalchemy import text

from app import __version__
from app.config import get_settings
from app.deps import DbSession

router = APIRouter(tags=["health"])


@router.get("/health")
async def health(session: DbSession) -> JSONResponse:
    try:
        await session.execute(text("SELECT 1"))
        db_ok = True
    except Exception:  # noqa: BLE001 - any db failure means "not ready"
        db_ok = False
    body = {"status": "ok" if db_ok else "degraded", "db": db_ok, "version": __version__}
    return JSONResponse(body, status_code=200 if db_ok else 503)


@router.get("/config")
async def public_config() -> dict[str, bool | str]:
    """Feature flags the frontend needs before login (e.g. hide AI UI when disabled)."""
    return {"aiEnabled": get_settings().ai_enabled, "version": __version__}
