"""Commit 27 WS5: BTC 170 reference baseline on DEV-TEST (research-only).

BTC is a reference system, not a teacher for the CLEAN arm. Runs are cached
per track so a capped local subset can be extended without recomputation.

Usage (from backend/)::

    python scripts/chord_v2_btc_baseline.py --limit-per-source 4 \
        --out ../docs/audit/amt/chord_v2_btc_baseline.json
"""

from __future__ import annotations

import argparse
import json
import sys
from collections import Counter
from pathlib import Path

import numpy as np

_BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(_BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(_BACKEND_DIR))

from app.chord_vocab_170 import map_170_to_mirex25  # noqa: E402
from scripts.btc_teacher import BTC_INDEX_TO_170, BtcTeacher  # noqa: E402
from scripts.chord_v2_splits import DEFAULT_DATA, DEFAULT_SPLITS, iter_fine_tracks  # noqa: E402
from scripts.eval_chord_v2 import frame_metrics  # noqa: E402

RAW_ROOT = _BACKEND_DIR / "data"


def resolve_audio(source: str, track_id: str) -> Path | None:
    """Best-effort local audio path for a fine track id."""
    if source == "guitarset":
        path = RAW_ROOT / "guitarset" / "raw" / "audio_mono-mix" / f"{track_id}_mix.wav"
        return path if path.exists() else None
    if source == "egset12":
        path = RAW_ROOT / "egset12" / "raw" / f"{track_id}.wav"
        return path if path.exists() else None
    if source == "rwc":
        path = RAW_ROOT / "rwc" / "raw" / "audio" / "RWC-P" / f"{track_id}.wav"
        return path if path.exists() else None
    if source == "idmt_smt_guitar":
        for path in sorted((RAW_ROOT / "idmt_smt_guitar" / "raw" / "audio" / "dataset4").rglob("audio/*.wav")):
            if track_id.endswith(path.stem) or path.stem.endswith(track_id):
                return path
    return None


def pick_center_predictions(probs: np.ndarray, centers: np.ndarray, time_unit: float) -> np.ndarray:
    """Pick the frame prediction nearest each fine-window centre."""
    if probs.size == 0:
        return np.full(len(centers), 168, dtype=np.int64)
    indices = np.clip(np.round(np.asarray(centers) / time_unit).astype(int), 0, len(probs) - 1)
    btc_argmax = np.argmax(probs[indices], axis=1)
    return BTC_INDEX_TO_170[btc_argmax].astype(np.int64)


def _cache_path(cache_dir: Path, source: str, track_id: str) -> Path:
    return cache_dir / source / f"{track_id}.npz"


def predict_track(teacher: BtcTeacher, audio: Path, centers: np.ndarray, cache: Path) -> np.ndarray:
    if cache.exists():
        with np.load(cache) as data:
            return data["pred"].astype(np.int64)
    probs, time_unit = teacher.predict_frame_probs(audio)
    pred = pick_center_predictions(probs, centers, time_unit)
    cache.parent.mkdir(parents=True, exist_ok=True)
    np.savez_compressed(cache, pred=pred)
    return pred


def evaluate(data_root: Path, splits_path: Path, *, limit_per_source: int, cache_dir: Path) -> dict:
    splits = json.loads(Path(splits_path).read_text())["splits"]
    tracks = [t for t in iter_fine_tracks(data_root, splits) if t["split"] == "test"]
    selected = []
    counts: Counter = Counter()
    for track in tracks:
        if counts[track["source"]] >= limit_per_source:
            continue
        audio = resolve_audio(track["source"], track["track_id"])
        if audio is None:
            continue
        selected.append(track)
        counts[track["source"]] += 1
    teacher = BtcTeacher(device="cpu")
    truth_all: list[int] = []
    pred_all: list[int] = []
    per_track: list[dict] = []
    for track in selected:
        path = Path(track["file"])
        if not path.is_absolute():
            path = _BACKEND_DIR / path
        with np.load(path, allow_pickle=True) as data:
            truth = data["labels170"].astype(np.int64)
            centers = data["center_times"].astype(np.float64)
        audio = resolve_audio(track["source"], track["track_id"])
        pred = predict_track(teacher, audio, centers, _cache_path(cache_dir, track["source"], track["track_id"]))
        truth_all.extend(truth.tolist())
        pred_all.extend(pred.tolist())
        metrics = frame_metrics(truth, pred)
        per_track.append({"source": track["source"], "track_id": track["track_id"], **metrics})
    truth_arr = np.asarray(truth_all, dtype=np.int64)
    pred_arr = np.asarray(pred_all, dtype=np.int64)
    overall = frame_metrics(truth_arr, pred_arr)
    mirex = frame_metrics(
        np.array([map_170_to_mirex25(int(x)) for x in truth_arr], dtype=np.int64),
        np.array([map_170_to_mirex25(int(x)) for x in pred_arr], dtype=np.int64),
    )
    return {
        "system": "btc_170",
        "licence": "research-only (see LICENCE_TRACKS.md)",
        "tracks": len(selected),
        "by_source": dict(Counter(t["source"] for t in selected)),
        "overall_170": overall,
        "overall_mirex25": mirex,
        "per_track": per_track,
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data-root", type=Path, default=DEFAULT_DATA)
    parser.add_argument("--splits", type=Path, default=DEFAULT_SPLITS)
    parser.add_argument("--limit-per-source", type=int, default=4)
    parser.add_argument("--cache-dir", type=Path, default=_BACKEND_DIR / "data" / "chord170" / "v2_btc_cache")
    parser.add_argument("--out", type=Path, default=None)
    args = parser.parse_args(argv)
    result = evaluate(
        args.data_root,
        args.splits,
        limit_per_source=args.limit_per_source,
        cache_dir=args.cache_dir,
    )
    if args.out:
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(json.dumps(result, indent=2, sort_keys=True) + "\n", encoding="utf-8")
        print(f"wrote {args.out}")
    print(
        f"BTC tracks={result['tracks']} by_source={result['by_source']} "
        f"exact170={result['overall_170']['exact']:.3f} "
        f"macro170={result['overall_170']['macro_full']:.3f} "
        f"exact25={result['overall_mirex25']['exact']:.3f}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
