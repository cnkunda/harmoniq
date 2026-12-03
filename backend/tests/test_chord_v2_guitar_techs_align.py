"""Tests for Commit 27 WS7 Guitar-TECHS onset alignment."""

from __future__ import annotations

import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from scripts.chord_v2_guitar_techs_align import HOP, SR, estimate_offset_ms  # noqa: E402


def test_estimate_offset_positive_shift() -> None:
    ref = np.zeros(400, dtype=np.float32)
    ref[[50, 120, 200, 300]] = 1.0
    test = np.zeros(400, dtype=np.float32)
    # delay by 3 frames
    test[53] = 1.0
    test[123] = 1.0
    test[203] = 1.0
    test[303] = 1.0
    offset_ms, peak = estimate_offset_ms(ref, test)
    expected = 3 * (HOP / SR) * 1000.0
    assert abs(abs(offset_ms) - expected) < 2.0
    assert peak > 0.0


def test_estimate_offset_identical_is_zero() -> None:
    ref = np.zeros(200, dtype=np.float32)
    ref[[20, 60, 120, 180]] = 1.0
    offset_ms, _ = estimate_offset_ms(ref, ref.copy())
    assert abs(offset_ms) <= 1.0


def test_estimate_offset_empty() -> None:
    assert estimate_offset_ms(np.zeros(0), np.zeros(0)) == (0.0, 0.0)
