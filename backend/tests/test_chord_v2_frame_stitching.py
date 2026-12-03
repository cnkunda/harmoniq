"""Tests for Commit 27 WS10 per-frame stitching metrics."""

from __future__ import annotations

import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "research" / "chord_v2"))

from frame_stitching import frame_window_metrics  # noqa: E402


def test_perfect_frames() -> None:
    truth = np.zeros((4, 16), dtype=np.int64)
    metrics = frame_window_metrics(truth, truth.copy())
    assert metrics["exact"] == 1.0
    assert metrics["centre_exact"] == 1.0
    assert metrics["first_frame_exact"] == 1.0
    assert metrics["last_frame_exact"] == 1.0
    assert metrics["over_segmentation_rate"] == 0.0


def test_edge_vs_interior_and_over_segmentation() -> None:
    truth = np.zeros((2, 16), dtype=np.int64)
    truth[:, 8:] = 1
    pred = truth.copy()
    pred[:, 0] = 1  # first frame wrong
    pred[:, 8] = 0  # centre wrong, creates an extra change
    metrics = frame_window_metrics(truth, pred)
    assert metrics["first_frame_exact"] == 0.0
    assert metrics["centre_exact"] == 0.0
    assert metrics["last_frame_exact"] == 1.0
    assert metrics["pred_changes"] > 0
    assert metrics["over_segmentation_rate"] > 0.0
