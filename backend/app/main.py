from fastapi import APIRouter, FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import get_settings
from app.errors import install_error_handlers
from app.logging_config import configure_logging, log_requests
from app.routers import (
    ai,
    attachments,
    auth,
    folders,
    health,
    io,
    maps,
    search,
    share,
    sheets,
    templates,
    versions,
)


def create_app() -> FastAPI:
    settings = get_settings()
    configure_logging(settings.log_level)

    app = FastAPI(
        title="MindForge API",
        version="0.1.0",
        docs_url="/api/docs",
        redoc_url=None,
        openapi_url="/api/openapi.json",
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
    app.include_router(api)
    return app


app = create_app()
