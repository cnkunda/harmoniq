"""Commit 27 WS4: freeze DEV-TEST and build cluster-aware k-fold manifests.

- DEV-TEST is the existing 3,121-window external fine test. It was used for
  model/ensemble selection, so it is **regression only** and never a locked
  test. ``freeze-dev-test`` writes an immutable manifest with per-file SHA-256.
- ``build-kfold`` groups by ``performance_id`` (tags module), stratifies by
  source, and reserves a separate calibration split that is disjoint from
  train/selection and from the locked test.
- ``locked-plan`` writes the frozen *composition* of the locked test. EGDB-PG
  and the gold product set are filled in WS7; the manifest marks them pending
  rather than pretending they exist.

Usage (from backend/)::

    python scripts/chord_v2_splits.py freeze-dev-test --out ../docs/chord/v2/manifests/dev_test_manifest.json
    python scripts/chord_v2_splits.py build-kfold --out ../docs/chord/v2/manifests/kfold_manifest.json
    python scripts/chord_v2_splits.py locked-plan --out ../docs/chord/v2/manifests/locked_test_plan.json
"""

from __future__ import annotations

import argparse
import hashlib
import json
import sys
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np

_BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(_BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(_BACKEND_DIR))

from scripts.chord_v2_tags import default_performance_id  # noqa: E402

DEFAULT_DATA = _BACKEND_DIR / "data" / "chord170" / "v2_staging"
DEFAULT_SPLITS = DEFAULT_DATA / "splits.json"
DEFAULT_MANIFESTS = _BACKEND_DIR.parent / "docs" / "chord" / "v2" / "manifests"

DEV_SOURCES = ("guitarset", "egset12", "idmt_smt_guitar", "rwc", "guitar_techs")
SOURCE_PATHS = {
    "guitarset": ("fine/guitarset", "**/*.npz"),
    "egset12": ("fine/egset12", "**/*.npz"),
    "idmt_smt_guitar": ("fine/idmt_smt_guitar", "**/*.npz"),
    "rwc": ("fine/rwc", "**/*.npz"),
    "guitar_techs": ("guitar_techs/processed/chord170", "*.npz"),
}


def _decode(value) -> str:
    if isinstance(value, np.ndarray):
        value = value.item() if value.shape == () else value.flat[0]
    if isinstance(value, (bytes, np.bytes_)):
        return bytes(value).decode("utf-8", "replace")
    return str(value)


def _sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def iter_fine_tracks(data_root: Path, splits: dict | None = None):
    """Yield metadata for every fine track in the local mirror."""
    splits = splits or {}
    for source in DEV_SOURCES:
        directory, pattern = SOURCE_PATHS[source]
        base = data_root / directory
        if (
            not base.exists()
            and source == "guitar_techs"
            and Path(data_root).resolve() == DEFAULT_DATA.resolve()
        ):
            # The local mirror holds the four fine caches; Guitar-TECHS
            # sidecars live in the main backend data tree.
            base = _BACKEND_DIR / "data" / directory
        for path in sorted(base.glob(pattern)):
            with np.load(path, allow_pickle=True) as data:
                track_id = _decode(data["track_id"]) if "track_id" in data.files else path.stem
                split = splits.get(source, {}).get(track_id)
                if split is None:
                    split = _decode(data["split"]) if "split" in data.files else "train"
                n_windows = int(data["labels170"].shape[0]) if "labels170" in data.files else int(data["labels"].shape[0])
            yield {
                "source": source,
                "track_id": track_id,
                "performance_id": default_performance_id(source, track_id),
                "split": split,
                "windows": n_windows,
                "file": str(path.relative_to(_BACKEND_DIR)) if path.is_relative_to(_BACKEND_DIR) else str(path),
                "sha256": _sha256(path),
            }


def _dataset_sha(entries: list[dict]) -> str:
    lines = "\n".join(f"{e['sha256']}  {e['file']}" for e in sorted(entries, key=lambda x: x["file"]))
    return hashlib.sha256(lines.encode("utf-8")).hexdigest()


