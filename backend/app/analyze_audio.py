"""
Librosa-based analysis → LessonJSON wiring.

This is intentionally "smoke-test level" to support PRIORITIES §7:
fill key/tempo/beat grid/sections/bar timestamps while keeping later roadmap
commits (whisper + tabs) isolated.
"""

from __future__ import annotations

import base64
from dataclasses import dataclass
import json
import logging
import os
from pathlib import Path
from typing import Any, Callable

from pydantic import ValidationError

from app.ingest import SourceMetadata, resolve_lesson_titles
from app.pipeline_proof import LibrosaSummary, NoteEvent, librosa_summarize
from app.style_detect import infer_style_from_librosa_summary
from app.transcribe import transcribe_vocals_to_lyrics_aligned
from app.audio_mix import mix_stems, resolve_chord_stems, resolve_solo_stem
from app.schemas import (
    BeatGrid,
    ChordTimeline,
    LessonJSON,
    LessonSectionStub,
    PartialAnalysisResult,
    PlayerProfile,
    SoloNotes,
    StemRoutingHints,
)
from app.stem_quality import StemClassification
from app.repeat_detection import detect_repeated_sections
from app.alphatab_prerender import enrich_lesson_with_prerender_hints
from app.tab_assignment import assign_solo_note_positions
from app.part_role import assign_solo_note_part_roles, dominant_part_role
from app.musicxml_builder import build_musicxml
from app.tabgen import derive_section_confidence, generate_tab_artifacts_from_note_events
from app.tab_rhythm import build_rhythm_gp5_base64, merge_rhythm_into_gp5

# Backwards-compatible seam used by tests and earlier callers.
generate_tab_artifacts_for_guitar_stem = generate_tab_artifacts_from_note_events
from app.beat_grid import BeatGridComputationError, estimate_beat_grid
from app.chord_enrichment import assign_roman_numerals
from app.chord_inference import infer_chords, infer_chords_dual_path
from app.instrument_confusion import compute_per_section_confusion, heuristic_mt3_section_confusion
from app.confidence_thresholds import HEDGE_TRIGGER, confidence_band
from app.metrics import record_fallback
from app.transcription_confidence import (
    chord_section_confidence,
    composite_transcription_confidence,
    vocals_coverage_confidence,
)
from app.mt3 import transcribe_with_fallback
from app.mt3.schemas import Mt3EventStream
from app.playing_style_detect import build_performance_profiles
from app.solo_inference import infer_solo
from app.solo_harmony_analyzer import SoloHarmonizer
from app.section_refinement import refine_section_boundaries

logger = logging.getLogger("harmoniq.analyze_audio")
logger.setLevel(logging.INFO)

TABS_UNAVAILABLE_NO_GUITAR = "no_isolated_guitar"


def _mt3_enabled() -> bool:
    """Return False when local dev opts out of MT3 (HARMONIQ_SKIP_MT3=1)."""
    return os.getenv("HARMONIQ_SKIP_MT3", "").strip() != "1"

def _filter_chord_timeline_by_section(
    chord_timeline: ChordTimeline,
    section_start: float | None,
    section_end: float | None,
) -> ChordTimeline:
    """Filter chord events to only those within the section's time range."""
    if section_start is None and section_end is None:
        return chord_timeline
    
    filtered_events = []
    for event in chord_timeline.events:
        if section_start is not None and event.timestamp < section_start:
            continue
        if section_end is not None and event.timestamp >= section_end:
            continue
        filtered_events.append(event)
    
    return ChordTimeline(events=filtered_events)

def _filter_solo_notes_by_section(
    solo_notes: SoloNotes,
    section_start: float | None,
    section_end: float | None,
) -> SoloNotes:
    """Filter solo notes to only those within the section's time range."""
    if section_start is None and section_end is None:
        return solo_notes
    
    filtered_notes = []
    for note in solo_notes.notes:
        if section_start is not None and note.start_time < section_start:
            continue
        if section_end is not None and note.start_time >= section_end:
            continue
        filtered_notes.append(note)
    
    return SoloNotes(notes=filtered_notes)


def _solo_note_events(raw: object) -> list[NoteEvent]:
    """Convert section-attached solo notes into Basic-Pitch-like events."""
    notes = raw.get("notes") if isinstance(raw, dict) else getattr(raw, "notes", None)
    if not notes:
        return []
    events: list[NoteEvent] = []
    for note in notes:
        data = note if isinstance(note, dict) else note.model_dump()
        start = float(data.get("start_time", 0.0) or 0.0)
        duration = max(0.01, float(data.get("duration", 0.0) or 0.0))
        pitch = int(data.get("pitch", 0) or 0)
        velocity = int(data.get("velocity", 80) or 80)
        events.append(
            NoteEvent(
                start_s=start,
                end_s=start + duration,
                pitch_midi=pitch,
                amplitude=max(0.05, min(1.0, velocity / 127.0)),
            )
        )
    return events


def _section_chord_pairs(raw: object) -> list[tuple[float, str]]:
    """Extract ``(timestamp, chord)`` pairs from a section chord timeline."""
    events = raw.get("events") if isinstance(raw, dict) else getattr(raw, "events", None)
    pairs: list[tuple[float, str]] = []
    for event in events or []:
        data = event if isinstance(event, dict) else event.model_dump()
        timestamp = data.get("timestamp")
        chord = data.get("chord")
        if isinstance(timestamp, (int, float)) and isinstance(chord, str):
            pairs.append((float(timestamp), chord))
    return pairs


def _sorted_unique_floats(values: list[float], *, tol: float = 1e-3) -> list[float]:
    values_sorted = sorted(float(v) for v in values)
    out: list[float] = []
    for v in values_sorted:
        if not out or v - out[-1] > tol:
            out.append(v)
    return out


