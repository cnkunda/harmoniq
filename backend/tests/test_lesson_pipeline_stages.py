"""Commit 22: boundary tests for the four lesson-builder stages.

Each stage is exercised in isolation with deterministic stubs so a failure
points at one boundary rather than the whole 800-line pipeline.
"""

from __future__ import annotations

from pathlib import Path
import sys
from types import SimpleNamespace

import pytest

from app import analyze_audio
from app.pipeline_proof import LibrosaSummary
from app.schemas import ChordEvent, ChordTimeline, LessonSectionStub, SoloNote, SoloNotes
from app.stem_quality import StemClassification

sys.path.insert(0, str(Path(__file__).resolve().parent))
from lesson_fixture import fake_beat_grid, fake_mt3_result, fake_summary  # noqa: E402


def _audio_stage() -> analyze_audio._AudioStage:
    beat_grid = fake_beat_grid()
    return analyze_audio._AudioStage(
        song_title="Test Song",
        artist="Test Artist",
        summary=fake_summary(),
        beat_grid=beat_grid,
        beat_grid_list=beat_grid.beats,
        bar_timestamps=[0.0, 2.0, 4.0, 6.0],
    )


def _chords() -> ChordTimeline:
    return ChordTimeline(events=[
        ChordEvent(timestamp=0.0, chord="C:maj", confidence=0.95),
        ChordEvent(timestamp=2.0, chord="G:maj", confidence=0.90),
    ])


def _solo() -> SoloNotes:
    return SoloNotes(notes=[
        SoloNote(start_time=0.0, duration=0.5, pitch=60, velocity=100),
        SoloNote(start_time=2.0, duration=0.5, pitch=67, velocity=95),
    ])


# ---- Stage 1: analyze -------------------------------------------------------

def test_analyze_stage_builds_context(monkeypatch, tmp_path):
    monkeypatch.setattr(analyze_audio, "librosa_summarize", lambda p: fake_summary())
    monkeypatch.setattr(analyze_audio, "estimate_beat_grid", lambda p: fake_beat_grid().model_dump())
    guitar = tmp_path / "guitar.wav"
    guitar.write_bytes(b"x")

    stage = analyze_audio._analyze_stage(
        "job",
        guitar_stem_path=guitar,
        mix_wav_path=None,
        piano_stem_path=None,
        stem_classification=None,
        source_metadata=None,
        source_url=None,
    )

    assert stage is not None
    assert stage.song_title == "Uploaded track"
    assert stage.summary.key_name == "C major"
    assert stage.beat_grid.bpm == 120.0
    assert stage.bar_timestamps == [0.0, 2.0, 4.0, 6.0]


def test_analyze_stage_returns_none_when_librosa_fails(monkeypatch, tmp_path):
    recorded: list[tuple] = []
    monkeypatch.setattr(analyze_audio, "record_fallback", lambda *a, **k: recorded.append(a))

    def _boom(_path):
        raise RuntimeError("librosa exploded")

    monkeypatch.setattr(analyze_audio, "librosa_summarize", _boom)
    guitar = tmp_path / "guitar.wav"
    guitar.write_bytes(b"x")

    stage = analyze_audio._analyze_stage(
        "job",
        guitar_stem_path=guitar,
        mix_wav_path=None,
        piano_stem_path=None,
        stem_classification=None,
        source_metadata=None,
        source_url=None,
    )

    assert stage is None
    assert ("librosa_summary",) in recorded


# ---- Stage 2: transcribe ----------------------------------------------------

def _patch_transcribe_helpers(monkeypatch):
    monkeypatch.setattr(analyze_audio, "assign_solo_note_positions", lambda notes: len(notes.notes))
    monkeypatch.setattr(
        analyze_audio,
        "assign_solo_note_part_roles",
        lambda *a, **k: SimpleNamespace(lead=2, rhythm=0),
    )
    monkeypatch.setattr(analyze_audio, "dominant_part_role", lambda stats: "lead")
    monkeypatch.setattr(analyze_audio, "assign_roman_numerals", lambda *a, **k: None)

    class _Harmonizer:
        def __init__(self, *a, **k):
            self.harmonized_solo = SimpleNamespace(note_count=2)
            self.per_bar_analysis = []

    monkeypatch.setattr(analyze_audio, "SoloHarmonizer", _Harmonizer)


