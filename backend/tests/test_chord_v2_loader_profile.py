"""Tests for Commit 27 WS6 loader-profile helper."""

from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from scripts.chord_v2_loader_profile import summarize_timings  # noqa: E402


def test_summarize_timings() -> None:
    result = summarize_timings("test", 2.0, batches=10, batch_size=64)
    assert result == {
        "name": "test",
        "batches": 10,
        "batch_size": 64,
        "seconds": 2.0,
        "examples_per_second": 320.0,
    }


def test_summarize_timings_zero_seconds() -> None:
    assert summarize_timings("zero", 0.0, 1, 1)["examples_per_second"] == 0.0
