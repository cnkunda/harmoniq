"""Theory router — plain-language chord rationale."""

from __future__ import annotations

from fastapi import APIRouter

from app.coach import generate_theory_annotation
from app.schemas import TheoryAnnotationRequest, TheoryAnnotationResponse

router = APIRouter()


@router.post(
    "/theory/annotation",
    response_model=TheoryAnnotationResponse,
    tags=["Theory"],
    summary="POST /theory/annotation — plain-language theory rationale for a chord",
    responses={422: {"description": "Invalid payload"}},
)
async def theory_annotation(req: TheoryAnnotationRequest) -> TheoryAnnotationResponse:
    rationale = generate_theory_annotation(key=req.key, chord=req.chord, chord_function=req.chord_function)
    return TheoryAnnotationResponse(rationale=rationale)