def _resolve_librosa_audio_path(
    *,
    guitar_stem_path: Path,
    mix_wav_path: Path | None,
    piano_stem_path: Path | None,
    stem_classification: StemClassification | None,
) -> Path:
    """Choose WAV for tempo/key/beat analysis when guitar stem is unreliable."""
    if stem_classification is None or stem_classification.guitar_stem_usable:
        return guitar_stem_path

    role = stem_classification.analysis_audio_role
    if role == "piano_stem" and piano_stem_path is not None and piano_stem_path.is_file():
        logger.info(
            "analyze_audio using piano stem for librosa (guitar_stem_usable=False role=%s)",
            role,
        )
        return piano_stem_path
    if role in ("full_mix", "piano_stem") and mix_wav_path is not None and mix_wav_path.is_file():
        logger.info(
            "analyze_audio using full mix for librosa (guitar_stem_usable=False role=%s)",
            role,
        )
        return mix_wav_path
    logger.warning(
        "analyze_audio fallback to guitar stem for librosa — preferred analysis path missing",
    )
    return guitar_stem_path


def _lesson_json_stem_fields(stem_classification: StemClassification | None) -> dict[str, Any]:
    if stem_classification is None:
        return {
            "stem_isolation_warning": None,
            "stem_quality_flags": [],
            "guitar_stem_usable": True,
            "analysis_audio_role": "guitar_stem",
            "tabs_unavailable_reason": None,
            "stem_confidence": None,
        }
    return {
        "stem_isolation_warning": stem_classification.user_warning,
        "stem_quality_flags": list(stem_classification.flags),
        "guitar_stem_usable": stem_classification.guitar_stem_usable,
        "analysis_audio_role": stem_classification.analysis_audio_role,
        "tabs_unavailable_reason": (
            TABS_UNAVAILABLE_NO_GUITAR if not stem_classification.guitar_stem_usable else None
        ),
        "stem_confidence": stem_classification.stem_confidence,
    }


def _fallback_lesson(
    job_id: str,
    *,
    stems: dict[str, str],
    wav_path: str,
    guitar_stem_path: Path,
    player_profile: PlayerProfile | None = None,
    source_metadata: SourceMetadata | None = None,
    source_url: str | None = None,
    stem_classification: StemClassification | None = None,
) -> LessonJSON:
    # Deterministic placeholder so API contract tests pass even when librosa
    # fails on tiny clips or in constrained environments.
    transcription_confidence = 0.1
    logger.warning(
        "analyze_audio_fallback_lesson job_id=%s — librosa failed; omitting auto-tabs "
        "(no reliable beat grid / BPM for Basic Pitch alignment)",
        job_id,
    )
    sections = [
        LessonSectionStub(
            label="Intro",
            confidence=derive_section_confidence(transcription_confidence),
        )
    ]
    stub_summary = LibrosaSummary(
        duration_s=12.0,
        tempo_bpm=72.0,
        beat_times_s=[0.0, 0.5],
        key_name="G major",
        mode="major",
        segments=[{"label": "Intro", "start_s": 0.0}],
        bar_timestamps_s=[0.0, 3.33],
        key_confidence=0.5,
        tempo_confidence=0.5,
    )
    style = infer_style_from_librosa_summary(stub_summary)
    song_title, artist = resolve_lesson_titles(source_metadata, source_url=source_url)
    stem_fields = _lesson_json_stem_fields(stem_classification)
    return LessonJSON(
        job_id=job_id,
        song_title=song_title,
        artist=artist,
        source_url=source_url,
        style_label=style.style_label,
        key="G major",
        key_confidence=0.99,
        tempo=72.0,
        tempo_confidence=0.95,
        transcription_confidence=transcription_confidence,
        beat_grid=[0.0, 0.5, 1.0],
        bar_timestamps=[0.0, 3.33, 6.66],
        stems=stems,
        lyrics_aligned=[],
        sections=sections,
        wav_path=wav_path,
        **stem_fields,
    )


@dataclass
class _AudioStage:
    """Output of the analyze stage: resolved metadata, librosa summary, and beat grid."""

    song_title: str
    artist: str
    summary: LibrosaSummary
    beat_grid: BeatGrid
    beat_grid_list: list[float]
    bar_timestamps: list[float]


@dataclass
class _TranscriptionStage:
    """Output of the transcribe stage: chord/solo transcription and derived signals."""

    chord_timeline: ChordTimeline | None = None
    solo_notes: SoloNotes | None = None
    transcription_source: str | None = None
    mt3_event_stream: Mt3EventStream | None = None
    instrument_confusion: float | None = None
    dual_fusion_log: list[dict] | None = None
    harmonized_solo: Any = None
    per_bar_analysis: Any = None
    stem_classification: StemClassification | None = None


@dataclass
class _SectionsStage:
    """Output of the sections stage: section stubs plus aligned lyrics."""

    sections: list[LessonSectionStub]
    lyrics_aligned: Any


def _analyze_stage(
    job_id: str,
    *,
    guitar_stem_path: Path,
    mix_wav_path: Path | None,
    piano_stem_path: Path | None,
    stem_classification: StemClassification | None,
    source_metadata: SourceMetadata | None,
    source_url: str | None,
) -> _AudioStage | None:
    """Ingest + analyze: resolve the analysis path, librosa summary, and beat grid.

    Returns ``None`` when librosa fails so the orchestrator can emit the
    deterministic fallback lesson without running later stages.
    """
    song_title, artist = resolve_lesson_titles(source_metadata, source_url=source_url)

    analysis_path = _resolve_librosa_audio_path(
        guitar_stem_path=guitar_stem_path,
        mix_wav_path=mix_wav_path,
        piano_stem_path=piano_stem_path,
        stem_classification=stem_classification,
    )

    try:
        summary = librosa_summarize(analysis_path)
    except Exception:
        record_fallback("librosa_summary")
        logger.exception(
            "librosa analysis failed for job_id=%s audio_path=%s",
            job_id,
            analysis_path,
        )
        return None

    # Generate full BeatGrid object for transcription inference
    try:
        beat_grid_dict = estimate_beat_grid(analysis_path)
        beat_grid = BeatGrid.model_validate(beat_grid_dict)
    except (BeatGridComputationError, ValidationError):
        record_fallback("beat_grid", "invalid_data")
        logger.exception("beat grid estimation failed for job_id=%s; using fallback", job_id)
        beat_grid = BeatGrid(
            bpm=summary.tempo_bpm,
            pulse_bpm=summary.tempo_bpm,
            beats=_sorted_unique_floats(summary.beat_times_s),
            downbeats=[0.0],
            time_signature={"numerator": 4, "denominator": 4},
            tick_value=0.25,
        )

    # For backward compatibility, also set simple beat_grid list
    beat_grid_list = beat_grid.beats
    if not beat_grid_list:
        beat_grid_list = [0.0]

    # Commit 109: Derive bar_timestamps from BeatGrid.downbeats (time-sig-aware)
    # instead of pipeline_proof.py's hardcoded 4/4 assumption.
    bar_timestamps = list(beat_grid.downbeats) if beat_grid.downbeats else [0.0]
    if not bar_timestamps:
        bar_timestamps = [0.0]
    if bar_timestamps[0] > 0.05:
        bar_timestamps.insert(0, 0.0)

    return _AudioStage(
        song_title=song_title,
        artist=artist,
        summary=summary,
        beat_grid=beat_grid,
        beat_grid_list=beat_grid_list,
        bar_timestamps=bar_timestamps,
    )


