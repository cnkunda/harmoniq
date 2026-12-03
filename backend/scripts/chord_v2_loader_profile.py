"""Commit 27 WS6: loader throughput microbenchmark (local CPU/GPU).

Compares the training ``ChordSequence`` against an in-memory ``tf.data``
pipeline on the same feature arrays. This is a proxy for the full training
loader; it isolates batching/augmentation overhead from disk I/O.

Usage (from backend/)::

    python scripts/chord_v2_loader_profile.py --windows 2000 --batches 20 \
        --out ../docs/audit/amt/chord_v2_loader_profile.json
"""

from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path

import numpy as np

_BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(_BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(_BACKEND_DIR))


def summarize_timings(name: str, seconds: float, batches: int, batch_size: int) -> dict:
    return {
        "name": name,
        "batches": batches,
        "batch_size": batch_size,
        "seconds": round(seconds, 4),
        "examples_per_second": round((batches * batch_size) / seconds, 2) if seconds > 0 else 0.0,
    }


def _sample_arrays(windows: int) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    from scripts.chord_v2_splits import DEFAULT_DATA, DEFAULT_SPLITS, iter_fine_tracks

    splits = json.loads(Path(DEFAULT_SPLITS).read_text())["splits"]
    features: list[np.ndarray] = []
    labels: list[np.ndarray] = []
    bass: list[np.ndarray] = []
    total = 0
    for track in iter_fine_tracks(DEFAULT_DATA, splits):
        if track["source"] not in {"guitarset", "rwc", "egset12", "idmt_smt_guitar"}:
            continue
        path = Path(track["file"])
        if not path.is_absolute():
            path = _BACKEND_DIR / path
        with np.load(path, allow_pickle=True) as data:
            f = data["features"].astype(np.float32)
            y = data["labels170"].astype(np.int64)
            b = data["bass_labels"].astype(np.int64)
        features.append(f)
        labels.append(y)
        bass.append(b)
        total += len(f)
        if total >= windows:
            break
    X = np.concatenate(features)[:windows]
    y = np.concatenate(labels)[:windows]
    b = np.concatenate(bass)[:windows]
    return X, y, b


def profile(windows: int = 2000, batch_size: int = 128, batches: int = 20) -> dict:
    import tensorflow as tf
    from scripts.train_chord_170 import ChordSequence

    X, y, b = _sample_arrays(windows)
    n = len(X)
    probabilities = np.full(n, 1.0 / n, dtype=np.float64)
    sequence = ChordSequence(
        X, y, b, probabilities,
        batch_size=batch_size, seed=0, augment=False,
    )
    sequence.__getitem__(0)  # warm-up
    steps = min(batches, len(sequence))
    start = time.perf_counter()
    for index in range(steps):
        sequence[index]
    seq_time = time.perf_counter() - start

    dataset = tf.data.Dataset.from_tensor_slices((X, y)).batch(batch_size).prefetch(tf.data.AUTOTUNE)
    iterator = iter(dataset)
    for _ in range(min(2, steps)):
        next(iterator)
    start = time.perf_counter()
    for _ in range(steps):
        next(iterator)
    tf_time = time.perf_counter() - start
    return {
        "windows": n,
        "sequence": summarize_timings("ChordSequence", seq_time, steps, batch_size),
        "tf_data": summarize_timings("tf.data", tf_time, steps, batch_size),
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--windows", type=int, default=2000)
    parser.add_argument("--batch-size", type=int, default=128)
    parser.add_argument("--batches", type=int, default=20)
    parser.add_argument("--out", type=Path, default=None)
    args = parser.parse_args(argv)
    result = profile(args.windows, args.batch_size, args.batches)
    if args.out:
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(json.dumps(result, indent=2, sort_keys=True) + "\n", encoding="utf-8")
        print(f"wrote {args.out}")
    print(json.dumps(result, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
