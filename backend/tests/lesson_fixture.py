"""Deterministic, fully-mocked inputs for lesson-pipeline parity and stage tests.

The heavy ML/audio dependencies (librosa, MT3, Basic Pitch, MusicXML, GP5) are
replaced with fixed values so the LessonJSON output depends only on the
orchestration logic under test.
"""

from __future__ import annotations

from pathlib import Path
from types import SimpleNamespace
from typing import Any

from app.mt3.fallback import TranscriptionResult
from app.pipeline_proof import LibrosaSummary
from app.schemas import BeatGrid, ChordEvent, ChordTimeline, SoloNote, SoloNotes


def fake_summary() -> LibrosaSummary:
    return LibrosaSummary(
        duration_s=8.0,
        tempo_bpm=120.0,
        beat_times_s=[i * 0.5 for i in range(16)],
        key_name="C major",
        mode="major",
        segments=[
            {"label": "Verse", "start_s": 0.0, "end_s": 4.0, "label_confidence": 0.9},
            {"label": "Chorus", "start_s": 4.0, "end_s": 8.0, "label_confidence": 0.9},
        ],
        bar_timestamps_s=[0.0, 2.0, 4.0, 6.0],
        key_confidence=0.9,
        tempo_confidence=0.9,
    )


def fake_beat_grid() -> BeatGrid:
    return BeatGrid(
        bpm=120.0,
        pulse_bpm=120.0,
        beats=[i * 0.5 for i in range(16)],
        downbeats=[0.0, 2.0, 4.0, 6.0],
        time_signature={"numerator": 4, "denominator": 4},
        tick_value=0.25,
    )


def fake_mt3_result() -> TranscriptionResult:
    return TranscriptionResult(
        chord_timeline=ChordTimeline(events=[
            ChordEvent(timestamp=0.0, chord="C:maj", confidence=0.95),
            ChordEvent(timestamp=2.0, chord="G:maj", confidence=0.90),
            ChordEvent(timestamp=4.0, chord="A:min", confidence=0.88),
            ChordEvent(timestamp=6.0, chord="F:maj", confidence=0.92),
        ]),
        solo_notes=SoloNotes(notes=[
            SoloNote(start_time=0.0, duration=0.5, pitch=60, velocity=100),
            SoloNote(start_time=2.0, duration=0.5, pitch=67, velocity=95),
            SoloNote(start_time=4.0, duration=0.5, pitch=57, velocity=90),
            SoloNote(start_time=6.0, duration=0.5, pitch=53, velocity=88),
        ]),
        source="mt3",
        mean_confidence=0.91,
    )


def patch_deterministic(
    module: Any,
    recorded: list[tuple] | None = None,
    monkeypatch: Any = None,
) -> None:
    """Replace heavy/imported calls on ``module`` with deterministic stubs.

    Pass ``monkeypatch`` to have pytest restore the originals automatically;
    otherwise attributes are set directly (intended for one-off scripts).
    """
    def _set(name: str, value: Any) -> None:
        if monkeypatch is not None:
            monkeypatch.setattr(module, name, value)
        else:
            setattr(module, name, value)

    _set("librosa_summarize", lambda path: fake_summary())
    _set("estimate_beat_grid", lambda path: fake_beat_grid().model_dump())
    _set("transcribe_with_fallback", lambda *a, **k: fake_mt3_result())
    _set("transcribe_vocals_to_lyrics_aligned", lambda *a, **k: ([], 0.0))
    _set("build_musicxml", lambda **k: '<score-partwise version="4.0"/>')
    _set(
        "infer_style_from_librosa_summary",
        lambda summary: SimpleNamespace(style_label="test_style"),
    )
    _set("enrich_lesson_with_prerender_hints", lambda lesson, **k: lesson)
    _set("generate_tab_artifacts_for_guitar_stem", lambda *a, **k: {
        "tab_full_gp5_base64": "R1A1",
        "tab_skeleton_gp5_base64": "U0tFTA==",
    })
    _set("build_rhythm_gp5_base64", lambda *a, **k: "UklUaG0=")
    _set("merge_rhythm_into_gp5", lambda base, *a, **k: base)
    _set("resolve_lesson_titles", lambda *a, **k: ("Test Song", "Test Artist"))
    if recorded is not None:
        _set("record_fallback", lambda *a, **k: recorded.append(a))
    else:
        _set("record_fallback", lambda *a, **k: None)


def build_deterministic_lesson(module: Any, tmp_path: Path, monkeypatch: Any = None):
    """Run the full lesson builder on ``module`` with deterministic stubs."""
    patch_deterministic(module, monkeypatch=monkeypatch)
    guitar = tmp_path / "guitar.wav"
    guitar.write_bytes(b"x")
    return module.build_lesson_json_from_librosa(
        "parity_job",
        guitar_stem_path=guitar,
        vocals_stem_path=None,
        stems={"guitar": "jobs/parity_job/stems/guitar.wav"},
        wav_path="jobs/parity_job/song.wav",
    )
