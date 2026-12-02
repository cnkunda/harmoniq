"""Jam router — backing tracks, jam scoring, and post-jam summary."""

from __future__ import annotations

import asyncio
import base64
import logging
import math
import os
import re
from uuid import uuid4

from fastapi import APIRouter, HTTPException

from app.coach import (
    JAM_SUMMARY_PERSONAS,
    generate_jam_coach_summary,
    generate_jam_summary_fallback,
    generate_jam_summary_with_claude,
)
from app.jam_scoring import compute_jam_grade, fallback_phrase_suggestion
from app.jam_vocabulary import detect_patterns, extract_bundle_metrics
from app.music_generation import BackingRequest, generate_backing
from app.music_generation import jobs as backing_jobs
from app.schemas import (
    JamBackingJobCreateResponse,
    JamBackingJobResponse,
    JamBackingRequest,
    JamBackingResponse,
    JamPhraseFeedback,
    JamScoreRequest,
    JamScoreResult,
    JamSummaryBundle,
    JamSummaryRequest,
    JamSummaryResponse,
)
from app.scoring_constants import RELIABILITY_BANDS, SCORE_CONTRACT_VERSION, clamp01

logger = logging.getLogger("harmoniq.api.jam")

PITCH_CLASS_KEY_RE = re.compile(r"^pc_(C|C#|D|D#|E|F|F#|G|G#|A|A#|B)$")
GENERIC_MAP_KEY_RE = re.compile(r"^[A-Za-z0-9._:#\-/+(). ]{1,64}$")

router = APIRouter()


def _to_jam_backing_response(result) -> JamBackingResponse:
    return JamBackingResponse(
        audio_base64=base64.b64encode(result.wav_bytes).decode("ascii"),
        mime_type="audio/wav",
        format="wav",
        prompt_used=result.prompt_used,
        duration_ms=result.duration_ms,
        provider=result.provider,
        used_fallback=result.used_fallback,
        fallback_reason=result.fallback_reason,
        sample_rate=result.sample_rate,
        key_label=result.key_label,
        key_confidence=result.key_confidence,
        bpm=result.bpm,
        beat_grid=result.beat_grid,
    )


def _backing_request_from_payload(payload: JamBackingRequest) -> BackingRequest:
    return BackingRequest(
        musical_key=payload.musical_key.strip(),
        bpm=payload.bpm,
        style_hint=payload.style_hint,
        weak_areas=tuple(payload.weak_areas),
        chord_progression=tuple(payload.chord_progression),
        duration_secs=payload.duration_secs,
        model=payload.model,
    )


@router.post(
    "/jam/backing",
    response_model=JamBackingResponse,
    tags=["Jam"],
    summary="POST /jam/backing — instrumental practice bed (provider chain)",
)
async def jam_backing(payload: JamBackingRequest) -> JamBackingResponse:
    request = _backing_request_from_payload(payload)
    try:
        result = await generate_backing(request)
    except RuntimeError as exc:
        logger.error("jam_backing failed: %s", exc)
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    logger.info(
        "jam_backing provider=%s used_fallback=%s attempts=%s",
        result.provider,
        result.used_fallback,
        ",".join(result.attempts),
    )
    return _to_jam_backing_response(result)


async def _run_backing_job(job_id: str, request: BackingRequest) -> None:
    backing_jobs.mark_processing(job_id)
    try:
        result = await generate_backing(request)
    except Exception as exc:  # noqa: BLE001 - job errors surface to the poller
        logger.error("jam_backing job %s failed: %s", job_id, exc)
        backing_jobs.fail_job(job_id, str(exc))
        return
    backing_jobs.complete_job(job_id, result)


@router.post(
    "/jam/backing/jobs",
    response_model=JamBackingJobCreateResponse,
    tags=["Jam"],
    summary="POST /jam/backing/jobs — start async backing generation",
)
async def create_jam_backing_job(payload: JamBackingRequest) -> JamBackingJobCreateResponse:
    job_id = str(uuid4())
    backing_jobs.create_job(job_id)
    request = _backing_request_from_payload(payload)
    asyncio.create_task(_run_backing_job(job_id, request))
    return JamBackingJobCreateResponse(job_id=job_id, status="queued")