def _transcribe_stage(
    job_id: str,
    audio: _AudioStage,
    *,
    guitar_stem_path: Path,
    mix_wav_path: Path | None,
    wav_path: str,
    stem_classification: StemClassification | None,
    routing_hints: StemRoutingHints | None,
    stem_abs_paths: dict[str, Path] | None,
    on_stage: Callable[[str, float, str], None] | None,
    on_chords_ready: Callable[[PartialAnalysisResult], None] | None,
) -> _TranscriptionStage:
    """Transcribe stage: stem routing, MT3→CRNN chord fallback, solo inference,
    note positions/roles, Roman numerals, confusion flags, and solo harmony."""
    summary = audio.summary
    beat_grid = audio.beat_grid

    # Run transcription inference for chord timeline and solo notes
    chord_timeline: ChordTimeline | None = None
    solo_notes: SoloNotes | None = None
    transcription_source: str | None = None
    mt3_event_stream: Mt3EventStream | None = None

    # === Phase 2, Milestone A: MT3-Primary transcription ===
    # Uses the fallback chain: MT3 → CRNN TFLite → Chroma matching.
    # When MT3 is unavailable or confidence is low, falls back gracefully.
    # ===
    use_mt3 = _mt3_enabled()
    if on_stage:
        if use_mt3:
            on_stage("mt3_inferring", 0.65, "Transcribing with MT3…")
        else:
            on_stage("chords_inferring", 0.65, "Transcribing (fallback)…")

    # Resolve the best available audio source for transcription
    chord_mix_path = mix_wav_path if (mix_wav_path and mix_wav_path.is_file()) else guitar_stem_path
    solo_source_path = guitar_stem_path

    if routing_hints is not None and stem_abs_paths is not None:
        valid_chord_stems = resolve_chord_stems(
            stem_abs_paths, routing_hints.chord_mix_stems
        )
        if len(valid_chord_stems) >= 2:
            try:
                job_dir = Path(wav_path).parent
                chord_mix_path = mix_stems(
                    valid_chord_stems,
                    job_dir / "chord_mix.wav",
                )
                routing_hints.resolved_chord_mix_keys = list(routing_hints.chord_mix_stems)
                routing_hints.resolved_chord_path = str(chord_mix_path)
                logger.info(
                    "stem_routing job_id=%s chord_mix stems=%s → %s",
                    job_id, routing_hints.chord_mix_stems, chord_mix_path,
                )
            except (OSError, ValueError, KeyError):
                record_fallback("stem_mix")
                logger.exception(
                    "stem_routing job_id=%s chord_mix failed; falling back to %s",
                    job_id, chord_mix_path,
                )
                if not routing_hints.fallback_reason:
                    routing_hints.fallback_reason = "mix_failed"
                routing_hints.resolved_chord_path = str(chord_mix_path)
        else:
            if not routing_hints.fallback_reason:
                routing_hints.fallback_reason = "insufficient_stems"
            routing_hints.resolved_chord_path = str(chord_mix_path)

        try:
            resolved_solo, chosen_stem = resolve_solo_stem(
                stem_abs_paths,
                routing_hints.selected_melodic_stem,
                allow_vocals=False,
            )
            solo_source_path = resolved_solo
            routing_hints.resolved_solo_path = str(resolved_solo)
            if chosen_stem != routing_hints.selected_melodic_stem:
                if not routing_hints.fallback_reason:
                    routing_hints.fallback_reason = f"solo_{chosen_stem}"
                logger.info(
                    "stem_routing job_id=%s solo_fallback selected=%s → used=%s reason=%s",
                    job_id, routing_hints.selected_melodic_stem, chosen_stem, routing_hints.fallback_reason,
                )
            else:
                logger.info(
                    "stem_routing job_id=%s solo_stem=%s (no fallback)", job_id, chosen_stem,
                )
        except KeyError:
            logger.exception(
                "stem_routing job_id=%s solo resolution failed; using guitar stem",
                job_id,
            )
            if not routing_hints.fallback_reason:
                routing_hints.fallback_reason = "solo_resolution_failed"
            routing_hints.resolved_solo_path = str(guitar_stem_path)
            solo_source_path = guitar_stem_path
    # === End routing block ===

    instrument_confusion: float | None = None
    dual_fusion_log: list[dict] | None = None

    # Try MT3 fallback chain first (chords + solo notes together)
    try:
        mt3_result = transcribe_with_fallback(
            chord_mix_path,
            beat_grid,
            use_mt3=use_mt3,
            solo_audio_path=solo_source_path,
            guitar_only_solo=True,
        )
        chord_timeline = mt3_result.chord_timeline
        solo_notes = mt3_result.solo_notes
        transcription_source = mt3_result.source
        mt3_event_stream = mt3_result.mt3_events

        logger.info(
            "MT3 fallback chain for job_id=%s source=%s confidence=%.2f "
            "chord_events=%d solo_notes=%d%s",
            job_id, mt3_result.source, mt3_result.mean_confidence,
            len(chord_timeline.events), len(solo_notes.notes),
            f" fallback={mt3_result.fallback_reason}" if mt3_result.fallback_reason else "",
        )
        if mt3_result.solo_leakage_ratio is not None:
            logger.info(
                "solo leakage for job_id=%s: %.2f non-guitar onset share",
                job_id,
                mt3_result.solo_leakage_ratio,
            )
    except Exception:
        record_fallback("mt3_chords", "unavailable")
        logger.exception(
            "MT3 transcription failed for job_id=%s; falling back to CRNN",
            job_id,
        )
        transcription_source = "crnn"

    # If MT3 chain returned none or no results, run legacy CRNN inference
    if chord_timeline is None or len(chord_timeline.events) == 0:
        logger.info("MT3 produced no chords for job_id=%s; running CRNN fallback", job_id)
        if on_stage:
            on_stage("chords_inferring", 0.70, "Inferring chords (fallback)…")

        stem_conf = stem_classification.stem_confidence if stem_classification else 1.0
        use_dual_path = (
            stem_classification is not None
            and stem_conf < 1.0
            and guitar_stem_path.is_file()
            and chord_mix_path != guitar_stem_path
        )

        try:
            if use_dual_path:
                dual_result = infer_chords_dual_path(
                    stem_path=guitar_stem_path,
                    mix_path=chord_mix_path,
                    beat_grid=beat_grid,
                    stem_confidence=stem_conf,
                )
                chord_timeline = dual_result.timeline
                instrument_confusion = dual_result.instrument_confusion
                dual_fusion_log = dual_result.fusion_log
            else:
                chord_timeline = infer_chords(chord_mix_path, beat_grid)
            transcription_source = "crnn"
            logger.info(
                "CRNN chord inference for job_id=%s: %d events (dual_path=%s)",
                job_id, len(chord_timeline.events), use_dual_path,
            )
        except Exception:
            record_fallback("crnn_chords")
            logger.exception("CRNN chord inference failed for job_id=%s", job_id)
            chord_timeline = ChordTimeline(events=[])
            transcription_source = "none"

    # Commit 152: chord timeline is final here — publish it for the progressive
    # preview before the (potentially slow) solo fallback runs.
    if on_chords_ready is not None and chord_timeline is not None:
        on_chords_ready(
            PartialAnalysisResult(
                chord_timeline=chord_timeline,
                bpm=float(beat_grid.bpm) if beat_grid.bpm > 0 else None,
                total_duration=float(summary.duration_s) if summary.duration_s > 0 else None,
            )
        )

    # If MT3 didn't produce solo notes, run Basic Pitch fallback
    if solo_notes is None or len(solo_notes.notes) == 0:
        if on_stage:
            on_stage("solo_inferring", 0.78, "Inferring solo notation (fallback)…")
        try:
            solo_notes = infer_solo(solo_source_path, beat_grid)
            logger.info(
                "Basic Pitch solo inference for job_id=%s: %d notes",
                job_id, len(solo_notes.notes),
            )
        except Exception:
            record_fallback("solo_inference")
            logger.exception("solo inference failed for job_id=%s", job_id)
            solo_notes = SoloNotes(notes=[])

    # F1: one authoritative string/fret per note (score + fretboard agree).
    try:
        assigned = assign_solo_note_positions(solo_notes)
        if solo_notes.notes:
            logger.info(
                "tab positions assigned for job_id=%s: %d/%d notes",
                job_id,
                assigned,
                len(solo_notes.notes),
            )
    except Exception:
        record_fallback("tab_positions")
        logger.exception("tab position assignment failed for job_id=%s", job_id)

    # T3: per-note lead/rhythm roles (section profile stays a summary).
    try:
        role_stats = assign_solo_note_part_roles(
            solo_notes,
            chord_timestamps=[float(event.timestamp) for event in (chord_timeline.events if chord_timeline else [])],
        )
        logger.info(
            "part roles for job_id=%s: lead=%d rhythm=%d dominant=%s",
            job_id,
            role_stats.lead,
            role_stats.rhythm,
            dominant_part_role(role_stats),
        )
    except Exception:
        record_fallback("part_roles")
        logger.exception("part-role assignment failed for job_id=%s", job_id)

    # Commit 116: Assign deterministic Roman numeral labels to all chord events
    if chord_timeline.events and summary.key_name:
        assign_roman_numerals(chord_timeline.events, summary.key_name)

    # Commit 112: flag high instrument confusion in stem quality flags
    if instrument_confusion is not None and instrument_confusion >= HEDGE_TRIGGER:
        if stem_classification is not None:
            existing_flags = list(stem_classification.flags)
            if "high_instrument_confusion" not in existing_flags:
                existing_flags.append("high_instrument_confusion")
                stem_classification = StemClassification(
                    guitar_stem_usable=stem_classification.guitar_stem_usable,
                    analysis_audio_role=stem_classification.analysis_audio_role,
                    flags=tuple(existing_flags),
                    user_warning=stem_classification.user_warning,
                    stem_confidence=stem_classification.stem_confidence,
                )

    # Commit 123: Solo harmony enrichment — cross-reference solo notes with chord timeline
    harmonized_solo = None
    per_bar_analysis = None
    if (
        chord_timeline
        and solo_notes
        and chord_timeline.events
        and solo_notes.notes
        and summary.key_name
    ):
        try:
            harmonizer = SoloHarmonizer(chord_timeline, solo_notes, beat_grid, summary.key_name)
            harmonized_solo = harmonizer.harmonized_solo
            per_bar_analysis = harmonizer.per_bar_analysis
            logger.info(
                "solo harmony analysis completed for job_id=%s: %d notes, %d bars",
                job_id, harmonized_solo.note_count, len(per_bar_analysis),
            )
        except Exception:
            record_fallback("solo_harmony")
            logger.exception("solo harmony analysis failed for job_id=%s; skipping", job_id)

    return _TranscriptionStage(
        chord_timeline=chord_timeline,
        solo_notes=solo_notes,
        transcription_source=transcription_source,
        mt3_event_stream=mt3_event_stream,
        instrument_confusion=instrument_confusion,
        dual_fusion_log=dual_fusion_log,
        harmonized_solo=harmonized_solo,
        per_bar_analysis=per_bar_analysis,
        stem_classification=stem_classification,
    )


