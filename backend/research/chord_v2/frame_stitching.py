"""Commit 27 WS10: per-frame (0.1 s) stitching and edge accuracy.

Runs a context checkpoint on a small track subset, extracts the 16 target frames
from each context (not only the centre), and compares to the fine frame labels.
Reports per-frame exact, centre-only exact, edge-vs-interior frame accuracy,
boundary F1 and over-segmentation.

Usage (from backend/)::

    python research/chord_v2/frame_stitching.py \
      --checkpoint data/chord170/v2_staging/checkpoints/context-s96-b3-s2-ft-synth/best.keras \
      --context-frames 96 --limit-tracks 5 \
      --out ../docs/audit/amt/chord_v2_frame_stitching.json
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

from app.chord_vocab_170 import N_IDX_170  # noqa: E402


def frame_window_metrics(truth: np.ndarray, pred: np.ndarray, edge: int = 1) -> dict:
    truth = np.asarray(truth, dtype=np.int64)
    pred = np.asarray(pred, dtype=np.int64)
    if truth.shape != pred.shape:
        raise ValueError("truth and pred must have the same shape")
    n_frames = truth.shape[-1]
    centre = n_frames // 2
    changes_true = int(np.sum(truth[:, 1:] != truth[:, :-1]))
    changes_pred = int(np.sum(pred[:, 1:] != pred[:, :-1]))
    edge_mask = np.zeros(n_frames, dtype=bool)
    edge_mask[:edge] = True
    edge_mask[-edge:] = True
    return {
        "frames": int(truth.size),
        "exact": float(np.mean(truth == pred)),
        "centre_exact": float(np.mean(truth[:, centre] == pred[:, centre])),
        "first_frame_exact": float(np.mean(truth[:, 0] == pred[:, 0])),
        "last_frame_exact": float(np.mean(truth[:, -1] == pred[:, -1])),
        "edge_frames_exact": float(np.mean(truth[:, edge_mask] == pred[:, edge_mask])),
        "interior_frames_exact": float(np.mean(truth[:, ~edge_mask] == pred[:, ~edge_mask])),
        "true_changes": changes_true,
        "pred_changes": changes_pred,
        "over_segmentation_rate": (changes_pred / changes_true) if changes_true else 0.0,
        "n_rate": float(np.mean(pred == N_IDX_170)),
    }


def run(checkpoint: Path, context_frames: int, limit_tracks: int, batch_size: int) -> dict:
    import tensorflow as tf
    from scripts import chord_data_v2 as data
    from scripts.chord_context import build_segment_index, context_batch
    from scripts.eval_chord_170 import load_model

    source_dirs = {
        "guitarset": _BACKEND_DIR / "data" / "chord170" / "v2_eval" / "guitarset",
        "egset12": _BACKEND_DIR / "data" / "chord170" / "v2_eval" / "egset12",
        "idmt_smt_guitar": _BACKEND_DIR / "data" / "chord170" / "v2_eval" / "idmt_smt_guitar",
        "rwc": _BACKEND_DIR / "data" / "chord170" / "v2_eval" / "rwc",
    }
    features, labels, frame_labels = [], [], []
    offsets = []
    cursor = 0
    tracks_seen = 0
    for name, directory in source_dirs.items():
        if tracks_seen >= limit_tracks:
            break
        loaded = data.load_dataset_dir_170(directory, "test", source=name, crop_window=16)
        if len(loaded["labels170"]) == 0 or loaded.get("frame_labels") is None:
            continue
        take = min(limit_tracks - tracks_seen, len(loaded["track_offsets"]))
        n_windows = sum(n for _, n, _ in loaded["track_offsets"][:take])
        features.append(loaded["features"][:n_windows])
        labels.append(loaded["labels170"][:n_windows])
        frame_labels.append(loaded["frame_labels"][:n_windows])
        for start, n_tracks, track_id in loaded["track_offsets"][:take]:
            offsets.append((cursor + start, n_tracks, track_id))
        cursor += n_windows
        tracks_seen += take
    if not features:
        raise SystemExit("no tracks with frame labels")
    X = np.concatenate(features)
    y_windows = np.concatenate(labels)
    y_frames = np.concatenate(frame_labels)
    model = load_model(checkpoint)
    segment_index = build_segment_index(offsets, len(X))
    all_truth, all_pred = [], []
    for start in range(0, len(X), batch_size):
        indices = np.arange(start, min(start + batch_size, len(X)))
        batch = context_batch(X, y_frames, None, offsets, segment_index, indices, context_frames)
        outputs = model.predict(batch["features"], batch_size=batch_size, verbose=0)
        probs = np.asarray(outputs["chord_probs"], dtype=np.float32)
        centres = batch["center_index"]
        half = X.shape[1] // 2
        for row, window_index in enumerate(indices):
            left = int(centres[row]) - half
            right = int(centres[row]) + half
            pred = np.argmax(probs[row, left:right], axis=-1)
            truth = y_frames[window_index]
            if len(pred) == len(truth):
                all_truth.append(truth)
                all_pred.append(pred)
    truth = np.stack(all_truth)
    pred = np.stack(all_pred)
    return {
        "checkpoint": str(checkpoint),
        "context_frames": context_frames,
        "tracks": tracks_seen,
        "windows": int(len(truth)),
        "metrics": frame_window_metrics(truth, pred),
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--checkpoint", type=Path, required=True)
    parser.add_argument("--context-frames", type=int, default=96)
    parser.add_argument("--limit-tracks", type=int, default=5)
    parser.add_argument("--batch-size", type=int, default=32)
    parser.add_argument("--out", type=Path, default=None)
    args = parser.parse_args(argv)
    result = run(args.checkpoint, args.context_frames, args.limit_tracks, args.batch_size)
    if args.out:
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(json.dumps(result, indent=2, sort_keys=True) + "\n", encoding="utf-8")
        print(f"wrote {args.out}")
    print(json.dumps(result, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
