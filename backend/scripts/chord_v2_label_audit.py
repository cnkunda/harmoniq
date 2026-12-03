"""Commit 27 WS7: cheap label-noise audit on DEV-TEST windows.

Compares dataset labels with two independent systems:
- 170-class chroma templates (all windows),
- BTC 170 where a cached prediction exists (12-track subset).

A window is a **high-priority** review candidate when chroma and BTC agree with
each other but disagree with the dataset label (≥2 systems vs the label). A
single-system disagreement is low priority. Nothing is relabelled.

Usage (from backend/)::

    python scripts/chord_v2_label_audit.py --out ../docs/audit/amt/chord_v2_label_audit.json
"""

from __future__ import annotations

import argparse
import json
import sys
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np

_BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(_BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(_BACKEND_DIR))

from app.chord_vocab_170 import (  # noqa: E402
    CHORD_TO_IDX_170,
    CHORD_VOCAB_170,
    N_IDX_170,
    QUALITIES_14,
)
from scripts.chord_v2_chroma_baseline import build_templates, predict_window  # noqa: E402
from scripts.chord_v2_splits import DEFAULT_DATA, DEFAULT_SPLITS, iter_fine_tracks  # noqa: E402

CACHE_ROOT = _BACKEND_DIR / "data" / "chord170" / "v2_btc_cache"


def _cache_path(cache_dir: Path, source: str, track_id: str) -> Path:
    return cache_dir / source / f"{track_id}.npz"


def audit_windows(
    labels: np.ndarray,
    chroma_pred: np.ndarray,
    btc_pred: np.ndarray | None = None,
    *,
    limit: int = 0,
) -> list[dict]:
    """Return ranked review candidates for one track."""
    findings: list[dict] = []
    for index, (truth, chroma) in enumerate(zip(labels.tolist(), chroma_pred.tolist())):
        btc = int(btc_pred[index]) if btc_pred is not None else None
        high = btc is not None and chroma == btc and truth != chroma
        low = truth != chroma
        if not high and not low:
            continue
        findings.append({
            "window": index,
            "label": CHORD_VOCAB_170[int(truth)],
            "chroma": CHORD_VOCAB_170[int(chroma)],
            "btc": CHORD_VOCAB_170[int(btc)] if btc is not None else None,
            "priority": "high" if high else "low",
            "reason": "chroma+btc_agree_vs_label" if high else "chroma_vs_label",
        })
    findings.sort(key=lambda item: (item["priority"] != "high", item["window"]))
    return findings[:limit] if limit else findings


def _resolve(path: str) -> Path:
    p = Path(path)
    return p if p.is_absolute() else _BACKEND_DIR / p


def run(limit: int = 200) -> dict:
    splits = json.loads(Path(DEFAULT_SPLITS).read_text())["splits"]
    _, templates = build_templates(QUALITIES_14)
    tracks = [t for t in iter_fine_tracks(DEFAULT_DATA, splits) if t["split"] == "test"]
    per_source: dict[str, dict] = {}
    review: list[dict] = []
    for track in tracks:
        with np.load(_resolve(track["file"]), allow_pickle=True) as data:
            features = data["features"].astype(np.float32)
            labels = data["labels170"].astype(np.int64)
        chroma = np.array([predict_window(window, templates) for window in features], dtype=np.int64)
        chroma = np.array([CHORD_TO_IDX_170.get(CHORD_VOCAB_170[int(i)], N_IDX_170) for i in chroma], dtype=np.int64)
        btc_path = _cache_path(CACHE_ROOT, track["source"], track["track_id"])
        btc = None
        if btc_path.exists():
            with np.load(btc_path) as data:
                btc = data["pred"].astype(np.int64)
        findings = audit_windows(labels, chroma, btc, limit=limit)
        bucket = per_source.setdefault(track["source"], {"windows": 0, "high": 0, "low": 0, "tracks_with_flags": 0})
        bucket["windows"] += len(labels)
        bucket["high"] += sum(1 for f in findings if f["priority"] == "high")
        bucket["low"] += sum(1 for f in findings if f["priority"] == "low")
        if findings:
            bucket["tracks_with_flags"] += 1
        for finding in findings[:20]:
            review.append({
                "source": track["source"],
                "track_id": track["track_id"],
                **finding,
            })
    review.sort(key=lambda item: (item["priority"] != "high", item["source"], item["track_id"], item["window"]))
    return {
        "tracks": len(tracks),
        "btc_cached_tracks": sum(
            1 for t in tracks if _cache_path(CACHE_ROOT, t["source"], t["track_id"]).exists()
        ),
        "per_source": per_source,
        "review_queue": review[:limit],
        "notes": [
            "High priority = chroma and BTC agree with each other against the label.",
            "BTC is cached for a 12-track subset only; most low-priority flags are chroma-only.",
            "No labels were changed.",
        ],
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--limit", type=int, default=200)
    parser.add_argument("--out", type=Path, default=None)
    args = parser.parse_args(argv)
    result = run(args.limit)
    if args.out:
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(json.dumps(result, indent=2, sort_keys=True) + "\n", encoding="utf-8")
        print(f"wrote {args.out}")
    print(json.dumps({"tracks": result["tracks"], "btc_cached_tracks": result["btc_cached_tracks"],
                      "per_source": result["per_source"]}, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