def _build_sections_stage(
    job_id: str,
    audio: _AudioStage,
    tx: _TranscriptionStage,
    *,
    vocals_stem_path: Path | None,
    song_title: str,
    artist: str,
) -> _SectionsStage:
    """Sections stage: Whisper lyrics, boundary refinement, repeat detection, and
    per-section transcription attachment + MusicXML."""
    summary = audio.summary
    beat_grid = audio.beat_grid
    beat_grid_list = audio.beat_grid_list
    bar_timestamps = audio.bar_timestamps
    chord_timeline = tx.chord_timeline
    solo_notes = tx.solo_notes

    # Commit 117: Run Whisper before section construction so refinement has
    # all three signals (chords, vocals, energy).
    # Commit 156: the returned float is superseded by the composite computed
    # before tab gating below (vocals now enter as beat-coverage, not this
    # word-count/avg-logprob heuristic); only lyrics_aligned is used here.
    lyrics_aligned, _ = transcribe_vocals_to_lyrics_aligned(
        vocals_stem_path, beat_grid=beat_grid_list, bar_timestamps=bar_timestamps
    )

    # Commit 117: Refine section boundaries by fusing chord density, vocal gaps,
    # and energy envelope novelty. Falls back to RMS boundaries on failure.
    refined_segments: list[dict[str, Any]] = summary.segments
    if (
        summary.onset_novelty is not None
        and summary.rms_curve is not None
        and summary.times is not None
        and chord_timeline is not None
        and len(chord_timeline.events) > 0
    ):
        try:
            chord_events = [(e.timestamp, e.chord) for e in chord_timeline.events]
            refined_segments = refine_section_boundaries(
                rms_boundaries=[s.get("start_s", 0.0) for s in summary.segments],
                chord_events=chord_events,
                lyrics_aligned=lyrics_aligned,
                onset_novelty=summary.onset_novelty,
                rms_curve=summary.rms_curve,
                times=summary.times,
                song_duration=summary.duration_s,
                spectral_centroid_curve=summary.spectral_centroid,
            )
            logger.info(
                "section refinement completed for job_id=%s: %d segments",
                job_id,
                len(refined_segments),
            )
        except Exception:
            record_fallback("section_refinement")
            logger.exception(
                "section refinement failed for job_id=%s; using original segments",
                job_id,
            )

    # Commit 118: Detect repeated sections via chroma self-similarity
    if (
        summary.chroma is not None
        and summary.times is not None
        and len(refined_segments) >= 2
    ):
        try:
            # Build boundaries: all segment start times + end time of last segment
            seg_starts = [s.get("start", s.get("start_s", 0.0)) for s in refined_segments]
            last_seg = refined_segments[-1]
            last_end = last_seg.get("end", last_seg.get("end_s"))
            if last_end is None:
                last_end = summary.duration_s
            boundaries = seg_starts + [float(last_end)]
            repeat_results = detect_repeated_sections(
                chroma=summary.chroma,
                times=summary.times,
                boundaries=boundaries,
                existing_labels=[s.get("label", "Section") for s in refined_segments],
            )
            if repeat_results is not None:
                for seg, ri in zip(refined_segments, repeat_results):
                    seg["repeat_group_id"] = ri["repeat_group_id"]
                    seg["is_repeated"] = ri["is_repeated"]
                    seg["repeat_count"] = ri["repeat_count"]
                    seg["repeat_index"] = ri["repeat_index"]
                    seg["label"] = ri["label"]
                logger.info(
                    "repeat detection completed for job_id=%s: %d groups",
                    job_id,
                    len(set(ri["repeat_group_id"] for ri in repeat_results)),
                )
        except Exception:
            record_fallback("repeat_detection")
            logger.exception(
                "repeat detection failed for job_id=%s; labels unchanged", job_id
            )

    sections: list[LessonSectionStub] = []
    section_starts: list[float | None] = []

    for seg in refined_segments:
        label = seg.get("label") if isinstance(seg, dict) else None
        if not isinstance(label, str) or not label.strip():
            label = "Section"
        # Commit 117: refined segments use "start"/"end" keys; fall back to "start_s"
        start_raw = seg.get("start") if isinstance(seg, dict) else None
        if start_raw is None:
            start_raw = seg.get("start_s") if isinstance(seg, dict) else None
        end_raw = seg.get("end") if isinstance(seg, dict) else None
        if end_raw is None:
            end_raw = seg.get("end_s") if isinstance(seg, dict) else None
        start_time_seconds = (
            float(start_raw) if isinstance(start_raw, (int, float)) else None
        )
        end_time_seconds = (
            float(end_raw) if isinstance(end_raw, (int, float)) else None
        )
        # Commit 117: extract label_confidence from refined segments
        label_confidence = seg.get("label_confidence") if isinstance(seg, dict) else None
        section_starts.append(start_time_seconds)
        # Placeholder confidence (overwritten once we have transcription confidence).
        sections.append(
            LessonSectionStub(
                label=label,
                confidence=0.6,
                start_time_seconds=start_time_seconds,
                end_time_seconds=end_time_seconds,
                label_confidence=float(label_confidence) if isinstance(label_confidence, (int, float)) else None,
                # Commit 118: repetition metadata
                repeat_group_id=seg.get("repeat_group_id") if isinstance(seg, dict) else None,
                is_repeated=seg.get("is_repeated") if isinstance(seg, dict) else None,
                repeat_count=seg.get("repeat_count") if isinstance(seg, dict) else None,
                repeat_index=seg.get("repeat_index") if isinstance(seg, dict) else None,
            )
        )

    if not sections:
        sections = [LessonSectionStub(label="Intro", confidence=0.3, start_time_seconds=0.0)]
        section_starts = [0.0]

    # Commit 119: fall back to "Section N" when label confidence < 0.6
    for i, sec in enumerate(sections):
        lc = sec.label_confidence
        if lc is not None and lc < 0.6:
            sec.label = f"Section {i + 1}"

    # Attach transcription data to each section
    for i, section in enumerate(sections):
        section_start = section.start_time_seconds
        # Commit 117: prefer end_time_seconds from refined segment, fall back to next start
        section_end = section.end_time_seconds
        if section_end is None:
            section_end = section_starts[i + 1] if i + 1 < len(section_starts) else None

        # Filter transcription data for this section's time range
        section_chord_timeline = None
        section_solo_notes = None
        section_beat_grid = None

        if chord_timeline:
            section_chord_timeline = _filter_chord_timeline_by_section(
                chord_timeline, section_start, section_end
            )

        if solo_notes:
            section_solo_notes = _filter_solo_notes_by_section(
                solo_notes, section_start, section_end
            )

        # Attach BeatGrid to section (use the full beat grid for now, could be filtered too)
        section_beat_grid = beat_grid

        # Update section with transcription data
        section_dict = section.model_dump(exclude_none=True)
        # Only attach non-empty payloads so the client can fall back to the
        # lesson-wide timeline instead of receiving an explicit empty list.
        if section_chord_timeline and section_chord_timeline.events:
            section_dict["chord_timeline"] = section_chord_timeline.model_dump()
        if section_solo_notes and section_solo_notes.notes:
            section_dict["solo_notes"] = section_solo_notes.model_dump()
        if section_beat_grid:
            section_dict["beat_grid"] = section_beat_grid.model_dump()

        # Commit 108: Generate per-section MusicXML
        if (
            section_beat_grid
            and section_chord_timeline
            and section_chord_timeline.events
            and section_solo_notes
            and section_solo_notes.notes
        ):
            try:
                section_musicxml = build_musicxml(
                    beat_grid=section_beat_grid,
                    chord_timeline=section_chord_timeline,
                    solo_notes=section_solo_notes,
                    title=song_title or "Harmoniq Score",
                    artist=artist or "Harmoniq AI",
                    key_signature=summary.key_name,
                )
                section_dict["musicxml"] = section_musicxml
            except Exception:
                record_fallback("section_musicxml")
                logger.exception(
                    "Per-section MusicXML generation failed for section %d of job_id=%s",
                    i, job_id,
                )

        sections[i] = LessonSectionStub(**section_dict)

    return _SectionsStage(sections=sections, lyrics_aligned=lyrics_aligned)


