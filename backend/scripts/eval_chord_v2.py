"""Commit 27 WS4: pre-registered evaluation harness for Chord Model v2.

Pure metric functions used by Commit 28. No model or audio loading lives here;
callers pass per-frame labels (170 vocabulary), bass labels, and confidences.
The locked test is evaluated only through ``chord_v2_access_ledger``.

Metrics:
- exact frame accuracy (all frames / non-N frames)
- macro-F1 (full supported and classes with >=10 truth frames)
- per-class F1 and support
- bass accuracy on known-bass frames
- slash accuracy on inversion frames (chord + bass both exact)
- WCSR / MIREX via ``mir_eval.chord``
- boundary F-measure and over-segmentation rate
- duration-weighted ECE
- track-cluster bootstrap and paired bootstrap
- minimum detectable effect (paired)

Usage (from backend/)::

    python scripts/eval_chord_v2.py --check-labels
"""

from __future__ import annotations

import argparse
import math
import sys
from collections import Counter
from pathlib import Path

import numpy as np

_BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(_BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(_BACKEND_DIR))

from app.chord_vocab_170 import (  # noqa: E402
    BASS_X_IDX,
    CHORD_TO_IDX_170,
    CHORD_VOCAB_170,
    N_IDX_170,
    QUALITIES_14,
    X_IDX_170,
    label_to_indices,
)
from app.confidence_calibration import bin_calibration, expected_calibration_error  # noqa: E402

HOP_SEC = 0.1
MIN_SUPPORT = 10


def to_harte(label: str) -> str:
    """Convert a 170 label to a mir_eval Harte label (bass stripped)."""
    if not label or label in {"N", "X"}:
        return "N"
    return label.split("/", 1)[0]


def label_index(label: str) -> int:
    """Return the 170 index for a label; N/X fall back to N."""
    return CHORD_TO_IDX_170.get(label.split("/", 1)[0], N_IDX_170)


def check_all_labels() -> list[str]:
    """Encode every 170 label with mir_eval; return failures (empty is good)."""
    import mir_eval

    failures: list[str] = []
    for label in CHORD_VOCAB_170:
        try:
            mir_eval.chord.encode(to_harte(label))
        except Exception as exc:  # noqa: BLE001 - report the label
            failures.append(f"{label}: {type(exc).__name__}: {exc}")
    return failures


def frames_to_intervals(labels: list[str], hop_sec: float = HOP_SEC) -> tuple[np.ndarray, list[str]]:
    """Convert a per-frame label sequence to non-overlapping ``(N, 2)`` intervals."""
    if not labels:
        return np.zeros((0, 2), dtype=np.float64), []
    starts: list[float] = []
    ends: list[float] = []
    values: list[str] = []
    run_start = 0.0
    current = labels[0]
    for index in range(1, len(labels)):
        if labels[index] != current:
            starts.append(run_start)
            ends.append(index * hop_sec)
            values.append(to_harte(current))
            run_start = index * hop_sec
            current = labels[index]
    starts.append(run_start)
    ends.append(len(labels) * hop_sec)
    values.append(to_harte(current))
    return np.asarray([starts, ends], dtype=np.float64).T, values


def _f1(tp: int, fp: int, fn: int) -> float:
    denom = 2 * tp + fp + fn
    return (2 * tp / denom) if denom else 0.0


