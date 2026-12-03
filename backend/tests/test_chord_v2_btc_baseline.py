"""Tests for Commit 27 WS5 BTC reference baseline helpers."""

from __future__ import annotations

import sys
from pathlib import Path

import numpy as np

_BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(_BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(_BACKEND_DIR))

from scripts.btc_teacher import BTC_INDEX_TO_170, btc_label  # noqa: E402
from scripts.chord_v2_btc_baseline import pick_center_predictions  # noqa: E402


def test_pick_center_predictions_maps_btc_to_170() -> None:
    # One-hot BTC rows for C:maj (BTC index 1) and N (169).
    probs = np.zeros((20, 170), dtype=np.float32)
    probs[:10, 1] = 1.0
    probs[10:, 169] = 1.0
    centers = np.array([0.0, 0.5, 1.0, 1.5], dtype=np.float64)
    pred = pick_center_predictions(probs, centers, time_unit=0.1)
    assert pred[0] == BTC_INDEX_TO_170[1]
    assert pred[1] == BTC_INDEX_TO_170[1]
    assert pred[2] == BTC_INDEX_TO_170[169]
    assert pred[3] == BTC_INDEX_TO_170[169]


def test_btc_label_roundtrip_known_indices() -> None:
    assert btc_label(1) == "C:maj"
    assert btc_label(0) == "C:min"
    assert btc_label(169) == "N"


def test_empty_probs_return_n() -> None:
    pred = pick_center_predictions(np.zeros((0, 170), dtype=np.float32), np.array([0.0]), 0.1)
    assert pred.tolist() == [168]
