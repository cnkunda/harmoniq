"""Score router — recorded-take scoring."""

from __future__ import annotations

from fastapi import APIRouter, HTTPException

from app.schemas import ScoreRequest, ScoreResult

router = APIRouter()


@router.post(
    "/score",
    response_model=ScoreResult,
    tags=["Score"],
    summary="POST /score",
)
async def score(payload: ScoreRequest) -> ScoreResult:
    try:
        from app.score import score_recording
        return score_recording(payload)
    except ModuleNotFoundError as exc:
        raise HTTPException(status_code=503, detail=f"Score pipeline dependency missing: {exc.name}") from exc
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
