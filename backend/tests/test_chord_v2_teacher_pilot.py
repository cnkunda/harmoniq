"""Tests for Commit 27 WS9 teacher agreement pilot helpers."""

from __future__ import annotations

import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "research" / "chord_v2"))

from teacher_pilot import filter_mask, precision_yield  # noqa: E402


def test_agreement_filter_requires_both_systems_and_threshold() -> None:
    btc = np.array([0, 0, 1, 1])
    ensemble = np.array([0, 1, 1, 1])
    max_prob = np.array([0.9, 0.9, 0.9, 0.2])
    mask = filter_mask(btc, ensemble, max_prob, mode="agreement", threshold=0.5)
    assert mask.tolist() == [True, False, True, False]


def test_no_n_filter_excludes_n() -> None:
    btc = np.array([0, 168])
    ensemble = np.array([0, 168])
    max_prob = np.array([0.9, 0.9])
    mask = filter_mask(btc, ensemble, max_prob, mode="agreement", threshold=0.0, allow_n=False)
    assert mask.tolist() == [True, False]


def test_precision_yield() -> None:
    truth = np.array([0, 0, 1, 1])
    ensemble = np.array([0, 1, 1, 1])
    mask = np.array([True, True, True, False])
    result = precision_yield(truth, ensemble, mask)
    assert result["retained"] == 3
    assert result["yield"] == 0.75
    assert result["precision"] == 2 / 3


def test_empty_mask() -> None:
    result = precision_yield(np.array([0]), np.array([0]), np.array([False]))
    assert result["retained"] == 0
    assert result["precision"] == 0.0
