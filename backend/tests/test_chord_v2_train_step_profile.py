"""Tests for Commit 27 WS14 cost-model helpers."""

from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "research" / "chord_v2"))

from train_step_profile import gpu_hours  # noqa: E402


def test_gpu_hours() -> None:
    assert gpu_hours(3600, 1.0, 1.0) == 1.0
    assert gpu_hours(3600, 1.0, 10.0) == 0.1
    assert gpu_hours(0, 1.0, 10.0) == 0.0


def test_gpu_hours_guards() -> None:
    assert gpu_hours(100, 0.0, 10.0) == float("inf")
    assert gpu_hours(100, 1.0, 0.0) == float("inf")
