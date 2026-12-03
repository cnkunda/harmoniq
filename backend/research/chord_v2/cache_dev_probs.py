"""Commit 27 WS10/WS11: cache DEV-TEST window probabilities for levers.

Runs an existing context checkpoint on the frozen DEV-TEST and writes per-window
chord/bass/inversion probabilities plus labels, centre times, track ids, and
offsets. Later lever/risk-coverage scripts consume this cache without re-running
the model.

Usage (from backend/)::

    python research/chord_v2/cache_dev_probs.py \
      --checkpoint data/chord170/v2_staging/checkpoints/context-s96-b3-s2-ft-synth/best.keras \
      --context-frames 96 \
      --out data/chord170/v2_probs/s96_synth.npz
"""

from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path

import numpy as np

_BACKEND_DIR = Path(__file__).resolve().parents[2]
if str(_BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(_BACKEND_DIR))

SOURCES = {
    "guitarset": "guitarset",
    "egset12": "egset12",
    "idmt_smt_guitar": "idmt_smt_guitar",
    "rwc": "rwc",
}


def load_data(data_root: Path, split: str = "test", sources: dict | None = None):
    from scripts import chord_data_v2 as data

    features, labels, bass = [], [], []
    centers, track_ids, sources = [], [], []
    offsets: list[tuple[int, int, str]] = []
    cursor = 0
    for name, directory in (sources or SOURCES).items():
        loaded = data.load_dataset_dir_170(
            data_root / directory, split, source=name, crop_window=16
        )
        if len(loaded["labels170"]) == 0:
            continue
        features.append(loaded["features"])
        labels.append(loaded["labels170"])
        bass.append(loaded["bass_labels"])
        centers.append(loaded["center_times"])
        track_ids.extend(loaded["track_ids"])
        sources.extend([name] * len(loaded["labels170"]))
        for start, n_tracks, track_id in loaded.get("track_offsets", []):
            offsets.append((cursor + start, n_tracks, track_id))
        cursor += len(loaded["labels170"])
    return {
        "features": np.concatenate(features),
        "labels": np.concatenate(labels),
        "bass": np.concatenate(bass),
        "centers": np.concatenate(centers),
        "track_ids": track_ids,
        "sources": sources,
        "offsets": offsets,
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--checkpoint", type=Path, required=True)
    parser.add_argument("--context-frames", type=int, default=96)
    parser.add_argument("--data-root", type=Path, default=_BACKEND_DIR / "data" / "chord170" / "v2_eval")
    parser.add_argument("--batch-size", type=int, default=128)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args(argv)

    from scripts.eval_chord_170 import load_model, predict_context_outputs

    data = load_data(args.data_root)
    start = time.perf_counter()
    model = load_model(args.checkpoint)
    outputs = predict_context_outputs(
        model, data["features"], data["offsets"], args.context_frames, args.batch_size
    )
    elapsed = time.perf_counter() - start
    args.out.parent.mkdir(parents=True, exist_ok=True)
    np.savez_compressed(
        args.out,
        chord_probs=np.asarray(outputs["chord_probs"], dtype=np.float32),
        bass_probs=np.asarray(outputs.get("bass_probs", np.zeros((len(data["labels"]), 13))), dtype=np.float32),
        inversion_probs=np.asarray(outputs.get("inversion_probs", np.zeros((len(data["labels"]), 5))), dtype=np.float32),
        labels=data["labels"].astype(np.int64),
        bass=data["bass"].astype(np.int64),
        centers=data["centers"].astype(np.float64),
        track_ids=np.asarray(data["track_ids"]),
        sources=np.asarray(data["sources"]),
        offsets=np.asarray(data["offsets"], dtype=object),
    )
    print(json.dumps({
        "out": str(args.out),
        "windows": int(len(data["labels"])),
        "context_frames": args.context_frames,
        "seconds": round(elapsed, 2),
    }, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
