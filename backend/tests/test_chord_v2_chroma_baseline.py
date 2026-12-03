"""Tests for Commit 27 WS5 chroma-template floors."""

from __future__ import annotations

import sys
from pathlib import Path

import numpy as np

_BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(_BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(_BACKEND_DIR))

from scripts.chord_v2_chroma_baseline import (  # noqa: E402
    RESTRICTED_QUALITIES,
    build_templates,
    fold_cqt_to_chroma,
    predict_window,
)


def test_fold_cqt_folds_semitone_pairs_to_pitch_classes() -> None:
    features = np.zeros((2, 144), dtype=np.float32)
    features[:, 0] = 1.0
    features[:, 1] = 1.0
    features[:, 24] = 2.0  # next octave, C
    chroma = fold_cqt_to_chroma(features)
    assert chroma.shape == (2, 12)
    assert chroma[0, 0] == 4.0
    assert chroma[1, 0] == 4.0


def test_templates_include_n_and_are_unit_norm() -> None:
    labels, templates = build_templates(RESTRICTED_QUALITIES)
    assert labels[-1] == "N"
    assert templates.shape[0] == len(RESTRICTED_QUALITIES) * 12 + 1
    norms = np.linalg.norm(templates[:-1], axis=1)
    assert np.allclose(norms[norms > 0], 1.0)


def test_predict_window_prefers_matching_template() -> None:
    labels, templates = build_templates(["maj"])
    # C major: C, E, G -> bins for pitch classes 0, 4, 7.
    window = np.zeros((16, 144), dtype=np.float32)
    for pc in (0, 4, 7):
        window[:, pc * 2] = 1.0
        window[:, pc * 2 + 1] = 1.0
    index = predict_window(window, templates)
    assert labels[index] == "C:maj"


def test_predict_window_returns_n_for_silence() -> None:
    labels, templates = build_templates(["maj"])
    assert labels[predict_window(np.zeros((16, 144), dtype=np.float32), templates)] == "N"
