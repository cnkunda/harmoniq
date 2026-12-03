"""Tests for Commit 27 WS4 evaluation metrics and mir_eval vocabulary coverage."""

from __future__ import annotations

import sys
from pathlib import Path

import numpy as np

_BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(_BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(_BACKEND_DIR))

from scripts.eval_chord_v2 import (  # noqa: E402
    bass_slash_metrics,
    load_product_weights,
    product_weighted_metrics,
    check_all_labels,
    cluster_bootstrap,
    event_ece,
    frame_metrics,
    frames_to_intervals,
    minimum_detectable_effect,
    paired_bootstrap,
    segmentation_metrics,
    to_harte,
    wcsr_metrics,
    wilson_ci,
)


def test_all_170_labels_encode_with_mir_eval() -> None:
    assert check_all_labels() == []


def test_to_harte_strips_bass_and_maps_x() -> None:
    assert to_harte("C:maj7/E") == "C:maj7"
    assert to_harte("X") == "N"
    assert to_harte("N") == "N"


def test_frames_to_intervals_merges_runs() -> None:
    intervals, labels = frames_to_intervals(["C:maj", "C:maj", "G:maj", "N"], hop_sec=0.1)
    assert labels == ["C:maj", "G:maj", "N"]
    np.testing.assert_allclose(intervals[:, 0], [0.0, 0.2, 0.3])
    np.testing.assert_allclose(intervals[:, 1], [0.2, 0.3, 0.4])


def test_frame_metrics_exact_and_macro() -> None:
    truth = np.array([0, 0, 0, 1, 1, 168], dtype=np.int64)
    pred = np.array([0, 0, 1, 1, 168, 168], dtype=np.int64)
    metrics = frame_metrics(truth, pred)
    assert metrics["frames"] == 6
    assert metrics["exact"] == 4 / 6
    assert 0.0 <= metrics["macro_full"] <= 1.0
    assert metrics["per_class"][0]["f1"] == 2 * 2 / (2 * 2 + 1 + 0)
    assert metrics["n_rate"] == 1 / 6


def test_macro_min_support_excludes_singletons() -> None:
    truth = np.array([0] * 12 + [1], dtype=np.int64)
    pred = np.array([0] * 12 + [2], dtype=np.int64)
    metrics = frame_metrics(truth, pred, min_support=10)
    assert metrics["per_class"][0]["f1"] == 1.0
    assert metrics["per_class"][1]["f1"] == 0.0
    assert metrics["macro_min_support"] == 1.0
    assert metrics["macro_full"] < 1.0


def test_bass_and_slash() -> None:
    truth_chord = np.array([0, 0, 1, 168], dtype=np.int64)
    pred_chord = np.array([0, 0, 1, 168], dtype=np.int64)
    truth_bass = np.array([12, 4, 12, 12], dtype=np.int64)
    pred_bass = np.array([12, 4, 12, 12], dtype=np.int64)
    metrics = bass_slash_metrics(truth_chord, pred_chord, truth_bass, pred_bass)
    assert metrics["known_bass_frames"] == 1
    assert metrics["bass_accuracy"] == 1.0
    assert metrics["inversion_frames"] == 1
    assert metrics["slash_accuracy"] == 1.0

    wrong = bass_slash_metrics(truth_chord, pred_chord, truth_bass, np.array([12, 12, 12, 12], dtype=np.int64))
    assert wrong["bass_accuracy"] == 0.0
    assert wrong["slash_accuracy"] == 0.0


def test_segmentation_metrics() -> None:
    truth = ["C:maj", "C:maj", "G:maj", "G:maj"]
    pred = ["C:maj", "G:maj", "G:maj", "G:maj"]
    metrics = segmentation_metrics(truth, pred, tolerance_frames=1)
    assert metrics["truth_changes"] == 1
    assert metrics["pred_changes"] == 1
    assert metrics["boundary_f1"] == 1.0
    assert metrics["over_segmentation_rate"] == 1.0


def test_event_ece() -> None:
    conf = np.array([1.0] * 10)
    correct = np.array([1.0] * 5 + [0.0] * 5)
    durations = np.ones(10)
    assert abs(event_ece(conf, correct, durations) - 0.5) < 1e-9


def test_wcsr_runs() -> None:
    truth = ["C:maj"] * 10 + ["G:maj"] * 10
    pred = ["C:maj"] * 10 + ["A:min"] * 10
    metrics = wcsr_metrics(truth, pred)
    assert metrics["available"] is True
    assert "mirex" in metrics
    assert 0.0 <= metrics["mirex"] <= 1.0


def test_cluster_bootstrap_ci() -> None:
    per_track = [{"accuracy": value} for value in (0.1, 0.2, 0.3, 0.4, 0.5)]
    result = cluster_bootstrap(per_track, "accuracy", n_boot=200, seed=0)
    assert result["n_tracks"] == 5
    assert result["lower"] <= result["mean"] <= result["upper"]


def test_paired_bootstrap_and_mde() -> None:
    a = [{"accuracy": 0.6 + 0.01 * i} for i in range(10)]
    b = [{"accuracy": 0.5 + 0.01 * i} for i in range(10)]
    result = paired_bootstrap(a, b, "accuracy", n_boot=200, seed=0)
    assert abs(result["mean_delta"] - 0.1) < 1e-9
    assert result["lower"] <= result["mean_delta"] <= result["upper"]
    mde = minimum_detectable_effect([0.1] * 10)
    assert mde == 0.0


def test_wilson_ci() -> None:
    lower, upper = wilson_ci(8, 10)
    assert 0.0 <= lower < 0.8 < upper <= 1.0
    assert wilson_ci(0, 0) == (0.0, 0.0)


def test_product_frequency_weights_are_frozen_and_sum_to_one() -> None:
    weights = load_product_weights()
    assert abs(sum(weights.values()) - 1.0) < 1e-9
    assert weights["maj"] == 0.30
    assert weights["N"] == 0.04


def test_product_weighted_metrics() -> None:
    truth = np.array([0, 0, 14], dtype=np.int64)
    pred = np.array([0, 14, 14], dtype=np.int64)
    metrics = product_weighted_metrics(truth, pred)
    assert abs(metrics["weighted_exact"] - 0.625) < 1e-9
    assert abs(metrics["weighted_macro"] - (2 / 3)) < 1e-9
