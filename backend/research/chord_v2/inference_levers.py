"""Commit 27 WS10/WS11: inference-only levers and risk-coverage.

Consumes the cached DEV-TEST window probabilities from
``research/chord_v2/cache_dev_probs.py``. No model/audio is loaded here.

- transition matrix estimated from real training labels (not the 25-class matrix)
- window-level HMM/Viterbi vs unsmoothed
- edge vs interior window accuracy, over-segmentation
- confidence candidates (max-prob, margin, entropy, ensemble disagreement)
- event-level risk-coverage and AURC
- fallback gating tables

Usage (from backend/)::

    python research/chord_v2/inference_levers.py \
      --probs-a data/chord170/v2_probs/s96_synth.npz \
      --probs-b data/chord170/v2_probs/s128_s1.npz \
      --out ../docs/audit/amt/chord_v2_inference_levers.json
"""

from __future__ import annotations

import argparse
import json
import sys
from collections import defaultdict
from pathlib import Path

import numpy as np

_BACKEND_DIR = Path(__file__).resolve().parents[2]
if str(_BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(_BACKEND_DIR))

from app.chord_vocab_170 import N_IDX_170, NUM_CLASSES_170  # noqa: E402
from scripts.eval_chord_v2 import event_ece, frame_metrics, wilson_ci  # noqa: E402

TRANSITION_ALPHA = 0.2


def transition_matrix_from_labels(
    labels: np.ndarray,
    track_ids: np.ndarray,
    *,
    n_classes: int = NUM_CLASSES_170,
    alpha: float = TRANSITION_ALPHA,
) -> np.ndarray:
    """Count within-track bigrams and add-alpha smooth into a row-stochastic matrix."""
    labels = np.asarray(labels, dtype=np.int64)
    track_ids = np.asarray(track_ids)
    counts = np.full((n_classes, n_classes), alpha, dtype=np.float64)
    if len(labels) > 1:
        same_track = track_ids[1:] == track_ids[:-1]
        for left, right in zip(labels[:-1][same_track], labels[1:][same_track]):
            counts[int(left), int(right)] += 1.0
    row_sums = counts.sum(axis=1, keepdims=True)
    return (counts / row_sums).astype(np.float32)


def viterbi_decode(probs: np.ndarray, transition: np.ndarray) -> np.ndarray:
    """Viterbi over a single track's window probabilities."""
    probs = np.asarray(probs, dtype=np.float64)
    log_emit = np.log(np.maximum(probs, 1e-12))
    log_trans = np.log(np.maximum(transition, 1e-12))
    n, states = log_emit.shape
    delta = log_emit[0].copy()
    back = np.zeros((n, states), dtype=np.int32)
    for t in range(1, n):
        scores = delta[:, None] + log_trans
        back[t] = np.argmax(scores, axis=0)
        delta = np.max(scores, axis=0) + log_emit[t]
    path = np.zeros(n, dtype=np.int64)
    path[-1] = int(np.argmax(delta))
    for t in range(n - 2, -1, -1):
        path[t] = back[t + 1, path[t + 1]]
    return path


def decode_tracks(probs: np.ndarray, track_ids: np.ndarray, transition: np.ndarray) -> np.ndarray:
    pred = np.zeros(len(probs), dtype=np.int64)
    starts = [0]
    for index in range(1, len(track_ids)):
        if track_ids[index] != track_ids[index - 1]:
            starts.append(index)
    starts.append(len(track_ids))
    for left, right in zip(starts[:-1], starts[1:]):
        pred[left:right] = viterbi_decode(probs[left:right], transition)
    return pred


def edge_accuracy(labels: np.ndarray, pred: np.ndarray, track_ids: np.ndarray, edge: int = 3) -> dict:
    labels = np.asarray(labels)
    pred = np.asarray(pred)
    starts = [0]
    for index in range(1, len(track_ids)):
        if track_ids[index] != track_ids[index - 1]:
            starts.append(index)
    starts.append(len(track_ids))
    buckets = {"first": [], "last": [], "interior": []}
    for left, right in zip(starts[:-1], starts[1:]):
        for offset in range(right - left):
            correct = labels[left + offset] == pred[left + offset]
            if offset < edge:
                buckets["first"].append(correct)
            elif offset >= (right - left) - edge:
                buckets["last"].append(correct)
            else:
                buckets["interior"].append(correct)
    return {key: {"windows": len(vals), "exact": float(np.mean(vals)) if vals else 0.0} for key, vals in buckets.items()}


def over_segmentation(labels: np.ndarray, pred: np.ndarray, track_ids: np.ndarray) -> dict:
    true_changes = pred_changes = 0
    starts = [0]
    for index in range(1, len(track_ids)):
        if track_ids[index] != track_ids[index - 1]:
            starts.append(index)
    starts.append(len(track_ids))
    for left, right in zip(starts[:-1], starts[1:]):
        true_changes += int(np.sum(labels[left + 1:right] != labels[left:right - 1]))
        pred_changes += int(np.sum(pred[left + 1:right] != pred[left:right - 1]))
    return {
        "true_changes": true_changes,
        "pred_changes": pred_changes,
        "over_segmentation_rate": (pred_changes / true_changes) if true_changes else 0.0,
    }


