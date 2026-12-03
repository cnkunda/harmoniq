# Chord Model v2 — Evaluation Protocol (WS4)

**Status:** pre-registered; P1 STOP for owner approval.
**Date:** 2026-12-02
**Harness:** `backend/scripts/eval_chord_v2.py` (metrics + mir_eval + bootstrap),
`backend/scripts/chord_v2_splits.py` (manifests), and
`backend/scripts/chord_v2_access_ledger.py` (locked-test access).
**Manifests:** `docs/chord/v2/manifests/{dev_test_manifest,kfold_manifest,locked_test_plan}.json`.
**Ledger:** `docs/chord/v2/locked_test_access_ledger.jsonl` (append-only).

---

## 1. Sets (frozen)

### DEV-TEST — regression/diagnostic only

- The existing **3,121-window** fine test: GuitarSet player-05 (1,176),
  EGSet12 test (63), held-out IDMT (265), held-out RWC-P (1,617).
- Frozen in `dev_test_manifest.json` with per-file SHA-256 and
  `dataset_sha256`; the manifest records that the set was used for model and
  ensemble selection. It is **never** the locked test and must not be used to
  reopen a selection decision.
- Reproduce: `python scripts/chord_v2_splits.py freeze-dev-test`.

### SELECTION k-fold — Commit 28 model/ensemble selection

- Group by `source + performance_id` (Guitar-TECHS perspectives stay together),
  stratified by source, 5 folds.
- A **separate calibration split** (~10% of groups per source) is disjoint from
  the folds and is used only for temperature/ECE calibration.
- Frozen seed/config in `kfold_manifest.json`; fold assignment is deterministic.
- Current mirror: 669 groups (fine mirror 601 + Guitar-TECHS sidecars 68),
  67 calibration groups, 602 dev groups; fold windows ≈4,740–4,870 each.
  WS7 adds Guitar-TECHS perspectives and EGDB-PG and rebuilds the manifest
  **before** training; the rebuild is a new frozen hash.
- Selection happens only on dev folds. The locked test is never used for
  architecture, seed, ensemble, or threshold selection.

### LOCKED TEST — composition frozen, sources pending

The locked set must be material never used for training or selection. The
current plan (`locked_test_plan.json`) is:

| Source | Status | Max share | Domain |
| --- | --- | ---: | --- |
| EGDB-PG held-out tracks | pending WS7 download | 35% | di, amp |
| Gold product set (20–40 songs) | pending owner | 35% | mic, amp, full_mix |
| Owner fresh recordings | pending owner | 35% | mic, amp |

- No single corpus may exceed **35%** of locked windows.
- Stratify by source, domain, player, tuning, and quality; target ≥3,000 windows
  and ≥10 frames per measured class where possible.
- **Guitar-TECHS cannot supply a locked chord set.** All 68 chord performances
  were used in training; the remaining 36 raw tracks are scales, single notes,
  and technique exercises, not chord performances. Using the other perspectives
  of used performances would leak the performance. This is recorded in the plan
  rather than papered over.
- GuitarSet p05, EGSet12 test, IDMT test, and RWC-P test are DEV-TEST only.

### Access ledger

Every locked-test evaluation calls
`chord_v2_access_ledger.append_evaluation(...)`. It:

1. refuses a **dirty git tree**;
2. records `timestamp, git_sha, model_sha256, dataset_sha256, caller, purpose,
   metrics`;
3. refuses a duplicate `(model_sha256, dataset_sha256, purpose)` entry;
4. is append-only JSONL (no update/delete API).

We do not run a locked-test evaluation in Commit 27; the ledger stays empty
until Commit 28.

---

## 2. Pre-registered metrics

### Primary (headline)

1. **Track-level WCSR-MIREX on full tracks** (mir_eval, per track, then the
   track mean with a cluster bootstrap CI). This is the deployment-relevant
   chord metric.
2. **Frame-level exact accuracy** (all frames; non-N exact reported separately).