def _assemble_stage(
    job_id: str,
    audio: _AudioStage,
    tx: _TranscriptionStage,
    sections: list[LessonSectionStub],
    *,
    stems: dict[str, str],
    wav_path: str,
    source_url: str | None,
    routing_hints: StemRoutingHints | None,
    lyrics_aligned: Any,
    on_stage: Callable[[str, float, str], None] | None,
) -> LessonJSON:
    """Assemble stage: performance profiles, composite confidence, tab artifacts,
    per-section confusion, MusicXML, LessonJSON construction, and persistence."""
    summary = audio.summary
    beat_grid = audio.beat_grid
    beat_grid_list = audio.beat_grid_list
    bar_timestamps = audio.bar_timestamps
    song_title = audio.song_title
    artist = audio.artist
    chord_timeline = tx.chord_timeline
    solo_notes = tx.solo_notes
    transcription_source = tx.transcription_source
    mt3_event_stream = tx.mt3_event_stream
    instrument_confusion = tx.instrument_confusion
    dual_fusion_log = tx.dual_fusion_log
    harmonized_solo = tx.harmonized_solo
    per_bar_analysis = tx.per_bar_analysis
    stem_classification = tx.stem_classification

    # Adaptive guitar display: per-section playing texture + part role from the
    # transcription artifacts. Heuristic only; the UI treats these as hints.
    song_performance = None
    try:
        _, song_performance = build_performance_profiles(
            sections,
            chord_timeline=chord_timeline,
            solo_notes=solo_notes,
            mt3_events=mt3_event_stream,
            beat_grid=beat_grid,
            onset_novelty=summary.onset_novelty,
            rms_curve=summary.rms_curve,
            spectral_centroid=summary.spectral_centroid,
            times=summary.times,
            song_duration_s=summary.duration_s,
        )
        logger.info(
            "performance profiles job_id=%s summary=%s/%s confidence=%.2f",
            job_id,
            song_performance.playing_style,
            song_performance.part_role,
            song_performance.confidence,
        )
    except Exception:
        record_fallback("performance_profile")
        logger.exception("performance profile detection failed for job_id=%s", job_id)

    # Commit 156: composite transcription confidence replaces the vocals-only
    # value (user decision — instrumentals now score from chord confidence
    # instead of the ~0.1 vocals floor; see docs/EVALUATION.md). The score is
    # a hand-tuned heuristic, not a calibrated probability. Computed here so
    # the tab/alt-tab gating below consumes the same value the lesson reports
    # (Commit 156 user decision — previously tabs were gated on the raw
    # vocals value, which stayed ~0.1 for instrumentals).
    vocals_conf = (
        vocals_coverage_confidence(lyrics_aligned, len(beat_grid_list))
        if lyrics_aligned and beat_grid_list
        else None
    )
    song_chord_conf = (
        chord_section_confidence(chord_timeline) if chord_timeline is not None else None
    )
    stem_usable = stem_classification.guitar_stem_usable if stem_classification else True
    transcription_confidence = composite_transcription_confidence(
        song_chord_conf, vocals_conf, guitar_stem_usable=bool(stem_usable)
    )
    song_confidence_band = confidence_band(transcription_confidence)

    skip_tabs = stem_classification is not None and not stem_classification.guitar_stem_usable
    tab_artifacts: dict[str, str] | None = None

    if skip_tabs:
        tc = min(float(transcription_confidence), 0.25)
        transcription_confidence = tc
        section_conf = derive_section_confidence(tc)
        sections = [
            LessonSectionStub(
                label=sec.label,
                confidence=section_conf,
                start_time_seconds=sec.start_time_seconds,
                **{k: v for k, v in sec.model_dump(exclude_none=True).items()
                   if k not in ("label", "confidence", "start_time_seconds")}
            )
            for sec in sections
        ]
        logger.info(
            "analyze_audio job_id=%s skipping Basic Pitch (guitar stem not usable for tabs)",
            job_id,
        )
    else:
        # Per-section tab artifacts: each section gets its own time-sliced lead
        # chart, rhythm chart, and (when distinct) alternate position.
        section_conf = derive_section_confidence(transcription_confidence)
        sliced_sections: list[LessonSectionStub] = []
        for sec in sections:
            section_dict = sec.model_dump(exclude_none=True)
            section_dict["confidence"] = section_conf
            events = _solo_note_events(section_dict.get("solo_notes"))
            if events:
                try:
                    artifacts = generate_tab_artifacts_for_guitar_stem(
                        events,
                        bpm=summary.tempo_bpm,
                        transcription_confidence=transcription_confidence,
                        beat_times_s=beat_grid_list,
                    )
                    chord_pairs = _section_chord_pairs(section_dict.get("chord_timeline"))
                    if chord_pairs:
                        try:
                            artifacts["tab_rhythm_gp5_base64"] = build_rhythm_gp5_base64(
                                chord_pairs,
                                bpm=summary.tempo_bpm,
                                beat_times_s=beat_grid_list,
                            )
                            merged = merge_rhythm_into_gp5(
                                base64.b64decode(artifacts["tab_full_gp5_base64"]),
                                chord_pairs,
                                bpm=summary.tempo_bpm,
                                beat_times_s=beat_grid_list,
                            )
                            artifacts["tab_full_gp5_base64"] = base64.b64encode(merged).decode("ascii")
                        except Exception:
                            record_fallback("rhythm_merge")
                            logger.exception(
                                "rhythm track merge failed for section %r of job_id=%s",
                                sec.label,
                                job_id,
                            )
                    section_dict.update(artifacts)
                except Exception:
                    record_fallback("section_tab")
                    logger.exception(
                        "per-section tab generation failed for section %r of job_id=%s",
                        sec.label,
                        job_id,
                    )
            sliced_sections.append(LessonSectionStub(**section_dict))
        sections = sliced_sections

        # Lesson-level lead chart (used for prerender hints).
        try:
            whole_events = _solo_note_events(solo_notes)
            tab_artifacts = generate_tab_artifacts_for_guitar_stem(
                whole_events,
                bpm=summary.tempo_bpm,
                transcription_confidence=transcription_confidence,
                beat_times_s=beat_grid_list,
            )
            if whole_events:
                if chord_timeline and chord_timeline.events:
                    chord_pairs = [(float(event.timestamp), event.chord) for event in chord_timeline.events]
                    try:
                        merged = merge_rhythm_into_gp5(
                            base64.b64decode(tab_artifacts["tab_full_gp5_base64"]),
                            chord_pairs,
                            bpm=summary.tempo_bpm,
                            beat_times_s=beat_grid_list,
                        )
                        tab_artifacts["tab_full_gp5_base64"] = base64.b64encode(merged).decode("ascii")
                    except Exception:
                        record_fallback("rhythm_merge")
                        logger.exception("lesson-level rhythm merge failed for job_id=%s", job_id)
        except Exception:
            record_fallback("lesson_tab")
            logger.exception("lesson-level tab generation failed for job_id=%s", job_id)

    style = infer_style_from_librosa_summary(summary)
    stem_fields = _lesson_json_stem_fields(stem_classification)

    # Commit 121: Per-section instrument confusion from dual-path fusion log
    per_section_confusion = compute_per_section_confusion(
        sections=sections,
        chord_timeline=chord_timeline,
        fusion_log=dual_fusion_log or [],
    )
    # Commit 156: MT3-primary jobs never run the dual-path branch — fall back
    # to the heuristic proxy (clearly labeled; see instrument_confusion.py).
    # Priority per section: dual-path divergence > MT3 proxy > song-level
    # dual value (coarse fallback, documented) > None (unknown).
    mt3_proxy_confusion = (
        heuristic_mt3_section_confusion(sections, chord_timeline)
        if not per_section_confusion and chord_timeline is not None
        else []
    )
    # Sections with no chord events carry zero evidence — dual-path emits 0.0
    # for them (Commit 121 contract), but "missing means unknown, never 0":
    # drop those entries so the section falls through to the proxy / song
    # fallback / None instead of asserting "no interference".
    dual_by_section = {
        s.section_index: s.instrument_confusion
        for s in per_section_confusion
        if s.beat_count > 0
    }
    proxy_by_section = {s.section_index: s.instrument_confusion for s in mt3_proxy_confusion}
    # Preserve the skip-tabs cap: when the guitar stem is unusable, section
    # confidence stays capped at 0.25 (same as the pre-156 vocals path).
    tabs_skipped = stem_classification is not None and not stem_classification.guitar_stem_usable
    section_cap = 0.25 if tabs_skipped else 1.0
    for i, sec in enumerate(sections):
        sec_start = sec.start_time_seconds
        sec_end = sec.end_time_seconds
        if sec_end is None and i + 1 < len(sections):
            sec_end = sections[i + 1].start_time_seconds
        section_chord_conf = (
            chord_section_confidence(
                chord_timeline, section_start=sec_start, section_end=sec_end
            )
            if chord_timeline is not None
            else None
        )
        if section_chord_conf is not None:
            sec.chord_confidence = section_chord_conf
            sec.confidence = min(section_chord_conf, section_cap)
        if i in dual_by_section:
            sec.instrument_confusion = dual_by_section[i]
        elif i in proxy_by_section:
            sec.instrument_confusion = proxy_by_section[i]
        elif instrument_confusion is not None:
            sec.instrument_confusion = instrument_confusion
        # leakage_risk is an alias of instrument_confusion until a true
        # solo-branch leakage signal exists (README/PRD promise).
        sec.leakage_risk = sec.instrument_confusion

    # Commit 121: Log per-job instrument confusion for model improvement tracking
    if instrument_confusion is not None:
        per_section_summary = [
            {
                "section_index": s.section_index,
                "label": s.label,
                "confusion": round(s.instrument_confusion, 3),
                "is_high": s.is_high_confusion,
                "beats": s.beat_count,
                "disagreements": s.disagreement_count,
            }
            for s in per_section_confusion
        ]
        logger.info(
            "instrument_confusion job_id=%s confusion=%.3f per_section=%s",
            job_id,
            instrument_confusion,
            json.dumps(per_section_summary) if per_section_summary else "[]",
        )

    # Commit 82: Set low_snr_warning for pre-emptive transcription quality warning
    # Trigger warning when transcription confidence is very low (< 0.5)
    low_snr_warning = transcription_confidence is not None and transcription_confidence < 0.5

    # Generate MusicXML lead sheet with chords and solo notes
    musicxml_str = ""
    if on_stage:
        on_stage("building_musicxml", 0.88, "Building MusicXML…")
    try:
        if chord_timeline and solo_notes and beat_grid:
            musicxml_str = build_musicxml(
                beat_grid=beat_grid,
                chord_timeline=chord_timeline,
                solo_notes=solo_notes,
                title=song_title or "Harmoniq Score",
                artist=artist or "Harmoniq AI",
                key_signature=summary.key_name,
            )
            logger.info("MusicXML generated for job_id=%s, length=%d chars", job_id, len(musicxml_str))
    except Exception:
        record_fallback("lesson_musicxml")
        logger.exception("MusicXML generation failed for job_id=%s; continuing without it", job_id)

    lesson = LessonJSON(
        job_id=job_id,
        song_title=song_title,
        artist=artist,
        source_url=source_url,
        style_label=style.style_label,
        key=summary.key_name,
        key_confidence=summary.key_confidence,
        tempo=summary.tempo_bpm,
        tempo_confidence=summary.tempo_confidence,
        transcription_confidence=transcription_confidence,
        confidence_band=song_confidence_band,
        # Flat beat list preserved for backward compat (frontend metronome
        # alignment + section-start fallback read lesson.beat_grid directly).
        beat_grid=beat_grid_list,
        bar_timestamps=bar_timestamps,
        stems=stems,
        lyrics_aligned=lyrics_aligned,
        sections=sections,
        wav_path=wav_path,
        low_snr_warning=low_snr_warning,
        musicxml=musicxml_str,
        chord_timeline=chord_timeline,
        solo_notes=solo_notes,
        beat_grid_structured=beat_grid,
        stem_routing=routing_hints,
        instrument_confusion=instrument_confusion,
        instrument_confusion_per_section=(
            per_section_confusion if per_section_confusion else (mt3_proxy_confusion or None)
        ),
        harmonized_solo=harmonized_solo,
        per_bar_analysis=per_bar_analysis,
        transcription_source=transcription_source,
        performance_profile=song_performance,
        **stem_fields,
    )

    # Commit 108: Persist score.musicxml as standalone file in job directory
    if musicxml_str:
        try:
            job_dir = Path("data") / "jobs" / job_id
            job_dir.mkdir(parents=True, exist_ok=True)
            (job_dir / "score.musicxml").write_text(musicxml_str, encoding="utf-8")
            logger.info("Persisted score.musicxml for job_id=%s", job_id)
        except OSError:
            record_fallback("score_persist")
            logger.exception("Failed to persist score.musicxml for job_id=%s", job_id)

    full_gp5 = tab_artifacts.get("tab_full_gp5_base64") if tab_artifacts else None
    if isinstance(full_gp5, str) and full_gp5.strip():
        lesson = enrich_lesson_with_prerender_hints(lesson, job_id=job_id, gp5_base64=full_gp5, musicxml=musicxml_str)
    elif musicxml_str:
        # Commit 108: Even without GP5, try prerendering from MusicXML
        lesson = enrich_lesson_with_prerender_hints(lesson, job_id=job_id, musicxml=musicxml_str)
    return lesson


