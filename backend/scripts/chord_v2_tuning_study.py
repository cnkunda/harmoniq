"""Commit 27 WS8: tuning-offset study across local sources.

Estimates the sub-semitone tuning offset with ``librosa.estimate_tuning`` on a
stratified sample. This informs whether inference should compensate for tuning;
it does not build variants yet.

Usage (from backend/)::

    python scripts/chord_v2_tuning_study.py --per-source 10 \
        --out ../docs/audit/amt/chord_v2_tuning_study.json
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import numpy as np

_BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(_BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(_BACKEND_DIR))

DATA_ROOT = _BACKEND_DIR / "data"


def _audio_paths(source: str, limit: int) -> list[Path]:
    if source == "guitarset":
        paths = sorted((DATA_ROOT / "guitarset" / "raw" / "audio_mono-mix").glob("*_mix.wav"))
    elif source == "egset12":
        paths = sorted((DATA_ROOT / "egset12" / "raw").glob("*.wav"))
    elif source == "idmt_smt_guitar":
        paths = sorted((DATA_ROOT / "idmt_smt_guitar" / "raw" / "audio" / "dataset4").rglob("audio/*.wav"))
    elif source == "rwc":
        paths = sorted((DATA_ROOT / "rwc" / "raw" / "audio" / "RWC-P").glob("*.wav"))
    elif source == "youtube_crawl":
        root = DATA_ROOT / "youtube_crawl"
        paths = sorted(list(root.rglob("*.wav")) + list(root.rglob("*.mp3")))
    else:
        raise ValueError(f"unknown source: {source}")
    return paths[:limit]


def estimate_file(path: Path) -> float | None:
    import librosa

    try:
        y, sr = librosa.load(str(path), sr=22050, mono=True, duration=30.0)
    except Exception:
        return None
    if y.size == 0:
        return None
    return float(librosa.estimate_tuning(y=y, sr=sr) * 100.0)


def summarize(values: list[float]) -> dict:
    if not values:
        return {"count": 0}
    arr = np.asarray(values, dtype=np.float64)
    return {
        "count": int(arr.size),
        "mean_cents": round(float(arr.mean()), 3),
        "std_cents": round(float(arr.std(ddof=1)) if arr.size > 1 else 0.0, 3),
        "min_cents": round(float(arr.min()), 3),
        "p05_cents": round(float(np.quantile(arr, 0.05)), 3),
        "p50_cents": round(float(np.quantile(arr, 0.50)), 3),
        "p95_cents": round(float(np.quantile(arr, 0.95)), 3),
        "max_cents": round(float(arr.max()), 3),
        "fraction_abs_gt_25_cents": round(float(np.mean(np.abs(arr) > 25)), 3),
        "fraction_abs_gt_50_cents": round(float(np.mean(np.abs(arr) > 50)), 3),
    }


def run(per_source: int) -> dict:
    sources = ["guitarset", "egset12", "idmt_smt_guitar", "rwc", "youtube_crawl"]
    result: dict = {"per_source": {}, "overall": {}}
    all_values: list[float] = []
    for source in sources:
        values = []
        for path in _audio_paths(source, per_source):
            value = estimate_file(path)
            if value is not None:
                values.append(value)
        all_values.extend(values)
        result["per_source"][source] = {"summary": summarize(values), "files": values}
    result["overall"] = summarize(all_values)
    return result


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--per-source", type=int, default=10)
    parser.add_argument("--out", type=Path, default=None)
    args = parser.parse_args(argv)
    result = run(args.per_source)
    if args.out:
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(json.dumps(result, indent=2, sort_keys=True) + "\n", encoding="utf-8")
        print(f"wrote {args.out}")
    for source, payload in result["per_source"].items():
        print(source, payload["summary"])
    print("overall", result["overall"])
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