**Product-frequency weighting:** the owner approved a 40-song proxy repertoire
(`TARGET_REPERTOIRE.md`) and froze the quality-family weights in
`manifests/product_frequency_weights.json` (2026-12-02). Apply as a secondary
weighted view (`product_weighted_metrics`); the headline is unweighted so it
cannot be tuned by reweighting. No weighting is changed after seeing locked
results.

### Secondary

- Macro-F1 over classes with ≥10 truth frames (primary gate candidate), and
  full-vocab macro-F1 with CI.
- Per-quality F1 for all 14 qualities.
- Bass accuracy on known-bass frames.
- Slash accuracy on inversion frames, with a **Wilson 95% CI** (slash support is
  small; a point estimate alone is not evidence).
- Event-level ECE after stitching (duration-weighted).
- Risk–coverage curve and AURC (WS11).
- Boundary F-measure (segmentation) and over-segmentation rate.
- Merged variants: `maj6_min7_merged`, `sus2_sus4_merged`.
- Per-source and per-domain results (DEV-TEST and locked).

### Definitions / implementation

- Labels use the 170 vocabulary. `to_harte()` strips the bass; `X → N` for
  mir_eval. All 170 labels are verified to encode with `mir_eval.chord.encode`
  (`python scripts/eval_chord_v2.py --check-labels`).
- WCSR is `mir_eval.chord.evaluate(ref_intervals, ref_labels, est_intervals,
  est_labels)` on runs of equal labels.
- `N` is included in exact and macro; bass/slash exclude `N` and unknown bass.
- Slash requires **both** chord and bass exact on inversion frames.
- ECE uses the same 10-bin duration-weighted math as
  `app.confidence_calibration`.

### Statistics

- **Track-cluster bootstrap** (1,000 resamples) for each metric; corpora are
  stratified by source. Report 95% percentile CIs.
- **Paired bootstrap** over the same tracks for model comparisons (`a − b`).
- **Wilson CI** for slash (binomial proportion of inversion frames).
- **Minimum detectable effect (MDE)** for a paired comparison:
  `MDE = (z_{0.975} + z_{0.80}) · sd(delta) / sqrt(n_tracks)`.
  With `z ≈ 2.802`:

  | n tracks | sd 0.05 | sd 0.10 | sd 0.20 |
  | ---: | ---: | ---: | ---: |
  | 86 (DEV-TEST) | 0.015 | 0.030 | 0.060 |
  | 120 (locked target) | 0.013 | 0.026 | 0.051 |
  | 160 | 0.011 | 0.022 | 0.044 |

  The placeholder sd is conservative; WS5 replaces it with the measured
  per-track variance of the baseline. A claimed gain smaller than the measured
  MDE is not evidence.
- No p-hacking: the primary metrics and gates below are fixed before Commit 28;
  changes require a written protocol amendment, not a silent redefinition.

---

## 3. Gates (pre-registered; Commit 28 may ratify or change explicitly)

| Gate | Ship-A (server replacement) | Research target |
| --- | --- | --- |
| Full-track WCSR-MIREX vs production | paired-bootstrap lower bound > 0 and ≥ +0.15 abs | ≥0.75 |
| Frame exact (locked) | ≥0.60 | ≥0.65 |
| Macro-F1, classes ≥10 frames (k-fold) | ≥0.50 | ≥0.60 |
| Full-vocab macro-F1 | report with CI | ≥0.45 |
| Slash accuracy (Wilson lower bound) | ≥0.35 | ≥0.50 |
| Bass accuracy (known) | ≥0.80 | ≥0.85 |
| Event ECE (post-stitching) | ≤0.10 | ≤0.05 |
| Accuracy at 80% coverage | ≥ baseline + 0.05 | report AURC |
| Server CPU latency / 4-min song | ≤60 s | ≤30 s |
| Export parity | 100% argmax | 100% argmax |

These replace the old "full 102-class macro ≥0.45" behaviour with a
support-aware macro plus full-vocab reporting. The change is explicit, not
silent.

---

