import asyncio
import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager, suppress
from datetime import UTC, datetime

from fastapi import APIRouter, FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app import __version__
from app.config import get_settings
from app.db import SessionLocal
from app.errors import install_error_handlers
from app.logging_config import configure_logging, log_requests
from app.routers import (
    admin,
    ai,
    attachments,
    auth,
    calendar,
    capture,
    changes,
    folders,
    health,
    io,
    links,
    live,
    maps,
    members,
    notifications,
    passkeys,
    search,
    share,
    sheets,
    tasks,
    teams,
    templates,
    two_step,
    versions,
)
from app.services.attachment_index import index_missing
from app.services.reminders import send_due_reminders
from app.services.upload_cleanup import delete_unused_uploads
from app.storage import get_storage

CLEANUP_EVERY_SECONDS = 24 * 3600
CLEANUP_FIRST_DELAY_SECONDS = 60


async def _cleanup_loop() -> None:
    """Delete unused uploads shortly after start, then once a day."""
    await asyncio.sleep(CLEANUP_FIRST_DELAY_SECONDS)
    while True:
        try:
            async with SessionLocal() as session:
                await delete_unused_uploads(session, get_storage())
        except Exception:
            logging.getLogger("app.cleanup").exception("Upload cleanup failed")
        await asyncio.sleep(CLEANUP_EVERY_SECONDS)


REMINDERS_EVERY_SECONDS = 3600
REMINDERS_FIRST_DELAY_SECONDS = 30


async def _reminder_loop() -> None:
    """Task due-date reminders: shortly after start, then every hour (each is sent once)."""
    await asyncio.sleep(REMINDERS_FIRST_DELAY_SECONDS)
    while True:
        try:
            async with SessionLocal() as session:
                await send_due_reminders(session, datetime.now(UTC).date())
        except Exception:
            logging.getLogger("app.reminders").exception("Task reminders failed")
        await asyncio.sleep(REMINDERS_EVERY_SECONDS)


INDEX_EVERY_SECONDS = 3600
INDEX_FIRST_DELAY_SECONDS = 10


async def _index_loop() -> None:
    """Make older attachments searchable, and any whose reading was interrupted by a restart."""
    await asyncio.sleep(INDEX_FIRST_DELAY_SECONDS)
    while True:
        try:
            await index_missing(get_storage())
        except Exception:
            logging.getLogger("app.attachment_index").exception("Attachment indexing failed")
        await asyncio.sleep(INDEX_EVERY_SECONDS)


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    tasks = [asyncio.create_task(loop()) for loop in (_cleanup_loop, _reminder_loop, _index_loop)]
    try:
        yield
    finally:
        for task in tasks:
            task.cancel()
        for task in tasks:
            with suppress(asyncio.CancelledError):
                await task


def create_app() -> FastAPI:
    settings = get_settings()
    configure_logging(settings.log_level)

    app = FastAPI(
        title="MindForge API",
        version=__version__,
        docs_url="/api/docs",
        redoc_url=None,
        openapi_url="/api/openapi.json",
        lifespan=lifespan,
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    app.middleware("http")(log_requests)
    install_error_handlers(app)

    api = APIRouter(prefix="/api")
    api.include_router(health.router)
    api.include_router(auth.router)
    api.include_router(two_step.router)
    api.include_router(passkeys.router)
    api.include_router(maps.router)
    api.include_router(sheets.router)
    api.include_router(attachments.router)
    api.include_router(folders.router)
    api.include_router(versions.router)
    api.include_router(templates.router)
    api.include_router(search.router)
    api.include_router(io.router)
    api.include_router(share.router)
    api.include_router(ai.router)
    api.include_router(capture.router)
    api.include_router(links.router)
    api.include_router(live.router)
    api.include_router(members.router)
    api.include_router(tasks.router)
    api.include_router(notifications.router)
    api.include_router(teams.router)
    api.include_router(changes.router)
    api.include_router(calendar.router)
    api.include_router(admin.router)
    app.include_router(api)
    return app


app = create_app()