def test_transcribe_stage_uses_mt3(monkeypatch, tmp_path):
    _patch_transcribe_helpers(monkeypatch)
    monkeypatch.setattr(analyze_audio, "transcribe_with_fallback", lambda *a, **k: fake_mt3_result())
    guitar = tmp_path / "guitar.wav"
    guitar.write_bytes(b"x")

    tx = analyze_audio._transcribe_stage(
        "job",
        _audio_stage(),
        guitar_stem_path=guitar,
        mix_wav_path=None,
        wav_path=str(tmp_path / "song.wav"),
        stem_classification=None,
        routing_hints=None,
        stem_abs_paths=None,
        on_stage=None,
        on_chords_ready=None,
    )

    assert tx.transcription_source == "mt3"
    assert tx.chord_timeline is not None and len(tx.chord_timeline.events) == 4
    assert tx.solo_notes is not None and len(tx.solo_notes.notes) == 4


def test_transcribe_stage_falls_back_to_crnn(monkeypatch, tmp_path):
    _patch_transcribe_helpers(monkeypatch)
    empty = fake_mt3_result()
    empty.chord_timeline = ChordTimeline(events=[])
    empty.solo_notes = SoloNotes(notes=[])
    monkeypatch.setattr(analyze_audio, "transcribe_with_fallback", lambda *a, **k: empty)
    monkeypatch.setattr(analyze_audio, "infer_chords", lambda *a, **k: _chords())
    monkeypatch.setattr(analyze_audio, "infer_solo", lambda *a, **k: _solo())
    guitar = tmp_path / "guitar.wav"
    guitar.write_bytes(b"x")

    tx = analyze_audio._transcribe_stage(
        "job",
        _audio_stage(),
        guitar_stem_path=guitar,
        mix_wav_path=None,
        wav_path=str(tmp_path / "song.wav"),
        stem_classification=None,
        routing_hints=None,
        stem_abs_paths=None,
        on_stage=None,
        on_chords_ready=None,
    )

    assert tx.transcription_source == "crnn"
    assert tx.chord_timeline is not None and len(tx.chord_timeline.events) == 2
    assert tx.solo_notes is not None and len(tx.solo_notes.notes) == 2


# ---- Stage 3: sections ------------------------------------------------------

def test_build_sections_stage_attaches_transcription(monkeypatch):
    monkeypatch.setattr(analyze_audio, "transcribe_vocals_to_lyrics_aligned", lambda *a, **k: ([], 0.0))
    monkeypatch.setattr(analyze_audio, "build_musicxml", lambda **k: '<score-partwise version="4.0"/>')
    tx = analyze_audio._TranscriptionStage(chord_timeline=_chords(), solo_notes=_solo())

    result = analyze_audio._build_sections_stage(
        "job",
        _audio_stage(),
        tx,
        vocals_stem_path=None,
        song_title="Test Song",
        artist="Test Artist",
    )

    assert result.lyrics_aligned == []
    assert [s.label for s in result.sections] == ["Verse", "Chorus"]
    verse = result.sections[0].model_dump()
    assert verse["chord_timeline"]["events"]
    assert verse["solo_notes"]["notes"]
    assert verse["musicxml"].startswith("<score-partwise")


def test_build_sections_stage_labels_low_confidence(monkeypatch):
    monkeypatch.setattr(analyze_audio, "transcribe_vocals_to_lyrics_aligned", lambda *a, **k: ([], 0.0))
    monkeypatch.setattr(analyze_audio, "build_musicxml", lambda **k: "")
    audio = _audio_stage()
    audio.summary = LibrosaSummary(
        duration_s=4.0,
        tempo_bpm=120.0,
        beat_times_s=[0.0, 1.0],
        key_name="C major",
        mode="major",
        segments=[{"label": "Break", "start_s": 0.0, "end_s": 4.0, "label_confidence": 0.2}],
        bar_timestamps_s=[0.0],
        key_confidence=0.9,
        tempo_confidence=0.9,
    )
    tx = analyze_audio._TranscriptionStage(chord_timeline=ChordTimeline(events=[]), solo_notes=SoloNotes(notes=[]))

    result = analyze_audio._build_sections_stage(
        "job", audio, tx, vocals_stem_path=None, song_title="T", artist="A",
    )

    assert result.sections[0].label == "Section 1"


