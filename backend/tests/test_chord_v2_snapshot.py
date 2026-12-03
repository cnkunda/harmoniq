"""Tests for Commit 27 WS6 content-addressed feature snapshot."""

from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np

_BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(_BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(_BACKEND_DIR))

from scripts.chord_v2_snapshot import build_snapshot  # noqa: E402


def _feature_npz(path: Path, track: str, windows: int = 4, features: bool = True) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    payload = {
        "labels170": np.zeros((windows,), dtype=np.int64),
        "track_id": np.bytes_(track),
        "split": np.bytes_("train"),
    }
    if features:
        payload["features"] = np.full((windows, 16, 144), 0.25, dtype=np.float32)
        payload["bass_labels"] = np.zeros((windows,), dtype=np.int64)
    np.savez_compressed(path, **payload)


def test_snapshot_manifest_and_hash(tmp_path: Path) -> None:
    root = tmp_path / "data"
    _feature_npz(root / "fine" / "guitarset" / "cqt" / "a.npz", "a", 4)
    _feature_npz(root / "fine" / "rwc" / "cqt" / "b.npz", "b", 2)
    out = tmp_path / "docs"
    manifest = build_snapshot(root, out, include_slakh=False)
    assert manifest["counts"]["entries"] == 2
    assert manifest["counts"]["windows"] == 6
    assert manifest["counts"]["by_license"]["clean"] == 1
    assert manifest["counts"]["by_license"]["research"] == 1
    assert manifest["counts"]["windows_by_license"]["clean"] == 4
    assert len(manifest["snapshot_hash"]) == 64
    target = out / manifest["snapshot_hash"]
    assert (target / "manifest.json").exists()
    assert (target / "dataset_card.md").exists()
    saved = json.loads((target / "manifest.json").read_text())
    assert saved["snapshot_hash"] == manifest["snapshot_hash"]


def test_snapshot_is_deterministic(tmp_path: Path) -> None:
    root = tmp_path / "data"
    _feature_npz(root / "fine" / "guitarset" / "cqt" / "a.npz", "a", 3)
    first = build_snapshot(root, tmp_path / "one", include_slakh=False)
    second = build_snapshot(root, tmp_path / "two", include_slakh=False)
    assert first["snapshot_hash"] == second["snapshot_hash"]


def test_materialized_features_are_float16(tmp_path: Path) -> None:
    root = tmp_path / "data"
    _feature_npz(root / "fine" / "guitarset" / "cqt" / "a.npz", "a", 2)
    materialize_root = tmp_path / "materialized"
    manifest = build_snapshot(
        root,
        tmp_path / "docs",
        include_slakh=False,
        materialize=True,
        materialize_root=materialize_root,
    )
    assert manifest["materialized_features"] == 1
    out = materialize_root / manifest["snapshot_hash"] / "features" / "guitarset" / "a.npz"
    assert out.exists()
    with np.load(out) as data:
        assert data["features"].dtype == np.float16
        assert np.allclose(data["features"].astype(np.float32), 0.25)


def test_label_only_sidecar_is_recorded_without_features(tmp_path: Path) -> None:
    root = tmp_path / "data"
    _feature_npz(root / "guitar_techs" / "processed" / "chord170" / "t.npz", "t", 5, features=False)
    manifest = build_snapshot(root, tmp_path / "docs", include_slakh=False)
    entry = manifest["entries"][0]
    assert entry["features_available"] is False
    assert entry["windows"] == 5
    assert entry["license_class"] == "clean"


def test_corrupt_file_is_skipped(tmp_path: Path) -> None:
    root = tmp_path / "data"
    _feature_npz(root / "fine" / "egset12" / "cqt" / "good.npz", "good", 1)
    bad = root / "fine" / "egset12" / "cqt" / "bad.npz"
    bad.write_bytes(b"not an npz")
    manifest = build_snapshot(root, tmp_path / "docs", include_slakh=False)
    assert manifest["counts"]["entries"] == 1


def test_empty_root_fails_loudly(tmp_path: Path) -> None:
    with np.testing.assert_raises(ValueError):
        build_snapshot(tmp_path / "data", tmp_path / "docs", include_slakh=False)
