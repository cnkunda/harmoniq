"""Tests for Commit 27 WS10 transposition TTA remapping."""

from __future__ import annotations

import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "research" / "chord_v2"))

from transposition_tta import (  # noqa: E402
    average_probs,
    map_bass_probs_back,
    map_probs_back,
    shift_bass_index,
    shift_chord_index,
)


def test_shift_chord_index_roundtrip() -> None:
    for shift in (-2, -1, 1, 2):
        for index in (0, 11, 14, 167):
            assert shift_chord_index(shift_chord_index(index, shift), -shift) == index
    assert shift_chord_index(168, 5) == 168
    assert shift_chord_index(169, 5) == 169


def test_shift_bass_index() -> None:
    assert shift_bass_index(0, 1) == 1
    assert shift_bass_index(11, 1) == 0
    assert shift_bass_index(12, 1) == 12


def test_map_probs_back_permutation() -> None:
    probs = np.zeros((2, 170), dtype=np.float32)
    probs[0, 1] = 1.0  # C#:maj in the +1 transposed space
    probs[1, 15] = 1.0  # C#:min in the +1 transposed space
    mapped = map_probs_back(probs, 1)
    assert mapped[0, 0] == 1.0  # maps back to C:maj
    assert mapped[1, 14] == 1.0  # maps back to C:min


def test_map_bass_probs_back() -> None:
    probs = np.zeros((1, 13), dtype=np.float32)
    probs[0, 2] = 1.0  # D in the +2 transposed space
    mapped = map_bass_probs_back(probs, 2)
    assert mapped[0, 0] == 1.0  # maps back to C


def test_average_probs() -> None:
    a = np.array([[1.0, 0.0]], dtype=np.float32)
    b = np.array([[0.0, 1.0]], dtype=np.float32)
    avg = average_probs([a, b])
    assert np.allclose(avg, [[0.5, 0.5]])
