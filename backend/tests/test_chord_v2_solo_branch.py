"""Commit 27 WS13: solo-branch boundary/beat-slot regression tests.

These tests document current behaviour; they do not fix production code.
"""

from __future__ import annotations

import sys
from pathlib import Path

from app.schemas import SoloNote
from app.solo_inference import _beat_slot_index, _merge_boundary_notes, _snap_to_grid

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))


def _note(start: float, duration: float, pitch: int = 60, velocity: int = 80) -> SoloNote:
    return SoloNote(start_time=start, duration=duration, pitch=pitch, velocity=velocity)


def test_note_spanning_window_boundary_is_dropped() -> None:
    spanning = _note(12.0, 2.0, pitch=60)
    after = _note(13.0, 0.5, pitch=64)
    result = _merge_boundary_notes([spanning, after], bpm=120)
    assert [note.start_time for note in result] == [13.0]
    assert all(note.start_time != 12.0 for note in result)


def test_resolved_tie_is_ignored_so_no_merged_note_is_emitted() -> None:
    # The active note is re-declared at the boundary; TieRegistry.resolve_segment_start
    # would merge it, but _merge_boundary_notes assigns the result to `resolved`
    # and never uses it.
    active = _note(12.0, 1.0, pitch=60)
    redeclared = _note(12.8, 0.5, pitch=60)
    result = _merge_boundary_notes([active, redeclared], bpm=120)
    assert len(result) == 1
    assert result[0].start_time == 12.8
    assert result[0].duration == 0.5


def test_snap_to_grid_chooses_nearest_tick() -> None:
    grid = [0.0, 0.5, 1.0]
    assert _snap_to_grid(0.6, grid) == 0.5
    assert _snap_to_grid(0.8, grid) == 1.0
    assert _snap_to_grid(-1.0, grid) == 0.0
    assert _snap_to_grid(2.0, grid) == 1.0
    assert _snap_to_grid(0.42, []) == 0.42


def test_beat_slot_index_maps_notes_to_the_same_slot() -> None:
    beats = [0.0, 0.5, 1.0, 1.5]
    assert _beat_slot_index(0.1, beats, 120.0) == 0
    assert _beat_slot_index(0.6, beats, 120.0) == 1
    assert _beat_slot_index(1.6, beats, 120.0) == 3
    # Two notes inside one beat interval share a slot (the inline max-amplitude
    # selection keeps one of them).
    assert _beat_slot_index(0.55, beats, 120.0) == _beat_slot_index(0.9, beats, 120.0)


def test_beat_slot_index_falls_back_to_uniform_quarter_spacing() -> None:
    assert _beat_slot_index(0.0, [], 120.0) == 0
    assert _beat_slot_index(0.6, [0.0], 120.0) == 1
