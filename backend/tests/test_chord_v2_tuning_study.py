"""Tests for Commit 27 WS8 tuning-study summary."""

from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from scripts.chord_v2_tuning_study import summarize  # noqa: E402


def test_summarize_tuning_values() -> None:
    result = summarize([0.0, 10.0, -20.0, 60.0])
    assert result["count"] == 4
    assert result["min_cents"] == -20.0
    assert result["max_cents"] == 60.0
    assert result["fraction_abs_gt_25_cents"] == 0.25
    assert result["fraction_abs_gt_50_cents"] == 0.25


def test_summarize_empty() -> None:
    assert summarize([]) == {"count": 0}