## 7. Confidence and risk–coverage (WS11)

Measured on the cached s96 DEV-TEST probabilities
(`docs/audit/amt/chord_v2_inference_levers.json`); no model was re-run for this
table.

### Candidate confidence signals (window level, after stitching)

| Signal | AURC | Threshold at 80% coverage | Accuracy at 80% coverage |
| --- | ---: | ---: | ---: |
| max-prob | **0.243** | 0.340 | ~0.60 |
| margin (top1 − top2) | 0.245 | 0.114 | ~0.60 |
| 1 − normalised entropy | 0.249 | 0.527 | ~0.60 |

`max-prob` is the best (slightly) of the three. At 5% coverage it reaches ~0.94
exact; at 80% coverage it is only ~0.60. The event-level (run) risk–coverage
AURC is 0.265 with event ECE 0.039. This is the curve the fallback gate must use
— not the legacy >80% N / <0.20 mean-confidence / MT3<0.7 heuristics.

**Ensemble disagreement** (s96 vs s128 argmax) is 35.6% of windows (Wilson 95%
[34.0%, 37.3%]). As a standalone confidence signal it is weaker than max-prob
(risk–coverage AURC 0.365 vs 0.243); use it only in combination with
max-prob/margin.

### Commit 28 calibration procedure (pre-registered)

1. Fit **temperature only** on the calibration split; never fit priors for the
   macro decision (prior calibration overfit in the 170 program).
2. Report temperature, event-level ECE, and the risk–coverage curve on the
   calibration split.
3. Choose fallback thresholds by target **coverage and accuracy**, not by a
   fixed confidence magic number. The current evidence supports reporting
   `max-prob` at 80% coverage with a ~0.60 accuracy floor; the exact gate is a
   Commit 28 decision once the calibrated model exists.
4. Ensemble disagreement is an additional signal when two models are cached
   (`s96` + `s128`); it is evaluated in the same risk–coverage framework.
5. Do not claim event-level calibration from a window-level fit; re-fit/verify
   at the event level after stitching.


---

## 4. What is frozen now vs pending

| Item | Status |
| --- | --- |
| DEV-TEST manifest + hash | **frozen** |
| k-fold groups + calibration split | **frozen** (rebuild after WS7 data additions) |
| Locked-test composition/quota rules | **frozen** |
| Locked-test actual windows | **pending** EGDB-PG + gold set + owner recordings |
| Metrics, CIs, MDE, gates | **pre-registered here** |
| Access ledger | **implemented and tested**; empty |
| mir_eval 170-label coverage | **verified** |
| Product-frequency weights | **proxy** until owner song list; freeze before Commit 28 |

## 5. Verification

```bash
cd backend
.venv-wsl/bin/python -m pytest -q \
  tests/test_chord_v2_eval.py tests/test_chord_v2_splits.py \
  tests/test_chord_v2_access_ledger.py tests/test_chord_v2_vocab_stats.py
.venv-wsl/bin/python scripts/eval_chord_v2.py --check-labels
.venv-wsl/bin/python scripts/chord_v2_splits.py freeze-dev-test
.venv-wsl/bin/python scripts/chord_v2_splits.py build-kfold
.venv-wsl/bin/python scripts/chord_v2_splits.py locked-plan
```

Expected: all 170 labels encode; DEV-TEST = 3,121 windows; k-fold is
deterministic; ledger tests pass; locked plan status `pending_sources`.

## 6. Honest limitations

- The locked test does not exist yet; it cannot be replaced by previously used
  performances. EGDB-PG and the gold set are WS7/owner deliverables.
- Only 53 of 107 supported 170 classes have ≥10 training tracks, so full-vocab
  macro remains noisy; the ≥10-frame macro is the stable gate and the full macro
  is reported with CIs.
- Slash support is small; the Wilson CI is required before claiming a slash
  gate.
- The product-frequency weights are a proxy until the repertoire list is
  supplied; the headline metrics are unweighted so the proxy cannot move the
  main decision.