def freeze_dev_test(data_root: Path, splits_path: Path, out: Path) -> dict:
    splits = json.loads(Path(splits_path).read_text())["splits"]
    entries = [e for e in iter_fine_tracks(data_root, splits) if e["split"] == "test"]
    manifest = {
        "name": "dev_test",
        "frozen": True,
        "selection_history": (
            "Used for model/ensemble selection across dozens of configs before "
            "Commit 27. Regression and diagnostic only; never a locked test."
        ),
        "dataset_sha256": _dataset_sha(entries),
        "total_windows": sum(e["windows"] for e in entries),
        "counts": dict(Counter(e["source"] for e in entries)),
        "tracks": entries,
    }
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(manifest, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    return manifest


def _stable_rank(key: str) -> str:
    return hashlib.sha256(key.encode("utf-8")).hexdigest()


def build_kfold(
    data_root: Path,
    splits_path: Path,
    out: Path,
    *,
    folds: int = 5,
    calibration_fraction: float = 0.10,
    seed: str = "chord-v2-kfold-v1",
) -> dict:
    if folds < 2:
        raise ValueError("folds must be >= 2")
    if not 0.0 < calibration_fraction < 1.0:
        raise ValueError("calibration_fraction must be between 0 and 1")
    splits = json.loads(Path(splits_path).read_text())["splits"]
    # Group windows by performance so perspectives/renders never leak.
    groups: dict[tuple[str, str], dict] = {}
    for entry in iter_fine_tracks(data_root, splits):
        key = (entry["source"], entry["performance_id"])
        group = groups.setdefault(
            key,
            {
                "source": entry["source"],
                "performance_id": entry["performance_id"],
                "tracks": [],
                "windows": 0,
            },
        )
        group["tracks"].append(entry["track_id"])
        group["windows"] += entry["windows"]

    by_source: defaultdict[str, list[dict]] = defaultdict(list)
    for group in groups.values():
        group["rank"] = _stable_rank(f"{seed}:{group['source']}:{group['performance_id']}")
        by_source[group["source"]].append(group)

    manifest_groups = []
    for source, source_groups in sorted(by_source.items()):
        source_groups.sort(key=lambda g: g["rank"])
        n_cal = max(1, int(round(len(source_groups) * calibration_fraction))) if len(source_groups) >= 5 else 0
        for index, group in enumerate(source_groups):
            if index < n_cal:
                group["split"] = "calibration"
                group["fold"] = None
            else:
                group["fold"] = (index - n_cal) % folds
                group["split"] = "dev"
            manifest_groups.append(group)

    manifest = {
        "name": "selection_kfold",
        "frozen": True,
        "seed": seed,
        "folds": folds,
        "calibration_fraction": calibration_fraction,
        "grouping": "source+performance_id",
        "group_counts": dict(Counter(g["split"] for g in manifest_groups)),
        "fold_windows": {
            str(fold): sum(g["windows"] for g in manifest_groups if g["fold"] == fold)
            for fold in range(folds)
        },
        "calibration_windows": sum(g["windows"] for g in manifest_groups if g["split"] == "calibration"),
        "dataset_sha256": _dataset_sha([e for e in iter_fine_tracks(data_root, splits)]),
        "groups": manifest_groups,
    }
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(manifest, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    return manifest


def locked_test_plan(out: Path) -> dict:
    plan = {
        "name": "locked_test_plan",
        "frozen_protocol": True,
        "status": "pending_sources",
        "rule": (
            "Material never used for training or selection. One corpus may not "
            "exceed 35% of locked windows. Evaluation only through the access "
            "ledger; no model/ensemble selection on this set."
        ),
        "target_windows": ">=3,000 total, each measured class >=10 frames where possible",
        "composition": [
            {
                "source": "egdb_pg_holdout",
                "status": "pending_ws7_download",
                "max_fraction": 0.35,
                "domain": ["di", "amp"],
                "notes": "Whole tracks held out by track id; CC BY 4.0 with BiasFX2 EULA caveat.",
            },
            {
                "source": "gold_product_set",
                "status": "pending_owner",
                "max_fraction": 0.35,
                "domain": ["mic", "amp", "full_mix"],
                "notes": "20-40 target-repertoire songs, beat-aligned, separate bass; >=20% double-annotated.",
            },
            {
                "source": "owner_fresh_recordings",
                "status": "pending_owner",
                "max_fraction": 0.35,
                "domain": ["mic", "amp"],
                "notes": "New performances, not used in GuitarSet/IDMT/RWC/Guitar-TECHS.",
            },
        ],
        "ineligible": [
            "GuitarSet player-05 (DEV-TEST / prior selection)",
            "EGSet12 test, IDMT test, RWC-P test (DEV-TEST / prior selection)",
            "Guitar-TECHS chord performances (all 68 were used in training; "
            "the remaining 36 raw tracks are scales/technique, not chords)",
        ],
        "stratification": ["source", "domain", "player", "tuning", "quality"],
        "notes": [
            "Do not fabricate a locked set from previously used performances.",
            "EGDB-PG and gold set are filled in WS7/P2 before Commit 28.",
            "The access ledger lives at docs/chord/v2/locked_test_access_ledger.jsonl.",
        ],
    }
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(plan, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    return plan


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data-root", type=Path, default=DEFAULT_DATA)
    parser.add_argument("--splits", type=Path, default=DEFAULT_SPLITS)
    parser.add_argument("--out", type=Path, default=None)
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("freeze-dev-test")
    kfold = sub.add_parser("build-kfold")
    kfold.add_argument("--folds", type=int, default=5)
    kfold.add_argument("--calibration-fraction", type=float, default=0.10)
    sub.add_parser("locked-plan")
    args = parser.parse_args(argv)

    if args.command == "freeze-dev-test":
        out = args.out or DEFAULT_MANIFESTS / "dev_test_manifest.json"
        manifest = freeze_dev_test(args.data_root, args.splits, out)
        print(f"wrote {out}: {manifest['total_windows']} windows {manifest['counts']}")
    elif args.command == "build-kfold":
        out = args.out or DEFAULT_MANIFESTS / "kfold_manifest.json"
        manifest = build_kfold(
            args.data_root,
            args.splits,
            out,
            folds=args.folds,
            calibration_fraction=args.calibration_fraction,
        )
        print(f"wrote {out}: groups={manifest['group_counts']} folds={manifest['fold_windows']}")
    else:
        out = args.out or DEFAULT_MANIFESTS / "locked_test_plan.json"
        locked_test_plan(out)
        print(f"wrote {out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
