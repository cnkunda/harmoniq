"""Harmoniq API entrypoint — composition only: lifespan, CORS, error handlers, routers.

Feature endpoints live in app/routers/. Keep this file limited to app assembly.
"""

from __future__ import annotations

import os

# Force CPU mode for TensorFlow — the installed CuDNN 9.1.0 is incompatible
# with TF 2.21.0 (compiled with CuDNN 9.3.0), causing "No DNN in stream
# executor" errors on GPU. Set before any TF import.
os.environ.setdefault("CUDA_VISIBLE_DEVICES", "-1")
os.environ.setdefault("TF_CPP_MIN_LOG_LEVEL", "3")
os.environ.setdefault("KERAS_BACKEND", "tensorflow")

import asyncio
import json
import logging
from contextlib import asynccontextmanager
from pathlib import Path

from dotenv import load_dotenv
from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware

from app.routers.analyze import router as analyze_router
from app.routers.coach import router as coach_router
from app.routers.curriculum import router as curriculum_router
from app.routers.discovery import router as discovery_router
from app.routers.export import router as export_router
from app.routers.jam import router as jam_router
from app.routers.mentor import router as mentor_router
from app.routers.mt3 import router as mt3_router
from app.routers.score import router as score_router
from app.routers.session import router as session_router
from app.routers.spotify import router as spotify_router
from app.routers.system import router as system_router
from app.routers.tabs import router as tabs_router
from app.routers.taste import router as taste_router
from app.routers.theory import router as theory_router
from app.routers.ws import router as ws_router

# Load backend/.env so local secrets apply when using uvicorn
_backend_root = Path(__file__).resolve().parents[1]
load_dotenv(_backend_root / ".env")

logger = logging.getLogger("harmoniq.api")
logger.setLevel(logging.INFO)


async def _run_startup_cleanup():
    """Run data cleanup as a background task on startup."""
    skip = os.getenv("HARMONIQ_SKIP_CLEANUP", "").strip() == "1"
    if skip:
        logger.info("Startup cleanup skipped (HARMONIQ_SKIP_CLEANUP=1)")
        return
    try:
        from scripts.cleanup_data import run_cleanup

        backend_root = Path(__file__).resolve().parents[1]
        data_dir = backend_root / "data"
        retention_raw = os.getenv("HARMONIQ_CLEANUP_RETENTION_DAYS", "7").strip()
        retention = max(1, int(retention_raw)) if retention_raw else 7
        logger.info("Startup cleanup (retention=%d days, data=%s)", retention, data_dir)
        result = run_cleanup(data_dir, backend_root, retention, dry_run=False)
        if result["total_failed"] > 0:
            logger.warning("Startup cleanup completed with %d error(s)", result["total_failed"])
    except Exception:
        logger.exception("Startup cleanup failed")


@asynccontextmanager
async def lifespan(application: FastAPI):
    """Run startup cleanup and yield."""
    asyncio.create_task(_run_startup_cleanup())

    # Initialize database connection
    try:
        from app.db import init_db as _init_db
        await asyncio.to_thread(_init_db)
        logger.info("Database initialized")
    except Exception:
        logger.warning("Database not available — running without persistence", exc_info=True)

    # Load existing jobs from database (survives restarts)
    try:
        from app.jobs import jobs, load_jobs_from_db
        loaded = load_jobs_from_db()
        if loaded > 0:
            logger.info("Loaded %d jobs from database", loaded)
    except Exception:
        logger.exception("Failed to load jobs from database on startup")

    # Commit 110: reload completed/failed jobs from disk (fallback for legacy)
    try:
        from app.jobs import load_jobs_from_disk as _load_from_disk
        disk_loaded = _load_from_disk()
        if disk_loaded > 0:
            logger.info("Loaded %d legacy jobs from disk", disk_loaded)
    except Exception:
        logger.exception("Failed to load jobs from disk on startup")

    # Commit A1.1: warm-start MT3 model server on boot (non-blocking if unavailable)
    if os.getenv("HARMONIQ_SKIP_MT3", "").strip() == "1":
        logger.info("MT3 warm-start skipped (HARMONIQ_SKIP_MT3=1)")
    else:
        try:
            from app.mt3.model_server import Mt3ModelServer

            mt3_server = Mt3ModelServer()
            mt3_loaded = await asyncio.to_thread(mt3_server.warm_start)
            if mt3_loaded:
                logger.info("MT3 model warm-started successfully")
            else:
                load_err = mt3_server.load_error()
                logger.info(
                    "MT3 model not loaded at startup%s — will use CRNN fallback",
                    f" ({load_err})" if load_err else "",
                )
        except Exception:
            logger.exception("Failed to warm-start MT3 model — will use CRNN fallback")
    yield


app = FastAPI(
    title="Harmoniq API",
    description="Local analysis backend for Harmoniq (in-memory job runner; real pipeline later).",
    version="0.2.0",
    lifespan=lifespan,
)


def _cors_allow_origins() -> list[str]:
    defaults = [
        "http://localhost:8081",
        "http://127.0.0.1:8081",
        "http://localhost:19006",
        "http://127.0.0.1:19006",
    ]
    raw = os.getenv("HARMONIQ_CORS_ORIGINS", "").strip()
    if not raw:
        return defaults
    extra = [o.strip() for o in raw.split(",") if o.strip()]
    seen: set[str] = set()
    out: list[str] = []
    for o in defaults + extra:
        if o not in seen:
            seen.add(o)
            out.append(o)
    return out


app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_allow_origins(),
    # Expo / Metro may use any port — without this, OPTIONS preflight returns 400.
    allow_origin_regex=r"^https?://(localhost|127\.0\.0\.1)(:\d+)?$",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ---------------------------------------------------------------------------
# Centralized error handler
# ---------------------------------------------------------------------------

class HarmoniqAPIError(Exception):
    """Base for known API errors that map to a specific HTTP status."""
    def __init__(self, detail: str, status_code: int = 400):
        self.detail = detail
        self.status_code = status_code
        super().__init__(detail)


@app.exception_handler(HarmoniqAPIError)
async def harmoniq_api_error_handler(request: Request, exc: HarmoniqAPIError) -> Response:
    return Response(status_code=exc.status_code, content=json.dumps({"detail": exc.detail}), media_type="application/json")


@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception) -> Response:
    logger.exception("Unhandled exception on %s %s", request.method, request.url.path)
    return Response(status_code=500, content=json.dumps({"detail": "Internal server error."}), media_type="application/json")


# ---------------------------------------------------------------------------
# Feature routers
# ---------------------------------------------------------------------------

app.include_router(analyze_router)
app.include_router(export_router)
app.include_router(discovery_router)
app.include_router(taste_router)
app.include_router(curriculum_router)
app.include_router(mt3_router)
app.include_router(mentor_router)
app.include_router(ws_router)
app.include_router(system_router)
app.include_router(theory_router)
app.include_router(spotify_router)
app.include_router(tabs_router)
app.include_router(score_router)
app.include_router(coach_router)
app.include_router(jam_router)
app.include_router(session_router)