@router.get(
    "/jam/backing/jobs/{job_id}",
    response_model=JamBackingJobResponse,
    tags=["Jam"],
    summary="GET /jam/backing/jobs/{job_id} — poll async backing generation",
)
async def get_jam_backing_job(job_id: str) -> JamBackingJobResponse:
    job = backing_jobs.get_job(job_id)
    if job is None:
        raise HTTPException(status_code=404, detail=f"Unknown backing job: {job_id}")
    result = _to_jam_backing_response(job.result) if job.status == "complete" and job.result else None
    return JamBackingJobResponse(
        job_id=job.job_id,
        status=job.status,
        result=result,
        error=job.error,
    )


@router.post(
    "/jam-score",
    response_model=JamScoreResult,
    tags=["Jam"],
    summary="POST /jam-score — jam session summary (stub → incremental)",
)
async def jam_score(payload: JamScoreRequest) -> JamScoreResult:
    def _normalize_pitch_class_map(raw: dict[str, float]) -> dict[str, float]:
        clean: dict[str, float] = {}
        for k, v in (raw or {}).items():
            if not isinstance(k, str) or not PITCH_CLASS_KEY_RE.match(k):
                raise HTTPException(status_code=422, detail=f"Invalid pitch-class key: {k!r}")
            n = float(v)
            if not math.isfinite(n) or n < 0:
                raise HTTPException(status_code=422, detail=f"Invalid pitch-class value for {k!r}")
            clean[k] = n
        if not clean:
            return {}
        total = sum(clean.values())
        if total <= 0:
            return {}
        return {k: (val / total) for k, val in clean.items()}

    def _normalize_generic_weight_map(raw: dict[str, float]) -> dict[str, float]:
        clean: dict[str, float] = {}
        for k, v in (raw or {}).items():
            if not isinstance(k, str) or not GENERIC_MAP_KEY_RE.match(k):
                raise HTTPException(status_code=422, detail=f"Invalid position-map key: {k!r}")
            n = float(v)
            if not math.isfinite(n) or n < 0:
                raise HTTPException(status_code=422, detail=f"Invalid position-map value for {k!r}")
            clean[k] = n
        if not clean:
            return {}
        total = sum(clean.values())
        if total <= 0:
            return {}
        return {k: (val / total) for k, val in clean.items()}

    pitch_raw = payload.pitch_class_weight_map or payload.scale_position_map or {}
    pitch_map = _normalize_pitch_class_map(pitch_raw)
    position_map = _normalize_generic_weight_map(payload.position_weight_map or {})
    coach = generate_jam_coach_summary(
        duration_seconds=int(payload.duration_seconds),
        inferred_scale_label=payload.inferred_scale_label,
        pitch_class_weight_map=pitch_map,
    )
    focus_key: str | None = None
    focus_weight: float | None = None
    reliability_tags: list[str] = []
    if int(payload.duration_seconds) >= 10 and pitch_map:
        top = max(pitch_map.items(), key=lambda kv: kv[1])
        focus_key = top[0]
        focus_weight = float(top[1])
    if int(payload.duration_seconds) < 10:
        reliability_tags.append("signal_short_window")
    if len(pitch_map) < 3 and int(payload.duration_seconds) >= 10:
        reliability_tags.append("map_sparse")
    if payload.inference_confidence == "high" and focus_weight is not None and focus_weight >= 0.34:
        reliability_tags.append("high_confidence_scale_match")
    signal_quality = clamp01((len(pitch_map) / 6.0) + (0.25 if int(payload.duration_seconds) >= 10 else 0.0))
    if signal_quality <= RELIABILITY_BANDS.low_max:
        confidence = "low"
    elif signal_quality >= RELIABILITY_BANDS.medium_max and "high_confidence_scale_match" in reliability_tags:
        confidence = "high"
    else:
        confidence = "medium"
    return JamScoreResult(
        coach_summary=coach,
        scale_position_map=pitch_map, pitch_class_weight_map=pitch_map, position_weight_map=position_map,
        inferred_scale_label=payload.inferred_scale_label,
        inference_confidence=payload.inference_confidence,
        focus_pitch_class_key=focus_key, focus_pitch_class_weight=focus_weight,
        reliability_tags=reliability_tags,
        reliability={
            "score_contract_version": SCORE_CONTRACT_VERSION,
            "confidence": confidence,
            "signal_quality": round(signal_quality, 3),
            "reliability_flags": reliability_tags,
        },
    )


