"""Tests for Commit 27 WS10 export parity/latency helpers."""

from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "research" / "chord_v2"))

from export_spike import argmax_parity, song_latency_seconds  # noqa: E402


def test_argmax_parity() -> None:
    a = np.array([[1.0, 2.0], [3.0, 1.0]])
    b = np.array([[0.0, 9.0], [9.0, 0.0]])
    assert argmax_parity(a, b) == 1.0
    c = np.array([[9.0, 0.0], [9.0, 0.0]])
    assert argmax_parity(a, c) == 0.5


def test_argmax_parity_shape_mismatch() -> None:
    with pytest.raises(ValueError, match="shape mismatch"):
        argmax_parity(np.zeros((2, 2)), np.zeros((2, 3)))


def test_song_latency() -> None:
    assert song_latency_seconds(0.1) == 15.0
    assert song_latency_seconds(0.1, windows_per_song=10) == 1.0
