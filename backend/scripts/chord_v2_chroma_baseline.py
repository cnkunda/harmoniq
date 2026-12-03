"""Commit 27 WS5: plain chroma-template floors on the cached fine features.

Two floors, no neural model:

- ``restricted``: the production chroma vocabulary (maj, min, 7, maj7, min7)
  evaluated in MIREX-25 space.
- ``vocab170``: all 14 qualities, evaluated in the 170 space.

Chroma is folded from the cached 144-bin CQT (24 bins/octave, 2 bins/semitone):
pitch class = floor((bin % 24) / 2) % 12. This is the same harmonic content as
``librosa.feature.chroma_cqt`` without re-decoding audio.

Usage (from backend/)::

    python scripts/chord_v2_chroma_baseline.py --out ../docs/audit/amt/chord_v2_chroma_baseline.json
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
    QUALITIES_14,
    QUALITY_INTERVALS_170,
    ROOTS_12,
    N_IDX_170,
    X_IDX_170,
    map_170_to_mirex25,
)
from scripts.chord_v2_splits import DEFAULT_DATA, DEFAULT_SPLITS, iter_fine_tracks  # noqa: E402
from scripts.eval_chord_v2 import frame_metrics  # noqa: E402

RESTRICTED_QUALITIES = ["maj", "min", "7", "maj7", "min7"]


def fold_cqt_to_chroma(features: np.ndarray) -> np.ndarray:
    """Fold ``(..., 144)`` CQT bins into ``(..., 12)`` pitch-class chroma."""
    features = np.asarray(features, dtype=np.float32)
    n_bins = features.shape[-1]
    if n_bins % 24 != 0:
        raise ValueError("CQT bins must be a multiple of 24")
    pitch_class = ((np.arange(n_bins) % 24) // 2) % 12
    chroma = np.zeros(features.shape[:-1] + (12,), dtype=np.float32)
    for pc in range(12):
        chroma[..., pc] = features[..., pitch_class == pc].sum(axis=-1)
    return chroma


def build_templates(qualities: list[str]) -> tuple[list[str], np.ndarray]:
    labels: list[str] = []
    templates: list[np.ndarray] = []
    for quality in qualities:
        for root_index, root in enumerate(ROOTS_12):
            vector = np.zeros(12, dtype=np.float32)
            for interval in QUALITY_INTERVALS_170[quality]:
                vector[(root_index + interval) % 12] = 1.0
            norm = np.linalg.norm(vector)
            if norm > 0:
                vector /= norm
            labels.append(f"{root}:{quality}")
            templates.append(vector)
    labels.append("N")
    templates.append(np.full(12, 1.0 / 12.0, dtype=np.float32))
    return labels, np.asarray(templates, dtype=np.float32)


def predict_window(features: np.ndarray, templates: np.ndarray) -> int:
    """Predict one template index from a ``(frames, 144)`` window."""
    frame = fold_cqt_to_chroma(features).mean(axis=0)
    norm = float(np.linalg.norm(frame))
    if norm < 1e-6:
        return len(templates) - 1
    similarity = templates @ (frame / norm)
    similarity = similarity - similarity.max()
    probs = np.exp(similarity * 5.0)
    probs /= probs.sum()
    return int(np.argmax(probs))


def _to_mirex(label: str) -> int:
    index = CHORD_TO_IDX_170.get(label, N_IDX_170)
    return map_170_to_mirex25(index)


def evaluate(data_root: Path, splits_path: Path, qualities: list[str], *, eval_space: str) -> dict:
    splits = json.loads(Path(splits_path).read_text())["splits"]
    labels, templates = build_templates(qualities)
    truth_all: list[int] = []
    pred_all: list[int] = []
    per_source: dict[str, dict] = {}
    tracks_by_source: defaultdict[str, int] = defaultdict(int)
    test_tracks = [t for t in iter_fine_tracks(data_root, splits) if t["split"] == "test"]
    for track in test_tracks:
        path = Path(track["file"])
        if not path.is_absolute():
            path = _BACKEND_DIR / path
        with np.load(path, allow_pickle=True) as data:
            features = data["features"].astype(np.float32)
            truths = data["labels170"].astype(np.int64)
        preds = np.array([predict_window(window, templates) for window in features], dtype=np.int64)
        pred_labels = [labels[index] for index in preds]
        if eval_space == "mirex25":
            truth = np.array([map_170_to_mirex25(int(label)) for label in truths], dtype=np.int64)
            pred = np.array([_to_mirex(label) for label in pred_labels], dtype=np.int64)
        else:
            truth = truths
            pred = np.array([CHORD_TO_IDX_170.get(label, N_IDX_170) for label in pred_labels], dtype=np.int64)
        truth_all.extend(truth.tolist())
        pred_all.extend(pred.tolist())
        tracks_by_source[track["source"]] += 1
        bucket = per_source.setdefault(track["source"], {"truth": [], "pred": []})
        bucket["truth"].extend(truth.tolist())
        bucket["pred"].extend(pred.tolist())
    overall = frame_metrics(np.asarray(truth_all), np.asarray(pred_all))
    per_source_metrics = {
        source: frame_metrics(np.asarray(bucket["truth"]), np.asarray(bucket["pred"]))
        for source, bucket in per_source.items()
    }
    return {
        "eval_space": eval_space,
        "qualities": qualities,
        "templates": len(labels),
        "tracks": len(test_tracks),
        "tracks_by_source": dict(Counter(t["source"] for t in test_tracks)),
        "overall": overall,
        "per_source": per_source_metrics,
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data-root", type=Path, default=DEFAULT_DATA)
    parser.add_argument("--splits", type=Path, default=DEFAULT_SPLITS)
    parser.add_argument("--out", type=Path, default=None)
    args = parser.parse_args(argv)
    payload = {
        "restricted": evaluate(args.data_root, args.splits, RESTRICTED_QUALITIES, eval_space="mirex25"),
        "vocab170": evaluate(args.data_root, args.splits, QUALITIES_14, eval_space="170"),
    }
    if args.out:
        args.out.parent.mkdir(parents=True, exist_ok=True)
        serializable = json.loads(json.dumps(payload, default=lambda x: int(x) if isinstance(x, np.integer) else x))
        args.out.write_text(json.dumps(serializable, indent=2, sort_keys=True) + "\n", encoding="utf-8")
        print(f"wrote {args.out}")
    for name, result in payload.items():
        overall = result["overall"]
        print(
            f"{name:12s} tracks={result['tracks']:3d} exact={overall['exact']:.3f} "
            f"macro={overall['macro_full']:.3f} macro>=10={overall['macro_min_support']:.3f}"
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
