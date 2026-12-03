"""Tests for Commit 27 WS10/WS11 inference levers and risk-coverage."""

from __future__ import annotations

import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "research" / "chord_v2"))

from inference_levers import (  # noqa: E402
    confidence_candidates,
    decode_tracks,
    edge_accuracy,
    event_level,
    over_segmentation,
    risk_coverage,
    transition_matrix_from_labels,
    viterbi_decode,
)


def test_transition_matrix_is_row_stochastic_and_diagonal_heavy() -> None:
    labels = np.array([0, 0, 0, 0, 1, 1, 1, 1], dtype=np.int64)
    tracks = np.array(["a"] * 8)
    matrix = transition_matrix_from_labels(labels, tracks, n_classes=3)
    assert matrix.shape == (3, 3)
    assert np.allclose(matrix.sum(axis=1), 1.0)
    assert matrix[0, 0] > matrix[0, 1]
    assert matrix[1, 1] > matrix[1, 0]


def test_viterbi_keeps_strong_self_transition() -> None:
    # Emissions alternate 0,1,0 but the transition strongly prefers staying.
    probs = np.array([[0.8, 0.2], [0.2, 0.8], [0.8, 0.2]], dtype=np.float32)
    transition = np.array([[0.99, 0.01], [0.01, 0.99]], dtype=np.float32)
    path = viterbi_decode(probs, transition)
    assert path.tolist() == [0, 0, 0] or path.tolist() == [1, 1, 1]


def test_decode_tracks_resets_at_track_boundary() -> None:
    probs = np.array([[1, 0], [1, 0], [0, 1], [0, 1]], dtype=np.float32)
    transition = np.array([[0.5, 0.5], [0.5, 0.5]], dtype=np.float32)
    tracks = np.array(["a", "a", "b", "b"])
    path = decode_tracks(probs, tracks, transition)
    assert path[:2].tolist() == [0, 0]
    assert path[2:].tolist() == [1, 1]


def test_edge_accuracy_and_over_segmentation() -> None:
    labels = np.array([0, 0, 0, 0, 0, 1, 1, 1, 1, 1], dtype=np.int64)
    pred = labels.copy()
    tracks = np.array(["a"] * 10)
    edge = edge_accuracy(labels, pred, tracks, edge=2)
    assert edge["first"]["exact"] == 1.0
    assert edge["last"]["exact"] == 1.0
    assert edge["interior"]["exact"] == 1.0
    seg = over_segmentation(labels, pred, tracks)
    assert seg["true_changes"] == 1
    assert seg["pred_changes"] == 1
    assert seg["over_segmentation_rate"] == 1.0


def test_confidence_candidates_shapes() -> None:
    probs = np.array([[0.7, 0.2, 0.1], [0.4, 0.35, 0.25]], dtype=np.float32)
    candidates = confidence_candidates(probs)
    assert set(candidates) == {"max_prob", "margin", "entropy_confidence"}
    assert candidates["max_prob"].shape == (2,)
    assert np.all(candidates["entropy_confidence"] >= 0)


def test_risk_coverage_aurc() -> None:
    confidence = np.array([0.9, 0.8, 0.7, 0.1])
    correct = np.array([1, 1, 1, 0])
    result = risk_coverage(confidence, correct, grid=np.array([0.25, 0.5, 0.75, 1.0]))
    assert result["curve"][0]["accuracy"] == 1.0
    assert result["curve"][-1]["accuracy"] == 0.75
    assert result["aurc"] > 0.0


def test_event_level_groups_runs() -> None:
    labels = np.array([0, 0, 1, 1, 1], dtype=np.int64)
    pred = np.array([0, 0, 1, 1, 1], dtype=np.int64)
    probs = np.full((5, 3), 0.1, dtype=np.float32)
    probs[np.arange(5), pred] = 0.8
    tracks = np.array(["a"] * 5)
    result = event_level(labels, pred, probs, tracks)
    assert result["events"] == 2
    assert result["accuracy"] == 1.0
    assert result["ece"] >= 0.0