def _resolve_persona(player_level: str, explicit_persona: str | None) -> str:
    """Resolve coaching persona from player level or explicit override."""
    if explicit_persona and explicit_persona in JAM_SUMMARY_PERSONAS:
        return explicit_persona
    level_map = {
        "beginner": "learner",
        "intermediate": "intermediate",
        "advanced": "transcriber",
    }
    return level_map.get(player_level, "intermediate")


@router.post(
    "/jam/summary",
    response_model=JamSummaryResponse,
    tags=["Jam"],
    summary="POST /jam/summary — Claude-powered post-jam analysis with vocabulary mapping",
)
async def jam_summary(payload: JamSummaryRequest) -> JamSummaryResponse:
    # Normalize pitch class map
    pitch_map: dict[str, float] = {}
    for k, v in (payload.pitch_class_weight_map or {}).items():
        if isinstance(k, str) and isinstance(v, (int, float)) and v >= 0:
            pitch_map[k] = float(v)
    total = sum(pitch_map.values())
    if total > 0:
        pitch_map = {k: v / total for k, v in pitch_map.items()}

    # Resolve persona
    persona = _resolve_persona(payload.player_level, payload.persona)

    # Extract deterministic metrics from phrases
    metrics = extract_bundle_metrics(
        phrases=payload.phrases,
        pitch_class_weight_map=pitch_map,
        duration_seconds=payload.duration_seconds,
    )

    # Detect vocabulary patterns
    patterns = detect_patterns(payload.phrases)

    # Deterministic grade — computed before the LLM and never overridden by it.
    grade_result = compute_jam_grade(payload.phrases)
    weak_order = sorted(
        range(len(payload.phrases)),
        key=lambda index: (grade_result.phrase_scores[index].score, index),
    )[:5]

    # Build pattern details for Claude prompt
    pattern_details = ""
    if patterns:
        lines = []
        for p in patterns[:5]:
            lines.append(f"  - {p.pattern_type}: {', '.join(p.pitch_classes)} (×{p.occurrence_count}, {p.confidence:.0%} confidence)")
        pattern_details = "\n".join(lines)

    phrase_lines = []
    for index in weak_order:
        phrase = payload.phrases[index]
        intonation = (
            f"{phrase.intonation_cents:.1f} cents"
            if phrase.intonation_cents is not None
            else "unknown"
        )
        phrase_lines.append(
            f"  - index={index} | duration={phrase.duration_ms:.0f}ms | "
            f"nps={phrase.notes_per_second:.2f} | notes={phrase.note_count} | "
            f"variety={phrase.unique_pitch_classes} | span={phrase.midi_span} | "
            f"contour={phrase.contour} | timing={phrase.beat_offset_mean:.0f}ms "
            f"(std {phrase.beat_offset_std:.0f}ms) | intonation={intonation}"
        )
    phrase_table = "\n".join(phrase_lines) if phrase_lines else "none"

    # Try Claude first, fall back to deterministic summary
    api_key = os.getenv("ANTHROPIC_API_KEY", "").strip()
    claude_result = None
    if api_key:
        try:
            claude_result = await asyncio.to_thread(
                generate_jam_summary_with_claude,
                api_key=api_key,
                duration_seconds=payload.duration_seconds,
                inferred_scale_label=payload.inferred_scale_label,
                inference_confidence=payload.inference_confidence,
                track_label=payload.track_label,
                track_key=payload.track_key,
                track_bpm=payload.track_bpm,
                phrase_count=metrics["phrase_count"],
                avg_notes_per_second=metrics["avg_notes_per_second"],
                dominant_contour=metrics["dominant_contour"],
                vocabulary_diversity=metrics["vocabulary_diversity"],
                pitch_class_weight_map=pitch_map,
                vocabulary_pattern_count=len(patterns),
                vocabulary_pattern_details=pattern_details,
                phrase_table=phrase_table,
                player_level=payload.player_level,
                previous_jam_count=payload.previous_jam_count,
                weak_areas=payload.weak_areas,
                persona=persona,
            )
        except Exception:
            logger.exception("Claude jam summary call failed")
            claude_result = None

    # Fallback to deterministic summary
    if claude_result is None:
        claude_result = generate_jam_summary_fallback(
            duration_seconds=payload.duration_seconds,
            inferred_scale_label=payload.inferred_scale_label,
            pitch_class_weight_map=pitch_map,
            phrase_count=metrics["phrase_count"],
            vocabulary_diversity=metrics["vocabulary_diversity"],
            player_level=payload.player_level,
        )

    # Merge LLM suggestions with deterministic fallbacks (weakest first, max 5).
    claude_suggestions: dict[int, str] = {}
    for item in claude_result.get("phrase_feedback", []) if isinstance(claude_result, dict) else []:
        if not isinstance(item, dict):
            continue
        phrase_index = item.get("phrase_index")
        suggestion = item.get("suggestion")
        if isinstance(phrase_index, int) and isinstance(suggestion, str) and suggestion.strip():
            claude_suggestions[phrase_index] = suggestion.strip()

    phrase_feedback: list[JamPhraseFeedback] = []
    for index in weak_order:
        phrase = payload.phrases[index]
        suggestion = claude_suggestions.get(index) or fallback_phrase_suggestion(phrase, index)
        phrase_feedback.append(
            JamPhraseFeedback(
                phrase_index=index,
                chord=payload.inferred_scale_label,
                clarity=round(clamp01(grade_result.phrase_scores[index].score / 100.0), 3),
                intonation_cents=phrase.intonation_cents,
                timing_ms=phrase.beat_offset_mean,
                transition_from=phrase.transition_from,
                transition_gap_ms=phrase.transition_gap_ms,
                suggestion=suggestion,
            )
        )

    coach_strengths = [
        item.strip()
        for item in claude_result.get("coach_strengths", [])
        if isinstance(item, str) and item.strip()
    ][:3]
    coach_focus_areas = [
        item.strip()
        for item in claude_result.get("coach_focus_areas", [])
        if isinstance(item, str) and item.strip()
    ][:3]

    # Build response bundle
    bundle = JamSummaryBundle(
        chord=payload.inferred_scale_label,
        clarity=metrics["clarity"],
        intonation_cents=metrics["intonation_cents"],
        timing_ms=metrics["timing_ms"],
        transition_from=payload.phrases[0].transition_from if payload.phrases else None,
        transition_gap_ms=payload.phrases[0].transition_gap_ms if payload.phrases else 0.0,
        grade=grade_result.grade,
        grade_score=grade_result.grade_score,
        grade_breakdown=grade_result.grade_breakdown,
        phrase_feedback=phrase_feedback,
        weakest_phrase_index=grade_result.weakest_phrase_index,
        phrase_count=metrics["phrase_count"],
        total_notes=metrics["total_notes"],
        avg_notes_per_second=metrics["avg_notes_per_second"],
        dominant_contour=metrics["dominant_contour"],
        pitch_class_distribution=pitch_map,
        vocabulary_patterns=patterns,
        vocabulary_diversity=metrics["vocabulary_diversity"],
        coach_summary=str(claude_result.get("coach_summary", "")).strip(),
        coach_strengths=coach_strengths,
        coach_focus_areas=coach_focus_areas,
        coach_next_step=str(claude_result.get("coach_next_step", "")).strip(),
        persona=persona,
        duration_seconds=payload.duration_seconds,
        inferred_scale_label=payload.inferred_scale_label,
        inference_confidence=payload.inference_confidence,
    )

    return JamSummaryResponse(
        bundle=bundle,
        coach_summary=bundle.coach_summary,
    )