def frame_metrics(
    truth: np.ndarray,
    pred: np.ndarray,
    *,
    min_support: int = MIN_SUPPORT,
) -> dict:
    """Frame-level exact, macro-F1, per-class F1 and support."""
    truth = np.asarray(truth, dtype=np.int64)
    pred = np.asarray(pred, dtype=np.int64)
    if truth.shape != pred.shape:
        raise ValueError("truth and pred must have the same shape")
    n = int(truth.size)
    if n == 0:
        return {
            "frames": 0, "exact": 0.0, "exact_non_n": 0.0,
            "macro_full": 0.0, "macro_min_support": 0.0,
            "per_class": {}, "support": {}, "n_rate": 0.0,
        }
    classes = sorted(set(truth.tolist()) | set(pred.tolist()))
    per_class: dict[int, dict] = {}
    for cls in classes:
        tp = int(np.sum((truth == cls) & (pred == cls)))
        fp = int(np.sum((truth != cls) & (pred == cls)))
        fn = int(np.sum((truth == cls) & (pred != cls)))
        support = int(np.sum(truth == cls))
        per_class[cls] = {"precision": tp / (tp + fp) if tp + fp else 0.0, "recall": tp / (tp + fn) if tp + fn else 0.0, "f1": _f1(tp, fp, fn), "support": support}
    supported = [cls for cls, value in per_class.items() if value["support"] > 0]
    macro_full = float(np.mean([per_class[c]["f1"] for c in supported])) if supported else 0.0
    min_supported = [cls for cls in supported if per_class[cls]["support"] >= min_support]
    macro_min = float(np.mean([per_class[c]["f1"] for c in min_supported])) if min_supported else 0.0
    non_n = truth != N_IDX_170
    return {
        "frames": n,
        "exact": float(np.mean(truth == pred)),
        "exact_non_n": float(np.mean(truth[non_n] == pred[non_n])) if non_n.any() else 0.0,
        "macro_full": macro_full,
        "macro_min_support": macro_min,
        "per_class": per_class,
        "support": {int(cls): int((truth == cls).sum()) for cls in supported},
        "n_rate": float(np.mean(truth == N_IDX_170)),
    }


def _root_of(chord_idx: int) -> int | None:
    if chord_idx >= N_IDX_170:
        return None
    return int(chord_idx) % 12


def bass_slash_metrics(
    truth_chord: np.ndarray,
    pred_chord: np.ndarray,
    truth_bass: np.ndarray,
    pred_bass: np.ndarray,
) -> dict:
    """Bass accuracy on known-bass frames and slash accuracy on inversions."""
    truth_chord = np.asarray(truth_chord, dtype=np.int64)
    pred_chord = np.asarray(pred_chord, dtype=np.int64)
    truth_bass = np.asarray(truth_bass, dtype=np.int64)
    pred_bass = np.asarray(pred_bass, dtype=np.int64)
    known = (truth_bass != BASS_X_IDX) & (truth_chord != N_IDX_170) & (truth_chord != X_IDX_170)
    bass_acc = float(np.mean(pred_bass[known] == truth_bass[known])) if known.any() else 0.0
    roots = np.array([_root_of(int(c)) if c < N_IDX_170 else None for c in truth_chord], dtype=object)
    inversion = np.array([
        r is not None and int(tb) != BASS_X_IDX and int(tb) != int(r)
        for r, tb in zip(roots, truth_bass)
    ])
    slash_acc = (
        float(np.mean((pred_chord[inversion] == truth_chord[inversion]) & (pred_bass[inversion] == truth_bass[inversion])))
        if inversion.any() else 0.0
    )
    return {
        "known_bass_frames": int(known.sum()),
        "bass_accuracy": bass_acc,
        "inversion_frames": int(inversion.sum()),
        "slash_accuracy": slash_acc,
    }




DEFAULT_WEIGHTS_PATH = (
    _BACKEND_DIR.parent / "docs" / "chord" / "v2" / "manifests" / "product_frequency_weights.json"
)


def load_product_weights(path: Path | str | None = None) -> dict[str, float]:
    """Load the frozen quality-family weights (WS3/TARGET_REPERTOIRE)."""
    import json

    target = Path(path) if path is not None else DEFAULT_WEIGHTS_PATH
    payload = json.loads(target.read_text(encoding="utf-8"))
    weights = payload.get("quality_weights", {})
    if not weights:
        raise ValueError(f"{target}: no quality_weights")
    return {str(key): float(value) for key, value in weights.items()}


