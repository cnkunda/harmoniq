"""Commit 27 WS10: transposition test-time augmentation (TTA) pilot.

Rolls the CQT bins by k semitones (2 bins/semitone), runs the context model,
maps the chord/bass classes back, and averages probabilities. Reports exact /
macro on a small DEV-TEST window subset.

Usage (from backend/)::

    python research/chord_v2/transposition_tta.py \
      --checkpoint data/chord170/v2_staging/checkpoints/context-s96-b3-s2-ft-ft-synth/best.keras \
      --context-frames 96 --max-windows 120 --shifts -1,1 \
      --out ../docs/audit/amt/chord_v2_transposition_tta.json
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import numpy as np

_BACKEND_DIR = Path(__file__).resolve().parents[2]
if str(_BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(_BACKEND_DIR))

from app.chord_vocab_170 import (  # noqa: E402
    BASS_VOCAB,
    N_IDX_170,
    NUM_CLASSES_170,
    X_IDX_170,
)
from scripts.chord_v2_btc_baseline import resolve_audio  # noqa: E402


def shift_chord_index(index: int, shift: int) -> int:
    index = int(index)
    shift = int(shift) % 12
    if index >= N_IDX_170:
        return index
    quality, root = divmod(index, 12)
    return quality * 12 + ((root + shift) % 12)


def shift_bass_index(index: int, shift: int) -> int:
    index = int(index)
    if index >= 12:
        return index
    return (index + int(shift)) % 12


def map_probs_back(probs: np.ndarray, shift: int) -> np.ndarray:
    """Map a transposed prediction distribution back to the original root."""
    probs = np.asarray(probs, dtype=np.float64)
    out = np.zeros_like(probs)
    for source in range(probs.shape[-1]):
        target = shift_chord_index(source, -int(shift))
        out[..., target] = probs[..., source]
    return out.astype(np.float32)


def map_bass_probs_back(probs: np.ndarray, shift: int) -> np.ndarray:
    probs = np.asarray(probs, dtype=np.float64)
    out = np.zeros_like(probs)
    for source in range(probs.shape[-1]):
        target = shift_bass_index(source, -int(shift))
        out[..., target] = probs[..., source]
    return out.astype(np.float32)


def average_probs(items: list[np.ndarray]) -> np.ndarray:
    return np.mean(np.stack(items, axis=0), axis=0).astype(np.float32)


def run(checkpoint: Path, context_frames: int, max_windows: int, shifts: list[int], batch_size: int) -> dict:
    from scripts import chord_data_v2 as data
    from scripts.chord_context import build_segment_index, context_batch
    from scripts.eval_chord_170 import load_model
    from scripts.eval_chord_v2 import frame_metrics

    source_dirs = {
        "guitarset": _BACKEND_DIR / "data" / "chord170" / "v2_eval" / "guitarset",
        "egset12": _BACKEND_DIR / "data" / "chord170" / "v2_eval" / "egset12",
        "idmt_smt_guitar": _BACKEND_DIR / "data" / "chord170" / "v2_eval" / "idmt_smt_guitar",
        "rwc": _BACKEND_DIR / "data" / "chord170" / "v2_eval" / "rwc",
    }
    features, labels, offsets = [], [], []
    cursor = 0
    for name, directory in source_dirs.items():
        loaded = data.load_dataset_dir_170(directory, "test", source=name, crop_window=16)
        if len(loaded["labels170"]) == 0:
            continue
        remaining = max_windows - cursor
        if remaining <= 0:
            break
        take = min(remaining, len(loaded["labels170"]))
        features.append(loaded["features"][:take])
        labels.append(loaded["labels170"][:take])
        for start, n_tracks, track_id in loaded["track_offsets"]:
            if start >= take:
                break
            n = min(n_tracks, take - start)
            offsets.append((cursor + start, n, track_id))
        cursor += take
    X = np.concatenate(features)[:max_windows]
    y = np.concatenate(labels)[:max_windows]
    offsets = [(start, min(n, max_windows - start), tid) for start, n, tid in offsets if start < max_windows]
    model = load_model(checkpoint)
    segment_index = build_segment_index(offsets, len(X))
    indices = np.arange(len(X))

    def predict_with_shift(shift: int) -> np.ndarray:
        X_roll = np.roll(X, shift * 2, axis=2)
        batch = context_batch(X_roll, None, None, offsets, segment_index, indices, context_frames)
        outputs = model.predict(batch["features"], batch_size=batch_size, verbose=0)
        probs = np.asarray(outputs["chord_probs"], dtype=np.float32)
        centres = batch["center_index"]
        picked = probs[np.arange(len(indices)), centres]
        return map_probs_back(picked, shift) if shift else picked

    original = predict_with_shift(0)
    variants = [original] + [predict_with_shift(shift) for shift in shifts]
    tta = average_probs(variants)
    original_pred = original.argmax(axis=1)
    tta_pred = tta.argmax(axis=1)
    return {
        "checkpoint": str(checkpoint),
        "windows": int(len(y)),
        "shifts": shifts,
        "original": frame_metrics(y, original_pred),
        "tta": frame_metrics(y, tta_pred),
        "delta_exact": float(np.mean(y == tta_pred) - np.mean(y == original_pred)),
        "delta_macro_min_support": frame_metrics(y, tta_pred)["macro_min_support"] - frame_metrics(y, original_pred)["macro_min_support"],
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--checkpoint", type=Path, required=True)
    parser.add_argument("--context-frames", type=int, default=96)
    parser.add_argument("--max-windows", type=int, default=120)
    parser.add_argument("--shifts", default="-1,1")
    parser.add_argument("--batch-size", type=int, default=32)
    parser.add_argument("--out", type=Path, default=None)
    args = parser.parse_args(argv)
    shifts = [int(item) for item in args.shifts.split(",") if item.strip()]
    result = run(args.checkpoint, args.context_frames, args.max_windows, shifts, args.batch_size)
    if args.out:
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(json.dumps(result, indent=2, sort_keys=True) + "\n", encoding="utf-8")
        print(f"wrote {args.out}")
    print(json.dumps(result, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
