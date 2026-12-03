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

## 3. CPU latency and export

| Measurement | Value |
| --- | ---: |
| s96 cache, 3,121 windows | 1,135 s (0.364 s/window) |
| s128 cache, 3,121 windows | 2,545 s (0.815 s/window) |
| Export spike, 150 contexts (s96) | **53.94 s** |
| Export spike per window | 0.360 s |
| Two-model ensemble extrapolation (4-min song) | **≈177 s** |
| Peak RSS (export spike) | 880 MB |
| SavedModel argmax parity | **1.0** |

The single s96 model is at the 60 s target for a 4-minute song; the s128 model
and the two-model ensemble are far over budget and need distillation/batching.
SavedModel export succeeded with **100% argmax parity** on a random batch; the
exported directory is under `backend/data/chord_v2/export/` (not committed).

## 4. Tuning compensation and TTA

- **Tuning:** the WS8 study (40 files) shows mean +3.2 cents, p95 9 cents, max
  18 cents, **0% >25 cents**. Recommendation: **do not apply inference tuning
  compensation** on this evidence. Keep ±25/50-cent augmentation in training.
- **Transposition TTA (measured pilot):** 120 DEV-TEST windows, shifts `-1,+1`.
  Exact **0.3917 → 0.4000 (+0.0083)**, full macro 0.4214 → 0.4227, min-support
  macro 0.4730 → 0.4283 (**-0.0447**). The exact gain is small and the
  min-support macro regression is not acceptable on this sample; TTA is **not
  adopted** from this pilot. It needs a larger, stratified run before a decision.

## 5. Stitching / per-frame accuracy (measured on a subset)

`research/chord_v2/frame_stitching.py` ran the s96 checkpoint on the first 6
GuitarSet test tracks (92 windows, 1,472 frames) and extracted all 16 target
frames per context, not only the centre.

| Metric | Value |
| --- | ---: |
| Per-frame exact (0.1 s) | **0.397** |
| Centre-frame exact (current 1.6 s eval) | 0.380 |
| First frame of window | 0.359 |
| Last frame of window | 0.402 |
| Edge frames (first+last) | 0.380 |
| Interior frames | 0.400 |
| True changes / predicted changes | 52 / 303 |
| Over-segmentation rate (0.1 s) | **5.83** |

Per-frame accuracy is not worse than centre; edges are slightly lower. The
0.1 s over-segmentation is much higher than the 1.6 s **1.05**, so a frame-level
smoother/Viterbi is required before frame-rate output. This is a subset
measurement, not a full-track gate result.

## 6. Export spike

Done for the s96 checkpoint: SavedModel export succeeded, argmax parity **1.0**,
150-context CPU latency **53.94 s**, peak RSS **880 MB**. The script is
`research/chord_v2/export_spike.py`; the artifact is
`docs/audit/amt/chord_v2_export_spike.json`. ONNX was not attempted (not
installed); SavedModel is the fallback path for Commit 28/29.

## 7. Decision summary

- Use **data-estimated 170×170 Viterbi** as an inference-only lever; it improves
  exact +0.027 and min-support macro +0.024.
- Do **not** add tuning compensation.
- Single-model latency is borderline (~55 s per 4-min song); ensemble latency is
  over budget and needs distillation/batching.
- Ensemble disagreement (s96 vs s128) is **35.6%** of windows (Wilson 95%
  [34.0%, 37.3%]); as a standalone confidence signal it is weaker than
  max-prob (risk-coverage AURC 0.365 vs 0.243). It is useful only combined with
  max-prob/margin.
- Full-track (all 86 tracks) 0.1 s stitching and a larger TTA run remain to be
  measured before the READY_FOR_TRAINING gate; the 6-track/120-window pilots
  above are directional.

## 8. Reproduce

```bash
cd backend
.venv-wsl/bin/python research/chord_v2/inference_levers.py \
  --probs-a data/chord170/v2_probs/s96_synth.npz \
  --out ../docs/audit/amt/chord_v2_inference_levers.json
.venv-wsl/bin/python research/chord_v2/export_spike.py \
  --checkpoint data/chord170/v2_staging/checkpoints/context-s96-b3-s2-ft-synth/best.keras \
  --out ../docs/audit/amt/chord_v2_export_spike.json
.venv-wsl/bin/python research/chord_v2/frame_stitching.py \
  --checkpoint data/chord170/v2_staging/checkpoints/context-s96-b3-s2-ft-synth/best.keras \
  --context-frames 96 --limit-tracks 6 \
  --out ../docs/audit/amt/chord_v2_frame_stitching.json
.venv-wsl/bin/python research/chord_v2/transposition_tta.py \
  --checkpoint data/chord170/v2_staging/checkpoints/context-s96-b3-s2-ft-synth/best.keras \
  --context-frames 96 --max-windows 120 --shifts=-1,1 \
  --out ../docs/audit/amt/chord_v2_transposition_tta.json
```