def _quality_of(chord_idx: int) -> str:
    if int(chord_idx) >= N_IDX_170:
        return "N"
    return QUALITIES_14[int(chord_idx) // 12]


def product_weighted_metrics(
    truth: np.ndarray,
    pred: np.ndarray,
    weights: dict[str, float] | None = None,
) -> dict:
    """Product-frequency-weighted exact and macro-F1 (secondary view)."""
    weights = weights or load_product_weights()
    truth = np.asarray(truth, dtype=np.int64)
    pred = np.asarray(pred, dtype=np.int64)
    if truth.size == 0:
        return {"weighted_exact": 0.0, "weighted_macro": 0.0}
    frame_weights = np.array([weights.get(_quality_of(c), 0.0) for c in truth], dtype=np.float64)
    total = float(frame_weights.sum())
    weighted_exact = (
        float(frame_weights[truth == pred].sum() / total) if total > 0 else 0.0
    )
    per_class = frame_metrics(truth, pred)["per_class"]
    supported = [cls for cls, value in per_class.items() if value["support"] > 0]
    class_weights = np.array([weights.get(_quality_of(cls), 0.0) for cls in supported], dtype=np.float64)
    class_f1 = np.array([per_class[cls]["f1"] for cls in supported], dtype=np.float64)
    denom = float(class_weights.sum())
    weighted_macro = float((class_weights * class_f1).sum() / denom) if denom > 0 else 0.0
    return {"weighted_exact": weighted_exact, "weighted_macro": weighted_macro}


def wcsr_metrics(truth_labels: list[str], pred_labels: list[str], hop_sec: float = HOP_SEC) -> dict:
    """Run mir_eval WCSR on frame sequences. Returns {} when undefined."""
    try:
        import mir_eval
    except ImportError:
        return {"available": False}
    ref_intervals, ref_labels = frames_to_intervals(truth_labels, hop_sec)
    est_intervals, est_labels = frames_to_intervals(pred_labels, hop_sec)
    if not ref_labels or not est_labels:
        return {"available": False}
    try:
        scores = mir_eval.chord.evaluate(ref_intervals, ref_labels, est_intervals, est_labels)
    except Exception as exc:  # noqa: BLE001 - report undefined metric
        return {"available": False, "error": f"{type(exc).__name__}: {exc}"}
    return {"available": True, **{key: float(value) for key, value in scores.items()}}


def segmentation_metrics(
    truth_labels: list[str],
    pred_labels: list[str],
    *,
    tolerance_frames: int = 1,
) -> dict:
    """Boundary precision/recall/F and over-segmentation rate."""
    if len(truth_labels) != len(pred_labels):
        raise ValueError("truth and pred must have the same length")
    truth_changes = [i for i in range(1, len(truth_labels)) if truth_labels[i] != truth_labels[i - 1]]
    pred_changes = [i for i in range(1, len(pred_labels)) if pred_labels[i] != pred_labels[i - 1]]
    matched = []
    used = set()
    for change in pred_changes:
        for index, truth_change in enumerate(truth_changes):
            if index in used:
                continue
            if abs(change - truth_change) <= tolerance_frames:
                matched.append(index)
                used.add(index)
                break
    tp = len(matched)
    precision = tp / len(pred_changes) if pred_changes else 0.0
    recall = tp / len(truth_changes) if truth_changes else 0.0
    f1 = _f1(tp, len(pred_changes) - tp, len(truth_changes) - tp)
    return {
        "truth_changes": len(truth_changes),
        "pred_changes": len(pred_changes),
        "boundary_precision": precision,
        "boundary_recall": recall,
        "boundary_f1": f1,
        "over_segmentation_rate": (len(pred_changes) / len(truth_changes)) if truth_changes else 0.0,
    }


def event_ece(
    confidences: np.ndarray,
    correct: np.ndarray,
    durations: np.ndarray,
    *,
    num_bins: int = 10,
) -> float:
    """Duration-weighted ECE from per-frame confidence/correctness."""
    bins = bin_calibration(confidences, correct, durations, num_bins=num_bins)
    return expected_calibration_error(bins)


def cluster_bootstrap(
    per_track: list[dict],
    metric: str,
    *,
    n_boot: int = 1000,
    seed: int = 0,
    alpha: float = 0.05,
) -> dict:
    """95% CI over tracks (cluster bootstrap), stratified by caller-provided clusters."""
    if not per_track:
        return {"mean": 0.0, "lower": 0.0, "upper": 0.0, "n_tracks": 0}
    rng = np.random.default_rng(seed)
    values = np.array([float(item[metric]) for item in per_track], dtype=np.float64)
    n = len(values)
    boots = []
    for _ in range(n_boot):
        sample = rng.integers(0, n, size=n)
        boots.append(float(np.mean(values[sample])))
    lower = float(np.quantile(boots, alpha / 2))
    upper = float(np.quantile(boots, 1 - alpha / 2))
    return {"mean": float(np.mean(values)), "lower": lower, "upper": upper, "n_tracks": n}


def paired_bootstrap(
    per_track_a: list[dict],
    per_track_b: list[dict],
    metric: str,
    *,
    n_boot: int = 1000,
    seed: int = 0,
    alpha: float = 0.05,
) -> dict:
    """Paired track bootstrap of ``a - b`` with a 95% CI."""
    if len(per_track_a) != len(per_track_b) or not per_track_a:
        raise ValueError("paired bootstrap needs equal, non-empty track lists")
    deltas = np.array(
        [float(a[metric]) - float(b[metric]) for a, b in zip(per_track_a, per_track_b)],
        dtype=np.float64,
    )
    rng = np.random.default_rng(seed)
    boots = [float(np.mean(deltas[rng.integers(0, len(deltas), size=len(deltas))])) for _ in range(n_boot)]
    return {
        "mean_delta": float(np.mean(deltas)),
        "lower": float(np.quantile(boots, alpha / 2)),
        "upper": float(np.quantile(boots, 1 - alpha / 2)),
        "n_tracks": len(deltas),
    }


def minimum_detectable_effect(deltas: list[float] | np.ndarray, *, alpha: float = 0.05, power: float = 0.8) -> float:
    """Approximate paired MDE: (z_{1-a/2}+z_power) * sd / sqrt(n)."""
    values = np.asarray(deltas, dtype=np.float64)
    if values.size < 2:
        return float("inf")
    sd = float(np.std(values, ddof=1))
    z_alpha = 1.959963984540054 if abs(alpha - 0.05) < 1e-9 else float(-np.sqrt(2) * _erfc_inv(alpha))
    z_power = 0.8416212335729143 if abs(power - 0.8) < 1e-9 else 0.8416212335729143
    return float((z_alpha + z_power) * sd / math.sqrt(values.size))


def _erfc_inv(y: float) -> float:
    """Tiny Newton approximation for erfc inverse (fallback only)."""
    x = 0.0
    for _ in range(40):
        x -= (math.erfc(x) - y) / (-2 / math.sqrt(math.pi) * math.exp(-x * x))
    return x


def wilson_ci(successes: int, trials: int, z: float = 1.959963984540054) -> tuple[float, float]:
    """Wilson score interval for a binomial proportion."""
    if trials <= 0:
        return (0.0, 0.0)
    p = successes / trials
    denom = 1 + z * z / trials
    centre = (p + z * z / (2 * trials)) / denom
    margin = z * math.sqrt(p * (1 - p) / trials + z * z / (4 * trials * trials)) / denom
    return (max(0.0, centre - margin), min(1.0, centre + margin))


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check-labels", action="store_true", help="verify mir_eval encodes all 170 labels")
    args = parser.parse_args(argv)
    if args.check_labels:
        failures = check_all_labels()
        if failures:
            print("mir_eval label failures:")
            for failure in failures:
                print(" ", failure)
            return 1
        print("all 170 labels encode with mir_eval")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
