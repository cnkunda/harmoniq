"""Tests for Commit 27 WS10 probability-cache loader."""

from __future__ import annotations

import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "research" / "chord_v2"))

from cache_dev_probs import load_data  # noqa: E402


def test_load_data_single_source(tmp_path: Path) -> None:
    cqt = tmp_path / "guitarset" / "processed" / "cqt"
    cqt.mkdir(parents=True)
    np.savez_compressed(
        cqt / "a.npz",
        features=np.zeros((3, 16, 144), dtype=np.float32),
        labels170=np.zeros((3,), dtype=np.int64),
        bass_labels=np.zeros((3,), dtype=np.int64),
        track_id=np.bytes_("a"),
        split=np.bytes_("test"),
    )
    data = load_data(tmp_path, "test", sources={"guitarset": "guitarset"})
    assert data["features"].shape == (3, 16, 144)
    assert data["labels"].tolist() == [0, 0, 0]
    assert data["track_ids"] == ["a", "a", "a"]
    assert data["sources"] == ["guitarset", "guitarset", "guitarset"]
    assert data["offsets"] == [(0, 3, "a")]
