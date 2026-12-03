"""Commit 27 WS9: teacher/agreement precision-yield pilot on cached DEV-TEST.

Uses the 12 tracks with cached BTC predictions plus the s96 ensemble
probabilities. Measures precision (exact agreement with ground truth) and yield
for BTC-only, ensemble-only, and BTC+ensemble agreement filters. This is a
pilot, not a scale-up.

Usage (from backend/)::

    python research/chord_v2/teacher_pilot.py \
      --probs data/chord170/v2_probs/s96_synth.npz \
      --cache-root data/chord170/v2_btc_cache \
      --out ../docs/audit/amt/chord_v2_teacher_pilot.json
"""

from __future__ import annotations

import argparse
import json
import sys
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np

_BACKEND_DIR = Path(__file__).resolve().parents[2]
if str(_BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(_BACKEND_DIR))

from app.chord_vocab_170 import CHORD_VOCAB_170, N_IDX_170  # noqa: E402

THRESHOLDS = (0.0, 0.2, 0.3, 0.5, 0.7, 0.9)


def filter_mask(btc: np.ndarray, ensemble: np.ndarray, max_prob: np.ndarray, *, mode: str, threshold: float, allow_n: bool = True) -> np.ndarray:
    """Return the retained-window mask for a teacher/filter mode."""
    if mode == "btc":
        mask = np.ones(len(btc), dtype=bool)
    elif mode == "ensemble":
        mask = max_prob >= threshold
    elif mode == "agreement":
        mask = (btc == ensemble) & (max_prob >= threshold)
    else:
        raise ValueError(f"unknown mode: {mode}")
    if not allow_n:
        mask &= (ensemble != N_IDX_170)
    return mask


def precision_yield(
    truth: np.ndarray,
    ensemble: np.ndarray,
    mask: np.ndarray,
) -> dict:
    n = int(mask.sum())
    if n == 0:
        return {"retained": 0, "yield": 0.0, "precision": 0.0, "n_rate": 0.0}
    labels = ensemble[mask]
    correct = truth[mask]
    return {
        "retained": n,
        "yield": float(n / len(truth)),
        "precision": float(np.mean(correct == labels)),
        "n_rate": float(np.mean(labels == N_IDX_170)),
    }


def run(probs_path: Path, cache_root: Path) -> dict:
    with np.load(probs_path, allow_pickle=True) as data:
        probs = data["chord_probs"].astype(np.float32)
        labels = data["labels"].astype(np.int64)
        track_ids = data["track_ids"]
        sources = data["sources"]
    max_prob = probs.max(axis=1)
    ensemble = probs.argmax(axis=1)
    track_ids = np.asarray(track_ids)
    sources = np.asarray(sources)

    truth: list[int] = []
    btc_all: list[int] = []
    ens_all: list[int] = []
    maxp_all: list[float] = []
    source_all: list[str] = []
    track_all: list[str] = []
    for track in sorted(set(track_ids)):
        idx = np.where(track_ids == track)[0]
        source = str(sources[idx[0]])
        cache = cache_root / source / f"{track}.npz"
        if not cache.exists():
            continue
        with np.load(cache) as cached:
            btc = cached["pred"].astype(np.int64)
        if len(btc) != len(idx):
            continue
        truth.extend(labels[idx].tolist())
        btc_all.extend(btc.tolist())
        ens_all.extend(ensemble[idx].tolist())
        maxp_all.extend(max_prob[idx].tolist())
        source_all.extend([source] * len(idx))
        track_all.extend([str(track)] * len(idx))
    truth_arr = np.asarray(truth, dtype=np.int64)
    btc_arr = np.asarray(btc_all, dtype=np.int64)
    ens_arr = np.asarray(ens_all, dtype=np.int64)
    maxp_arr = np.asarray(maxp_all, dtype=np.float64)

    curves = {}
    for mode in ("btc", "ensemble", "agreement"):
        for allow_n in (True, False):
            key = f"{mode}{'_no_n' if not allow_n else ''}"
            curves[key] = []
            for threshold in THRESHOLDS:
                mask = filter_mask(btc_arr, ens_arr, maxp_arr, mode=mode, threshold=threshold, allow_n=allow_n)
                metrics = precision_yield(truth_arr, ens_arr, mask)
                curves[key].append({"threshold": threshold, **metrics})

    per_quality = {}
    mask = filter_mask(btc_arr, ens_arr, maxp_arr, mode="agreement", threshold=0.5)
    for quality_index, quality in enumerate(
        ["maj", "min", "dim", "aug", "min6", "maj6", "min7", "minmaj7", "maj7", "7", "dim7", "hdim7", "sus2", "sus4"]
    ):
        label_indices = np.where((ens_arr >= quality_index * 12) & (ens_arr < (quality_index + 1) * 12) & mask)[0]
        if len(label_indices) == 0:
            continue
        per_quality[quality] = {
            "retained": int(len(label_indices)),
            "precision": float(np.mean(truth_arr[label_indices] == ens_arr[label_indices])),
        }

    return {
        "tracks": len(set(track_all)),
        "windows": int(len(truth_arr)),
        "by_source": dict(Counter(source_all)),
        "truth_n_rate": float(np.mean(truth_arr == N_IDX_170)),
        "btc_precision": float(np.mean(truth_arr == btc_arr)),
        "ensemble_precision": float(np.mean(truth_arr == ens_arr)),
        "curves": curves,
        "agreement_0_5_per_quality": per_quality,
        "notes": [
            "Pilot uses the 12 DEV-TEST tracks with cached BTC predictions.",
            "BTC cache stores argmax only; BTC confidence filtering is not evaluated.",
            "Yield is retained windows / pilot windows; precision is exact 170-label agreement with truth.",
        ],
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--probs", type=Path, default=_BACKEND_DIR / "data" / "chord170" / "v2_probs" / "s96_synth.npz")
    parser.add_argument("--cache-root", type=Path, default=_BACKEND_DIR / "data" / "chord170" / "v2_btc_cache")
    parser.add_argument("--out", type=Path, default=None)
    args = parser.parse_args(argv)
    result = run(args.probs, args.cache_root)
    if args.out:
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(json.dumps(result, indent=2, sort_keys=True) + "\n", encoding="utf-8")
        print(f"wrote {args.out}")
    print(json.dumps({k: result[k] for k in ("tracks", "windows", "btc_precision", "ensemble_precision")}, indent=2))
    for key in ("btc", "ensemble", "agreement", "agreement_no_n"):
        print(key, [(c["threshold"], round(c["yield"], 3), round(c["precision"], 3)) for c in result["curves"][key]])
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
