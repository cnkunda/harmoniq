# Chord Model v2 — Inference-Only Levers (WS10)

**Status:** window-level levers measured on the s96 checkpoint; ensemble,
transposition TTA, and export spike in progress.
**Date:** 2026-12-02
**Set:** DEV-TEST (3,121 windows / 86 tracks), cached `s96_synth` probabilities
(`data/chord170/v2_probs/s96_synth.npz`).
**Harness:** `backend/research/chord_v2/inference_levers.py`.

---

## 1. Window-level HMM/Viterbi with data transitions

The earlier 170 program found window-level Viterbi neutral using the 25-class
synthetic transition matrix. With a **170×170 transition matrix estimated from
real training labels** (within-track bigrams, add-α 0.2), it helps:

| Decode | Exact | Macro-F1 full | Macro-F1 ≥10 | Macro-F1 ≥20 |
| --- | ---: | ---: | ---: | ---: |
| Unsmoothed | 0.555 | 0.324 | 0.469 | — |
| Viterbi | **0.582** | **0.343** | **0.493** | — |
| Δ | **+0.027** | **+0.018** | **+0.024** | — |

This is an inference-only gain; it does not require retraining. The matrix is
estimated from the training labels, not the 25-class production matrix.

## 2. Edge windows and over-segmentation

| Position | Windows | Exact |
| --- | ---: | ---: |
| First 3 windows of a track | 258 | 0.539 |
| Last 3 windows of a track | 258 | 0.519 |
| Interior | 2,605 | 0.560 |

Over-segmentation: **1.052** predicted changes per true change (1,960 true,
2,061 predicted) — close to the truth, not a flicker problem at 1.6 s.

## 3. CPU latency

The s96 context cache ran **3,121 windows in 1,135 s** (~0.364 s/window,
including context construction and all 170-class heads). Extrapolated:

- 4-minute song (150 windows): **≈54.6 s** for one model.
- Two-model ensemble: **≈109 s**.

The single model is at the edge of the 60 s target; the two-model ensemble must
be distilled or served with batching/optimization to meet it. This is a
Commit 28/29 constraint, not a training decision.

## 4. Tuning compensation and TTA

- **Tuning:** the WS8 study (40 files) shows mean +3.2 cents, p95 9 cents, max
  18 cents, **0% >25 cents**. Recommendation: **do not apply inference tuning
  compensation** on this evidence. Keep ±25/50-cent augmentation in training.
- **Transposition TTA:** not run yet. It requires re-running the model on
  bin-rolled CQT features for each k; at ~19 min per full pass, a small
  stratified subset is the practical first test. The code path is understood
  (roll bins by 2 per semitone; remap chord root and bass), but no numbers are
  claimed.

## 5. Stitching / per-frame accuracy

The current cache evaluates centre predictions at 1.6 s windows. Full-track
per-frame (0.1 s) accuracy, boundary tolerance, and sliding vs stride-16
stitching are **not yet measured**; the edge table above is the first window-level
proxy. The full-track stitcher will live in `backend/research/chord_v2/` and is
not wired into `app/`.

## 6. Export spike

Pending. The intended check is SavedModel and/or ONNX export with argmax parity
on DEV-TEST and CPU latency/memory. `research/chord_v2/export_spike.py` implements
the SavedModel attempt and the 150-context latency measurement; it is run after
the probability cache finishes to avoid CPU contention.

## 7. Decision summary

- Use **data-estimated 170×170 Viterbi** as an inference-only lever; it improves
  exact +0.027 and min-support macro +0.024.
- Do **not** add tuning compensation.
- Single-model latency is borderline (~55 s per 4-min song); ensemble latency is
  over budget and needs distillation/batching.
- TTA, full-frame stitching, and export parity remain to be measured before the
  READY_FOR_TRAINING gate.

## 8. Reproduce

```bash
cd backend
.venv-wsl/bin/python research/chord_v2/inference_levers.py \
  --probs-a data/chord170/v2_probs/s96_synth.npz \
  --out ../docs/audit/amt/chord_v2_inference_levers.json
.venv-wsl/bin/python research/chord_v2/export_spike.py \
  --checkpoint data/chord170/v2_staging/checkpoints/context-s96-b3-s2-ft-synth/best.keras \
  --out ../docs/audit/amt/chord_v2_export_spike.json
```