def confidence_candidates(probs: np.ndarray) -> dict[str, np.ndarray]:
    probs = np.asarray(probs, dtype=np.float64)
    sorted_probs = np.sort(probs, axis=1)
    max_prob = sorted_probs[:, -1]
    margin = sorted_probs[:, -1] - sorted_probs[:, -2]
    entropy = -np.sum(probs * np.log(np.maximum(probs, 1e-12)), axis=1) / np.log(probs.shape[1])
    return {"max_prob": max_prob, "margin": margin, "entropy_confidence": 1.0 - entropy}


def risk_coverage(confidence: np.ndarray, correct: np.ndarray, grid: np.ndarray | None = None) -> dict:
    confidence = np.asarray(confidence, dtype=np.float64)
    correct = np.asarray(correct, dtype=np.float64)
    order = np.argsort(-confidence)
    correct = correct[order]
    confidence = confidence[order]
    n = len(correct)
    if n == 0:
        return {"aurc": 0.0, "curve": []}
    if grid is None:
        grid = np.linspace(0.05, 1.0, 20)
    curve = []
    for coverage in grid:
        k = max(1, int(round(coverage * n)))
        accuracy = float(np.mean(correct[:k]))
        curve.append({"coverage": round(float(coverage), 3), "accuracy": round(accuracy, 4), "risk": round(1 - accuracy, 4)})
    aurc = float(np.mean([point["risk"] for point in curve]))
    threshold_at_80 = float(confidence[max(1, int(round(0.8 * n))) - 1]) if n else 0.0
    return {"aurc": round(aurc, 4), "threshold_at_80_coverage": round(threshold_at_80, 4), "curve": curve}


def event_level(
    labels: np.ndarray,
    pred: np.ndarray,
    probs: np.ndarray,
    track_ids: np.ndarray,
) -> dict:
    conf = probs[np.arange(len(probs)), pred]
    events = []
    for index in range(len(labels)):
        if index == 0 or track_ids[index] != track_ids[index - 1] or pred[index] != pred[index - 1]:
            events.append({"label": int(pred[index]), "confidence": [], "truth": []})
        events[-1]["confidence"].append(float(conf[index]))
        events[-1]["truth"].append(int(labels[index]))
    confidences, correct, durations = [], [], []
    for event in events:
        truth = event["truth"]
        majority = max(set(truth), key=truth.count)
        confidences.append(float(np.mean(event["confidence"])))
        correct.append(1.0 if event["label"] == majority else 0.0)
        durations.append(float(len(truth)))
    if not events:
        return {"events": 0, "accuracy": 0.0, "ece": 0.0}
    return {
        "events": len(events),
        "accuracy": float(np.mean(correct)),
        "ece": event_ece(np.asarray(confidences), np.asarray(correct), np.asarray(durations)),
        "risk_coverage": risk_coverage(np.asarray(confidences), np.asarray(correct)),
    }


def analyze(path_a: Path, path_b: Path | None = None) -> dict:
    with np.load(path_a, allow_pickle=True) as data:
        probs_a = data["chord_probs"].astype(np.float32)
        labels = data["labels"].astype(np.int64)
        track_ids = data["track_ids"]
    pred_a = np.argmax(probs_a, axis=1)
    transition = transition_matrix_from_labels(labels, track_ids)
    pred_v = decode_tracks(probs_a, track_ids, transition)

    unsmoothed = frame_metrics(labels, pred_a)
    smoothed = frame_metrics(labels, pred_v)
    candidates = confidence_candidates(probs_a)
    correct = (pred_a == labels).astype(np.float64)
    risk = {name: risk_coverage(values, correct) for name, values in candidates.items()}
    event = event_level(labels, pred_a, probs_a, track_ids)

    result = {
        "windows": int(len(labels)),
        "unsmoothed": unsmoothed,
        "viterbi": smoothed,
        "viterbi_delta_macro": smoothed["macro_min_support"] - unsmoothed["macro_min_support"],
        "viterbi_delta_exact": smoothed["exact"] - unsmoothed["exact"],
        "edge": edge_accuracy(labels, pred_a, track_ids),
        "over_segmentation": over_segmentation(labels, pred_a, track_ids),
        "risk_coverage": risk,
        "event_level": event,
        "transition_matrix_shape": list(transition.shape),
    }
    if path_b is not None:
        with np.load(path_b, allow_pickle=True) as data_b:
            probs_b = data_b["chord_probs"].astype(np.float32)
        if probs_b.shape == probs_a.shape:
            disagreement = (np.argmax(probs_b, axis=1) != pred_a).astype(np.float64)
            result["ensemble_disagreement"] = {
                "rate": float(disagreement.mean()),
                "wilson_ci": list(wilson_ci(int(disagreement.sum()), len(disagreement))),
                "risk_coverage": risk_coverage(1.0 - disagreement, correct),
            }
    return result


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--probs-a", type=Path, required=True)
    parser.add_argument("--probs-b", type=Path, default=None)
    parser.add_argument("--out", type=Path, default=None)
    args = parser.parse_args(argv)
    result = analyze(args.probs_a, args.probs_b)
    if args.out:
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(json.dumps(result, indent=2, sort_keys=True) + "\n", encoding="utf-8")
        print(f"wrote {args.out}")
    print(json.dumps({
        "unsmoothed": {key: result["unsmoothed"][key] for key in ("exact", "macro_min_support", "macro_full")},
        "viterbi": {key: result["viterbi"][key] for key in ("exact", "macro_min_support", "macro_full")},
        "edge": result["edge"],
        "over_segmentation": result["over_segmentation"],
        "event_level": {key: result["event_level"][key] for key in ("events", "accuracy", "ece")},
    }, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