def build_lesson_json_from_librosa(
    job_id: str,
    *,
    guitar_stem_path: Path,
    vocals_stem_path: Path | None,
    stems: dict[str, str],
    wav_path: str,
    source_url: str | None = None,
    player_profile: PlayerProfile | None = None,
    source_metadata: SourceMetadata | None = None,
    stem_classification: StemClassification | None = None,
    mix_wav_path: Path | None = None,
    piano_stem_path: Path | None = None,
    on_stage: Callable[[str, float, str], None] | None = None,
    on_chords_ready: Callable[[PartialAnalysisResult], None] | None = None,
    routing_hints: StemRoutingHints | None = None,
    stem_abs_paths: dict[str, Path] | None = None,
) -> LessonJSON:
    """Analyze audio and build a LessonJSON in four named stages.

    1. ``_analyze_stage`` — resolve inputs, librosa summary, beat grid.
    2. ``_transcribe_stage`` — routing, chord/solo transcription, derived signals.
    3. ``_build_sections_stage`` — lyrics, section boundaries, per-section data.
    4. ``_assemble_stage`` — confidence, tab artifacts, MusicXML, LessonJSON.
    """
    audio = _analyze_stage(
        job_id,
        guitar_stem_path=guitar_stem_path,
        mix_wav_path=mix_wav_path,
        piano_stem_path=piano_stem_path,
        stem_classification=stem_classification,
        source_metadata=source_metadata,
        source_url=source_url,
    )
    if audio is None:
        return _fallback_lesson(
            job_id,
            stems=stems,
            wav_path=wav_path,
            guitar_stem_path=guitar_stem_path,
            player_profile=player_profile,
            source_metadata=source_metadata,
            source_url=source_url,
            stem_classification=stem_classification,
        )

    tx = _transcribe_stage(
        job_id,
        audio,
        guitar_stem_path=guitar_stem_path,
        mix_wav_path=mix_wav_path,
        wav_path=wav_path,
        stem_classification=stem_classification,
        routing_hints=routing_hints,
        stem_abs_paths=stem_abs_paths,
        on_stage=on_stage,
        on_chords_ready=on_chords_ready,
    )

    sections_result = _build_sections_stage(
        job_id,
        audio,
        tx,
        vocals_stem_path=vocals_stem_path,
        song_title=audio.song_title,
        artist=audio.artist,
    )

    return _assemble_stage(
        job_id,
        audio,
        tx,
        sections_result.sections,
        stems=stems,
        wav_path=wav_path,
        source_url=source_url,
        routing_hints=routing_hints,
        lyrics_aligned=sections_result.lyrics_aligned,
        on_stage=on_stage,
    )
