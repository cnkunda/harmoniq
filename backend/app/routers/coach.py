"""Coach router — onboarding placement and quick per-beat feedback."""

from __future__ import annotations

from fastapi import APIRouter

from app.coach import generate_onboarding_placement_summary, generate_quick_feedback
from app.schemas import (
    OnboardingPlacementRequest,
    OnboardingPlacementResponse,
    QuickFeedbackRequest,
    QuickFeedbackResponse,
)

router = APIRouter()


@router.post(
    "/onboarding-placement",
    response_model=OnboardingPlacementResponse,
    tags=["Onboarding"],
    summary="POST /onboarding-placement — placement baseline coach paragraph",
)
async def onboarding_placement(payload: OnboardingPlacementRequest) -> OnboardingPlacementResponse:
    coach = generate_onboarding_placement_summary(
        pitch_avg=payload.pitch_avg, phrasing_avg=payload.phrasing_avg,
        timing_avg=payload.timing_avg, bend_error_cents_avg=payload.bend_error_cents_avg,
    )
    note: str | None = None
    if payload.placement_confidence == "low":
        note = "Some placement samples had lower reliability, so this baseline will tighten after a few normal sessions."
    elif payload.reliability_flags:
        note = "Baseline includes signal-quality guards and may be refined as cleaner phrase captures arrive."
    return OnboardingPlacementResponse(
        coach_paragraph=coach.text,
        coach_source=coach.source,
        confidence_note=note,
    )


@router.post(
    "/quick-feedback",
    response_model=QuickFeedbackResponse,
    tags=["Coach"],
    summary="POST /quick-feedback — Play step per-beat accuracy coach line",
)
async def quick_feedback(payload: QuickFeedbackRequest) -> QuickFeedbackResponse:
    message = generate_quick_feedback([str(x) for x in payload.accuracy_pattern])
    return QuickFeedbackResponse(message=message)