def test_build_sections_stage_defaults_to_intro(monkeypatch):
    monkeypatch.setattr(analyze_audio, "transcribe_vocals_to_lyrics_aligned", lambda *a, **k: ([], 0.0))
    monkeypatch.setattr(analyze_audio, "build_musicxml", lambda **k: "")
    audio = _audio_stage()
    audio.summary = LibrosaSummary(
        duration_s=4.0,
        tempo_bpm=120.0,
        beat_times_s=[0.0, 1.0],
        key_name="C major",
        mode="major",
        segments=[],
        bar_timestamps_s=[0.0],
        key_confidence=0.9,
        tempo_confidence=0.9,
    )
    tx = analyze_audio._TranscriptionStage(chord_timeline=ChordTimeline(events=[]), solo_notes=SoloNotes(notes=[]))

    result = analyze_audio._build_sections_stage(
        "job", audio, tx, vocals_stem_path=None, song_title="T", artist="A",
    )

    assert result.sections[0].label == "Intro"


# ---- Stage 4: assemble ------------------------------------------------------

def _patch_assemble_helpers(monkeypatch):
    monkeypatch.setattr(analyze_audio, "transcribe_vocals_to_lyrics_aligned", lambda *a, **k: ([], 0.0))
    monkeypatch.setattr(analyze_audio, "build_musicxml", lambda **k: '<score-partwise version="4.0"/>')
    monkeypatch.setattr(analyze_audio, "enrich_lesson_with_prerender_hints", lambda lesson, **k: lesson)
    monkeypatch.setattr(analyze_audio, "generate_tab_artifacts_for_guitar_stem", lambda *a, **k: {
        "tab_full_gp5_base64": "R1A1",
        "tab_skeleton_gp5_base64": "U0tFTA==",
    })
    monkeypatch.setattr(analyze_audio, "build_rhythm_gp5_base64", lambda *a, **k: "UklUaG0=")
    monkeypatch.setattr(analyze_audio, "merge_rhythm_into_gp5", lambda base, *a, **k: base)


def test_assemble_stage_builds_lesson(monkeypatch, tmp_path):
    monkeypatch.chdir(tmp_path)
    _patch_assemble_helpers(monkeypatch)
    tx = analyze_audio._TranscriptionStage(
        chord_timeline=_chords(), solo_notes=_solo(), transcription_source="mt3",
    )
    sections = [LessonSectionStub(label="Verse", confidence=0.6, start_time_seconds=0.0)]

    lesson = analyze_audio._assemble_stage(
        "job",
        _audio_stage(),
        tx,
        sections,
        stems={"guitar": "jobs/job/stems/guitar.wav"},
        wav_path="song.wav",
        source_url=None,
        routing_hints=None,
        lyrics_aligned=[],
        on_stage=None,
    )

    assert lesson.job_id == "job"
    assert lesson.transcription_source == "mt3"
    assert lesson.musicxml.startswith("<score-partwise")
    assert lesson.beat_grid_structured is not None
    assert (tmp_path / "data" / "jobs" / "job" / "score.musicxml").is_file()


def test_assemble_stage_skip_tabs_caps_confidence(monkeypatch, tmp_path):
    monkeypatch.chdir(tmp_path)
    _patch_assemble_helpers(monkeypatch)
    stem = StemClassification(
        guitar_stem_usable=False,
        analysis_audio_role="full_mix",
        flags=("guitar_near_silent",),
        user_warning="no guitar",
    )
    tx = analyze_audio._TranscriptionStage(
        chord_timeline=_chords(), solo_notes=_solo(), transcription_source="mt3", stem_classification=stem,
    )
    sections = [LessonSectionStub(label="Verse", confidence=0.6, start_time_seconds=0.0)]

    lesson = analyze_audio._assemble_stage(
        "job",
        _audio_stage(),
        tx,
        sections,
        stems={"guitar": "jobs/job/stems/guitar.wav"},
        wav_path="song.wav",
        source_url=None,
        routing_hints=None,
        lyrics_aligned=[],
        on_stage=None,
    )

    assert lesson.transcription_confidence <= 0.25
    assert lesson.guitar_stem_usable is False
    assert lesson.tabs_unavailable_reason == "no_isolated_guitar"
    for sec in lesson.sections:
        assert sec.confidence <= 0.25
        assert not sec.model_dump().get("tab_full_gp5_base64")
