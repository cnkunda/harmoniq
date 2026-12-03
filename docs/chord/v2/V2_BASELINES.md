# Chord Model v2 — Baselines and Reference Systems (WS5)

**Status:** partial; neural ensemble re-run and full BTC run are still in
progress on local CPU. Completed numbers are measured and reproducible.
**Date:** 2026-12-02
**Set:** the frozen 3,121-window DEV-TEST (GuitarSet p05 1,176; EGSet12 63;
IDMT 265; RWC-P 1,617), unless a subset is stated.
**Artifacts:** `docs/audit/amt/chord_v2_chroma_baseline.json`,
`docs/audit/amt/chord_v2_btc_baseline_subset.json`, and the program report for
the 170 ensemble.

---

## 1. Measured table

| System | Space | Scope | Exact | Macro-F1 | Notes |
| --- | --- | --- | ---: | ---: | --- |
| Production chroma floor (restricted maj/min/7/maj7/min7) | MIREX-25 | full DEV-TEST, 86 tracks | **0.457** | **0.377** | folded CQT templates; no model |
| 170-class chroma templates | 170 | full DEV-TEST | 0.048 | 0.041 | all 14 qualities; weak at exact 170 |
| Production 25-class CRNN (`app/chord_model.keras`) | MIREX-25 | GuitarSet p05, 324 windows | **0.043** | 0.016 | Phase 0 artifact; N-biased |
| BTC 170 (research reference) | 170 | **12-track subset** (3/source) | **0.509** | **0.289** | CC-BY-NC-SA / research-only |
| BTC 170 | MIREX-25 | same 12-track subset | 0.618 | — | reference |
| Best 170 two-context ensemble (local re-run) | 170 | full DEV-TEST, 3,121 windows | **0.568** | **0.359** | s96-synth + s128; exact 0.568, MIREX 0.692, bass 0.830, slash 0.238, ECE 0.0148 |
| Best 170 ensemble (program report) | 170 | full DEV-TEST | 0.576 | 0.359 | same recipe; selection-contaminated reference |

The neural ensemble was re-run locally through `scripts/eval_chord_170.py`
(two checkpoints, 96/128 contexts) and reproduces the report: **exact 0.568,
macro-F1 0.359 (≥10 support 0.477, ≥20 support 0.523), MIREX 0.692, bass 0.830,
slash 0.238, ECE 0.0148** on 3,121 windows / 86 tracks. Per-source exact:
GuitarSet 0.476, EGSet12 0.476, IDMT 0.747, RWC 0.609. The report's 0.576 exact
is the three-context ensemble; the two-context re-run is the comparable
measurement here. DEV-TEST was used for selection, so these remain diagnostics,
not an unbiased estimate.

### Notes on comparability

- The chroma floor is evaluated in MIREX-25 (the production vocabulary). The
  170-class chroma row is the stricter 170 exact task; it is not comparable to
  the 25-class exact row.
- BTC was run on a 12-track subset to keep the local CPU budget sane (~12 tracks
  already take ~15 min including model load). A full 86-track BTC run would take
  roughly 4–6 h on this machine; it is queued, not claimed.
- CREMA, madmom, and Chordino/NNLS were **not run**: CREMA is TF1-era, madmom's
  chord models are NC and the package is fragile on NumPy 2, and Chordino needs a
  Vamp host. They remain optional reference checks, not gates.

---

## 2. Decision outputs

### (i) Does "CQT is saturated" survive BTC?

**Partially, and it is not overturned.** BTC 170 reaches **0.509 exact / 0.289
macro on a 12-track subset**, while the 170 ensemble reaches **0.568 exact /
0.359 macro on the full DEV-TEST**. The subset is not the same set, so the
comparison is directional: BTC is a strong reference but not far above the 170
CQT models, and no reference system is shown far above 0.36 macro / 0.58 exact
on the same windows. The honest conclusion is: **the saturation claim is not yet
refuted**, but a full same-set BTC run is required before Commit 28 commits to a
data-only plan. If BTC on the full DEV-TEST lands materially above the 170
ensemble, the bottleneck is objective/representation, not data.

### (ii) Does MT3-on-mix beat plain chroma for chords?

**No, on the available evidence.** W5 measured the production MT3-template chord
path at **0.2026 accuracy / ECE 0.7281** over 526 tracks, while the plain chroma
floor reaches **0.457 exact / 0.377 macro** on DEV-TEST. MT3 remains useful as a
teacher/data generator and on Branch B (solo, guitar stem), but it does not earn
a Branch A fallback slot over chroma. Recommendation: remove MT3 from the Branch
A fallback chain in the production-integration commit, keep it on Branch B, and
bank the runtime. (The decision is provisional until the same-window MT3
timelines from W5 are re-scored on DEV-TEST; the W5 artifacts are committed.)

### (iii) What is production's true floor on DEV-TEST?

- **Chroma: 0.457 exact / 0.377 macro (MIREX-25).** This is the floor the new
  model must beat.
- **Shipped 25-class CRNN: 0.043 exact on GuitarSet p05** (Phase 0). The neural
  fallback is far below chroma on this distribution.
- The 170 ensemble's 0.576 exact / 0.359 macro is measured in 170 space and is
  the current research ceiling, not yet a production comparison.

---

## 3. Reproduce

```bash
cd backend
.venv-wsl/bin/python scripts/chord_v2_chroma_baseline.py \
  --out ../docs/audit/amt/chord_v2_chroma_baseline.json
.venv-wsl/bin/python scripts/chord_v2_btc_baseline.py --limit-per-source 3 \
  --out ../docs/audit/amt/chord_v2_btc_baseline_subset.json
# full two-context ensemble (long; local CPU)
.venv-wsl/bin/python scripts/eval_chord_170.py \
  --checkpoint data/chord170/v2_staging/checkpoints/context-s96-b3-s2-ft-synth/best.keras \
  --checkpoint-b data/chord170/v2_staging/checkpoints/context-s128-b4-s1/best.keras \
  --context-frames 96 --context-frames-b 128 \
  --data-root data/chord170/v2_eval \
  --sources guitarset,egset12,idmt_smt_guitar,rwc --split test \
  --crop-window 16 --batch-size 128 \
  --out ../docs/audit/amt/chord_v2_baseline_ensemble_96_128.json
```

## 4. Limitations

- The 170 ensemble number is the local two-checkpoint re-run (matches the
  program-report recipe); the 0.576 exact report value is the three-context
  ensemble.
- BTC is a 12-track subset; no CIs are claimed for it yet.
- Reference systems other than BTC are not measured locally.
- The DEV-TEST was used for selection; none of these numbers is a locked-test
  result.
