"""Commit 27 WS6: content-addressed dataset snapshot for Chord Model v2.

Builds a manifest + dataset card from the feature caches. The manifest records
one row per file (sha256, size, windows, licence/domain tags, split) and a
deterministic snapshot hash. ``--materialize`` writes float16 features into
``backend/data/chord_v2/snapshots/<hash>/features/``; only derived features are
copied, never raw audio.

Usage (from backend/)::

    python scripts/chord_v2_snapshot.py --out-dir ../docs/chord/v2/snapshots
    python scripts/chord_v2_snapshot.py --materialize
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

from scripts.chord_v2_tags import read_tags  # noqa: E402

DEFAULT_DATA = _BACKEND_DIR / "data" / "chord170" / "v2_staging"
DEFAULT_OUT = _BACKEND_DIR.parent / "docs" / "chord" / "v2" / "snapshots"
MATERIALIZE_ROOT = _BACKEND_DIR / "data" / "chord_v2" / "snapshots"

SOURCES = {
    "guitarset": ("fine/guitarset", True),
    "egset12": ("fine/egset12", True),
    "idmt_smt_guitar": ("fine/idmt_smt_guitar", True),
    "rwc": ("fine/rwc", True),
    "guitar_techs": ("guitar_techs/processed/chord170", False),
    "slakh_fine": ("slakh_fine_cqt", True),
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


def _source_dir(data_root: Path, source: str) -> Path:
    directory, _ = SOURCES[source]
    base = data_root / directory
    if (
        not base.exists()
        and source == "guitar_techs"
        and Path(data_root).resolve() == DEFAULT_DATA.resolve()
    ):
        base = _BACKEND_DIR / "data" / directory
    return base


def _read_entry(path: Path, source: str) -> dict | None:
    try:
        with np.load(path, allow_pickle=True) as data:
            if "labels170" in data.files:
                labels = data["labels170"].astype(np.int64)
            elif "labels" in data.files:
                labels = data["labels"].astype(np.int64)
            else:
                return None
            track_id = _decode(data["track_id"]) if "track_id" in data.files else path.stem
            split = _decode(data["split"]) if "split" in data.files else "train"
            has_features = "features" in data.files
            feature_shape = tuple(int(x) for x in data["features"].shape) if has_features else None
    except Exception:
        return None
    tags = read_tags(path, source=source, track_id=track_id)
    return {
        "source": source,
        "track_id": track_id,
        "file": str(path.relative_to(_BACKEND_DIR)) if path.is_relative_to(_BACKEND_DIR) else str(path),
        "sha256": _sha256(path),
        "bytes": path.stat().st_size,
        "windows": int(labels.shape[0]),
        "feature_shape": feature_shape,
        "features_available": has_features,
        "split": split,
        "license_class": tags["license_class"],
        "domain": tags["domain"],
        "performance_id": tags["performance_id"],
        "feature_version": tags["feature_version"],
        "n_rate": float(np.mean(labels == 168)) if labels.size else 0.0,
        "x_rate": float(np.mean(labels == 169)) if labels.size else 0.0,
    }


def collect_entries(data_root: Path, *, include_slakh: bool = True) -> list[dict]:
    entries: list[dict] = []
    for source, (_, chunked) in SOURCES.items():
        if source == "slakh_fine" and not include_slakh:
            continue
        base = _source_dir(data_root, source)
        pattern = "**/*.npz" if chunked else "*.npz"
        for path in sorted(base.glob(pattern)):
            entry = _read_entry(path, source)
            if entry is not None:
                entries.append(entry)
    return entries


def snapshot_hash(entries: list[dict], config: dict) -> str:
    lines = "\n".join(
        f"{entry['sha256']}  {entry['file']}" for entry in sorted(entries, key=lambda x: x["file"])
    )
    payload = json.dumps(config, sort_keys=True) + "\n" + lines
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


def build_snapshot(
    data_root: Path,
    out_dir: Path,
    *,
    include_slakh: bool = True,
    materialize: bool = False,
    materialize_root: Path = MATERIALIZE_ROOT,
) -> dict:
    entries = collect_entries(data_root, include_slakh=include_slakh)
    if not entries:
        raise ValueError(f"no feature entries found under {data_root}")
    config = {"include_slakh": include_slakh, "sources": sorted(SOURCES)}
    digest = snapshot_hash(entries, config)
    counts = {
        "entries": len(entries),
        "windows": sum(e["windows"] for e in entries),
        "bytes": sum(e["bytes"] for e in entries),
        "by_source": dict(Counter(e["source"] for e in entries)),
        "windows_by_source": {
            source: sum(e["windows"] for e in entries if e["source"] == source)
            for source in sorted({e["source"] for e in entries})
        },
        "by_license": dict(Counter(e["license_class"] for e in entries)),
        "windows_by_license": {
            license_class: sum(e["windows"] for e in entries if e["license_class"] == license_class)
            for license_class in sorted({e["license_class"] for e in entries})
        },
        "by_domain": dict(Counter(e["domain"] for e in entries)),
        "by_split": dict(Counter(e["split"] for e in entries)),
        "features_available": sum(1 for e in entries if e["features_available"]),
    }
    manifest = {
        "name": "chord_v2_snapshot",
        "snapshot_hash": digest,
        "feature_version": "cqt144-hop0.1-l1-v1",
        "config": config,
        "counts": counts,
        "entries": entries,
    }
    target = out_dir / digest
    target.mkdir(parents=True, exist_ok=True)
    (target / "manifest.json").write_text(
        json.dumps(manifest, indent=2, sort_keys=True) + "\n", encoding="utf-8"
    )
    (target / "dataset_card.md").write_text(_dataset_card(manifest), encoding="utf-8")

    materialized = 0
    if materialize:
        materialized = _materialize(entries, materialize_root / digest)
        manifest["materialized_features"] = materialized
        materialized_path = materialize_root / digest
        manifest["materialized_root"] = (
            str(materialized_path.relative_to(_BACKEND_DIR))
            if materialized_path.is_relative_to(_BACKEND_DIR)
            else str(materialized_path)
        )
        (target / "manifest.json").write_text(
            json.dumps(manifest, indent=2, sort_keys=True) + "\n", encoding="utf-8"
        )
    return manifest


def _materialize(entries: list[dict], target_root: Path) -> int:
    count = 0
    for entry in entries:
        if not entry["features_available"]:
            continue
        source_path = Path(entry["file"])
        if not source_path.is_absolute():
            source_path = _BACKEND_DIR / source_path
        out_dir = target_root / "features" / entry["source"]
        out_dir.mkdir(parents=True, exist_ok=True)
        out_path = out_dir / f"{entry['track_id']}.npz"
        with np.load(source_path, allow_pickle=True) as data:
            payload = {key: data[key] for key in data.files if key != "features"}
            payload["features"] = data["features"].astype(np.float16)
        np.savez_compressed(out_path, **payload)
        count += 1
    return count


def _dataset_card(manifest: dict) -> str:
    c = manifest["counts"]
    lines = [
        "# Chord Model v2 — Dataset Snapshot",
        "",
        f"Snapshot hash: `{manifest['snapshot_hash']}`",
        f"Feature version: `{manifest['feature_version']}`",
        f"Entries: {c['entries']} · Windows: {c['windows']:,} · Bytes: {c['bytes']:,}",
        "",
        "## By source",
        "",
        "| Source | Files | Windows |",
        "| --- | ---: | ---: |",
    ]
    for source in sorted(c["by_source"]):
        lines.append(f"| {source} | {c['by_source'][source]} | {c['windows_by_source'][source]:,} |")
    lines += [
        "",
        "## By licence class",
        "",
        "| Class | Files | Windows |",
        "| --- | ---: | ---: |",
    ]
    for license_class in sorted(c["by_license"]):
        lines.append(
            f"| {license_class} | {c['by_license'][license_class]} | "
            f"{c['windows_by_license'][license_class]:,} |"
        )
    lines += [
        "",
        "## By domain",
        "",
        "| Domain | Files |",
        "| --- | ---: |",
    ]
    for domain in sorted(c["by_domain"]):
        lines.append(f"| {domain} | {c['by_domain'][domain]} |")
    lines += [
        "",
        "## Notes",
        "",
        "- Features are derived CQT only; no raw audio is included.",
        "- The manifest is content-addressed (sha256 per file + snapshot hash).",
        "- Guitar-TECHS sidecars in the local mirror carry labels but not fine "
        "features; they are marked `features_available: false`.",
        "- `slakh_fine` is included only when present and requested.",
        "",
    ]
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data-root", type=Path, default=DEFAULT_DATA)
    parser.add_argument("--out-dir", type=Path, default=DEFAULT_OUT)
    parser.add_argument("--no-slakh", action="store_true")
    parser.add_argument("--materialize", action="store_true")
    args = parser.parse_args(argv)
    manifest = build_snapshot(
        args.data_root,
        args.out_dir,
        include_slakh=not args.no_slakh,
        materialize=args.materialize,
    )
    print(json.dumps({
        "snapshot_hash": manifest["snapshot_hash"],
        "counts": manifest["counts"],
        "materialized": manifest.get("materialized_features"),
    }, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
