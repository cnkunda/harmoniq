"""Tests for Commit 27 WS4 DEV-TEST freeze and k-fold manifests."""

from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np

_BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(_BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(_BACKEND_DIR))

from scripts.chord_v2_splits import (  # noqa: E402
    build_kfold,
    freeze_dev_test,
    locked_test_plan,
)


def _npz(path: Path, track: str, split: str, windows: int = 3, labels: bool = True) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    payload = {"track_id": np.bytes_(track), "split": np.bytes_(split)}
    if labels:
        payload["labels170"] = np.zeros((windows,), dtype=np.int64)
    else:
        payload["labels170"] = np.zeros((windows,), dtype=np.int64)
    np.savez_compressed(path, **payload)


def _splits(path: Path, mapping: dict) -> None:
    path.write_text(json.dumps({"splits": mapping}))


def test_freeze_dev_test_only_test_split(tmp_path: Path) -> None:
    root = tmp_path / "data"
    _npz(root / "fine" / "guitarset" / "cqt" / "a_test.npz", "a_test", "test", 4)
    _npz(root / "fine" / "guitarset" / "cqt" / "a_train.npz", "a_train", "train", 4)
    _npz(root / "fine" / "rwc" / "cqt" / "b_test.npz", "b_test", "test", 2)
    splits = tmp_path / "splits.json"
    _splits(splits, {"guitarset": {"a_test": "test"}, "rwc": {"b_test": "test"}})
    manifest = freeze_dev_test(root, splits, tmp_path / "dev.json")
    assert manifest["total_windows"] == 6
    assert manifest["counts"] == {"guitarset": 1, "rwc": 1}
    assert {t["track_id"] for t in manifest["tracks"]} == {"a_test", "b_test"}
    assert manifest["frozen"] is True
    assert len(manifest["dataset_sha256"]) == 64


def test_kfold_groups_by_performance_and_reserves_calibration(tmp_path: Path) -> None:
    root = tmp_path / "data"
    # Two perspectives of the same performance must stay in one group.
    _npz(root / "fine" / "guitarset" / "cqt" / "p1_comp.npz", "p1", "train", 5)
    _npz(root / "fine" / "guitarset" / "cqt" / "p1_solo.npz", "p1", "train", 5)
    for index in range(8):
        _npz(root / "fine" / "rwc" / "cqt" / f"r{index}.npz", f"r{index}", "train", 2)
    splits = tmp_path / "splits.json"
    _splits(splits, {"guitarset": {"p1": "train", "p1_comp": "train"}})
    manifest = build_kfold(root, splits, tmp_path / "kfold.json", folds=3, calibration_fraction=0.25)
    assert manifest["grouping"] == "source+performance_id"
    assert manifest["folds"] == 3
    groups = manifest["groups"]
    assert len(groups) == 9
    # The two GuitarSet perspectives collapse to one performance group.
    guitarset = [g for g in groups if g["source"] == "guitarset"]
    assert len(guitarset) == 1
    assert sorted(guitarset[0]["tracks"]) == ["p1", "p1"]
    # No group is both calibration and a fold.
    for group in groups:
        assert not (group["split"] == "calibration" and group["fold"] is not None)
    assert sum(manifest["fold_windows"].values()) + manifest["calibration_windows"] == 5 + 5 + 8 * 2


def test_kfold_is_deterministic(tmp_path: Path) -> None:
    root = tmp_path / "data"
    for index in range(6):
        _npz(root / "fine" / "egset12" / "cqt" / f"e{index}.npz", f"e{index}", "train", 1)
    splits = tmp_path / "splits.json"
    _splits(splits, {})
    first = build_kfold(root, splits, tmp_path / "a.json", folds=3)
    second = build_kfold(root, splits, tmp_path / "b.json", folds=3)
    assert first["groups"] == second["groups"]


def test_locked_plan_is_honest_about_pending_sources(tmp_path: Path) -> None:
    plan = locked_test_plan(tmp_path / "locked.json")
    assert plan["frozen_protocol"] is True
    assert plan["status"] == "pending_sources"
    names = {item["source"] for item in plan["composition"]}
    assert {"egdb_pg_holdout", "gold_product_set", "owner_fresh_recordings"} <= names
    assert all(item["max_fraction"] <= 0.35 for item in plan["composition"])
    assert any("Guitar-TECHS" in item for item in plan["ineligible"])
