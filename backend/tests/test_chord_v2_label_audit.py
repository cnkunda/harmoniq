"""Tests for Commit 27 WS7 label-noise audit ranking."""

from __future__ import annotations

import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from scripts.chord_v2_label_audit import audit_windows  # noqa: E402


def test_high_priority_when_two_systems_agree_against_label() -> None:
    labels = np.array([0, 0, 1, 1], dtype=np.int64)
    chroma = np.array([0, 2, 1, 1], dtype=np.int64)
    btc = np.array([0, 2, 1, 1], dtype=np.int64)
    findings = audit_windows(labels, chroma, btc)
    assert len(findings) == 1
    assert findings[0]["window"] == 1
    assert findings[0]["priority"] == "high"
    assert findings[0]["reason"] == "chroma+btc_agree_vs_label"


def test_low_priority_chroma_only() -> None:
    labels = np.array([0, 0, 1], dtype=np.int64)
    chroma = np.array([0, 2, 1], dtype=np.int64)
    findings = audit_windows(labels, chroma, btc_pred=None)
    assert len(findings) == 1
    assert findings[0]["priority"] == "low"


def test_limit_and_ordering() -> None:
    labels = np.zeros(5, dtype=np.int64)
    chroma = np.arange(1, 6, dtype=np.int64)
    findings = audit_windows(labels, chroma, btc_pred=None, limit=2)
    assert len(findings) == 2
    assert findings[0]["window"] == 0
