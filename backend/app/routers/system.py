"""System router — health, Prometheus metrics, and job artifact file serving."""

from __future__ import annotations

import logging
from pathlib import Path

from fastapi import APIRouter, HTTPException, Query, Response
from fastapi.responses import FileResponse

logger = logging.getLogger("harmoniq.api.system")

router = APIRouter()


def _backend_root() -> Path:
    return Path(__file__).resolve().parents[2]


@router.get("/health")
async def health() -> dict[str, str]:
    """Health check with Redis connectivity and active job runtime."""
    health_status = {"status": "ok"}

    # Check Redis if configured
    try:
        from app.job_store import ping
        redis_ok = ping()
        health_status["redis"] = "ok" if redis_ok else "unreachable"
        if not redis_ok:
            health_status["status"] = "degraded"
    except Exception:
        health_status["redis"] = "unavailable"
        health_status["status"] = "degraded"

    from app.jobs import get_job_runtime

    job_runtime, fallback_reason = get_job_runtime()
    health_status["job_runtime"] = job_runtime
    health_status["job_runtime_fallback"] = fallback_reason or ""
    if job_runtime != "celery":
        health_status["status"] = "degraded"

    return health_status


@router.get(
    "/metrics",
    tags=["Observability"],
    summary="GET /metrics — Prometheus metrics endpoint",
)
def metrics():
    from app.metrics import metrics_response

    # Update Redis health gauge
    try:
        from app.metrics import redis_healthy as redis_gauge
        from app.job_store import ping
        redis_gauge.set(1 if ping() else 0)
    except Exception:
        logger.debug("redis health gauge update failed", exc_info=True)

    # Update queue / DLQ / GPU gauges (Commit 170)
    try:
        from app.metrics import update_queue_metrics, update_gpu_metrics

        update_queue_metrics()
        update_gpu_metrics()
    except Exception:
        logger.debug("queue/gpu gauge update failed", exc_info=True)

    # Update in-progress gauge from in-memory jobs
    try:
        from app.jobs import jobs as _jobs
        from app.metrics import jobs_in_progress as _jip

        _jip.set(sum(1 for j in _jobs.values() if getattr(j, "status", None) == "processing"))
    except Exception:
        logger.debug("jobs_in_progress gauge update failed", exc_info=True)

    # Include circuit breaker metrics
    body = metrics_response()
    return Response(content=body, media_type="text/plain")


@router.get(
    "/lesson-file",
    tags=["Artifacts"],
    summary="Serve a lesson stem or other job-relative audio file",
)
async def lesson_file(
    rel: str = Query(..., description="Path relative to backend root, e.g. data/jobs/…/stems/guitar.wav"),
) -> FileResponse:
    backend_root = _backend_root().resolve()
    rel_norm = rel.replace("\\", "/").lstrip("/")
    if not rel_norm or ".." in Path(rel_norm).parts:
        raise HTTPException(status_code=400, detail="Invalid rel path")
    candidate = (backend_root / rel_norm).resolve()
    if not str(candidate).startswith(str(backend_root)):
        raise HTTPException(status_code=403, detail="Path escapes backend root")
    if not candidate.is_file():
        raise HTTPException(status_code=404, detail="File not found")
    suffix = candidate.suffix.lower()
    media = "audio/wav" if suffix == ".wav" else "application/octet-stream"
    return FileResponse(candidate, media_type=media, filename=candidate.name)
