# Chord Model v2 — Pretraining Kickoff (Commit 27)

**Status:** draft for owner approval
**Date:** 2026-12-02
**Author:** agent session (pretraining phase)
**Scope:** everything that must be true before a real training run (Commit 28).
The output of the full phase is a `READY_FOR_TRAINING` gate report, plus measured
numbers that replace the placeholders in the Commit 28 spec.

> **Authority note.** `CHORD_170_PROGRAM_REPORT.md` is the source of truth for
> chord state. `CHORD_170_HANDOFF.md` §12 and several of its numbers are stale;
> where they disagree, the program report wins.

---

## 1. Understanding

Branch A (chords) becomes **neural primary → chroma fallback → MT3 fallback only
if WS5 shows MT3-on-mix beats chroma**. MT3/YourMT3+ are demoted to teachers
(pitch-class/note targets, agreement filtering) and an optional low-confidence
fallback. MT3 stays on Branch B (solo, guitar stem). No production code, model
registry, feature flag, schema, frontend, or corrections dataset is changed in
Commit 27. New work lives under `backend/scripts/`, `backend/research/chord_v2/`,
`backend/tests/`, and `docs/chord/v2/`.

Pretraining is **local only** (WSL, GTX 1050). Modal is used only for
`modal volume get`. No training, no hyperparameter search, no multi-seed runs;
only overfit-one-batch and ≤10-minute pipeline smoke tests. Every long job is
resumable, logged to disk, and backgrounded.

**Honest starting point (program report §1):** best honest 170 model is
macro-F1 0.359, exact 0.576, WCSR-MIREX 0.699, bass 0.834, slash 0.266, ECE
0.0147 on the 3,121-window **external fine test**. That set was used for
selection on dozens of configs, so Commit 27 freezes it as **DEV-TEST**. Bass and
ECE pass; full macro (0.45) and slash (0.50) fail, and the macro CI [0.286,
0.367] excludes 0.45. "CQT is saturated" is a hypothesis about this data +
objective + test, not a proven universal ceiling.

---

## 2. WS0 measured inventory (local)

| Item | Measured |
|---|---|
| GPU | NVIDIA GeForce GTX 1050, **4.29 GB**, compute **6.1**; driver 525.104 / CUDA 12.0 |
| CPU | Intel i7-7700HQ, 4 cores / 8 threads, 2.8 GHz |
| RAM | 15 GiB total, ~13 GiB available |
| Disk | WSL `/` 838 GB free; Windows `C:` 170 GB free; `backend/data` 31 GB |
| Python | 3.12.1 (`.venv-wsl`) |
| Stack | tensorflow 2.20.0, tf-keras 2.20.1, torch 2.5.1+cu124, jax 0.10.2, librosa 0.11.0, demucs 4.0.1, basic-pitch 0.4.0, mir_eval 0.8.2 |
| TF GPU (fp32) | **GPU visible; fp32 matmul OK** (2,719 MB usable). TF import is slow (~124 s). Mixed-precision LSTM still expected to fall back to CPU at cc 6.1 — profile, don't assume. |
| CQT (144 bins, hop 0.1 s) | 22.3 s audio → 0.70 s warm (**≈32×RT**, 322 frames/s); 5.76 s cold |
| Demucs `htdemucs_6s`, 22.3 s clip | CPU **127.9 s**, GPU **173.8 s** (first-segment/cuDNN overhead; steady segment ≈1.7–2.0 s) → **≈0.15×RT** |
| BTC 170 inference, 22.3 s clip | CPU **75.5 s**, GPU **93.0 s** (both include model load) → **≈0.30× / 0.24×RT** |
| Export | `onnx` / `onnxruntime` **not installed** (export spike must install locally) |

**Local vs volume.** Local has raw audio and annotations for GuitarSet (2.3 GB),
Guitar-TECHS (11 GB), IDMT (3.2 GB), EGSet12 (106 MB), RWC (7.8 GB), YouTube
crawl (1.5 GB), VST synthetic (2.9 GB). **The 8 final checkpoints, `splits.json`,
and the full fine/Slakh feature caches are only on Modal volumes.** The runs
volume contains all named runs from the program report; the data volume contains
`fine/{guitarset,egset12,idmt_smt_guitar,rwc,guitar_techs,idmt_chords}`,
`slakh_fine`, `slakh_balanced`, `synthetic_guitar`, `muq`, `splits.json`.

**Implication.** CQT and eval are cheap locally. **Demucs domain simulation is
the expensive local step**: 1 h of audio ≈ 6.7 h wall. WS8 must cap the Demucs
subset to ≈3–4 h of audio (~24 h wall), or use cached beds/features only.

---

## 3. Five highest-risk assumptions

1. **The "CQT is saturated" premise may be wrong.** If BTC/CREMA/NNLS score far
   above 0.36 macro / 0.58 exact on the same dev-test windows, the bottleneck is
   objective/representation, not just data. WS5 must measure this before Commit
   28 commits to a data-only plan.
2. **The clean training set may be too thin.** Highest-value data is
   research-only or ambiguous: RWC is NC, BTC weights are NC, the synthetic
   rare-chord corpus derives from JAAH (NC), Slakh's MIDI/audio licence and
   YouTube audio are unresolved. A strict CLEAN track could leave too little
   real guitar data to beat 0.36, and old checkpoints/controls would need
   retraining if provenance changes.
3. **Vocabulary changes invalidate every prior checkpoint.** Adding power-5,
   add9, etc., or introducing bass/slash semantics differently changes the
   label space. The DOWNSTREAM_CONTRACT must prove MusicXML `<harmony>`,
   fretboard/CAGED, `chordFunction.ts`, coach prompts, `tab_assignment`, jam
   prefill, and frontend types handle the chosen vocabulary before Commit 28.
4. **Teacher yield at 1.6 s may not scale.** The 264-clip BTC pilot yielded only
   283 usable windows; precision/yield at the fine scale is unmeasured. If the
   agreement filter kills most windows, pseudo-labelling cannot be the primary
   data-expansion lever.
5. **Local compute may not cover the planned experiments.** 4 GB cc 6.1 GPU,
   ~0.15×RT Demucs, 2-minute TF import, and missing ONNX mean some WS8/WS10/WS14
   work may exceed the local budget. The cheapest unblock is to cap scope or ask
   for a bounded exception; it is not to silently move work to Modal.

---

## 4. Local vs Modal split and estimates

| Work | Where | Est. wall-clock | Disk |
|---|---|---|---|
| WS0 inventory | local | ~1 h | negligible |
| WS1 evidence reconciliation + downstream contract | local, docs only | 4–8 h | negligible |
| WS2 licence matrix + tagging code/tests | local | 1–2 d | negligible |
| WS3 vocabulary histogram | local, cached features/annotations | 4–8 h | <5 GB derived |
| WS4 locked-test design + eval harness + ledger | local | 1–2 d | manifest only |
| Pull 8 checkpoints + `splits.json` + balanced/fine features | **Modal volume get** | 10–30 min | ~1–5 GB |
| WS5 baselines on dev-test (chroma, CRNN, 170 ensembles) | local CPU | hours; cached MT3 timelines re-scored | negligible |
| WS5 reference systems (BTC/Chordino/madmom/CREMA) | local CPU, eval-only | 1–2 d incl. install/licence checks | ~1 GB |
| WS6 CQT parity + snapshot manifest + loader profiling | local | 1 d | features ~1–3 GB |
| WS7 Guitar-TECHS perspective alignment + EGDB-PG subset | local download/parse | 1–2 d (EGDB-PG **ask before download**) | Guitar-TECHS already 11 GB; EGDB-PG subset 27 GB |
| WS8 Demucs/codec/tuning variants | local | **cap ≈3–4 h audio ≈24 h wall** | derived features only |
| WS9 teacher pilot (50–100 clips) | local CPU | 0.5–2 d | ~1 GB |
| WS10 inference levers + ONNX export/latency | local | 1–2 d | ~1 GB |
| WS11 risk–coverage | local | 4–8 h | negligible |
| WS12 corrections schema | local, design only | 4–6 h | none |
| WS13 solo prep (small) | local | 1 d | negligible |
| WS14 cost model + loader/microbench + registry | local | 1 d | negligible |
| WS15 gate report + Commit 28 numbers | local | 4–6 h | none |

No Modal prepare/eval/train job is used. `modal volume get` is the only Modal
operation.

---

## 5. Ordered plan and stop points

1. **P0 (after this approval):** complete WS0 (`LOCAL_COMPUTE_PLAN.md`,
   `ARTIFACT_LEDGER.md`), WS1 (`DOC_DRIFT.md`, `DOWNSTREAM_CONTRACT.md`), WS2
   (`LICENCE_TRACKS.md` + tagging code/tests). Report, then **STOP**.
2. **P1:** WS3 (`V2_VOCAB_DECISION.md`) and WS4 (`V2_EVAL_PROTOCOL.md`, harness,
   split manifests, ledger). Report, then **STOP** for owner approval of
   vocabulary, metric, and locked-test composition.
3. **P2:** WS5/WS6/WS7/WS8. Start downloads and extractions in the background,
   resumable. Report status (what ran, wall-clock, disk, surprises).
4. **P3:** WS9/WS10/WS11/WS13.
5. **P4:** WS12/WS14/WS15 and the `READY_FOR_TRAINING.md` gate.

I will not start Commit 28, touch `app/`, or download >20 GB without asking.

---

## 6. Decisions I need before P1

- **Q1** Commercial intent for shipped weights (how hard does CLEAN bind?).
- **Q2** Gold-set annotation capacity (hours/week) and tool preference.
- **Q3** 30–50 song target repertoire and chord-vocabulary priorities.
- **Q4** Approval to use commercial audio for local evaluation only.
- **Q6** Approval for Slakh/EGDB-PG downloads and GOAT access request.
- **Q7** Modal budget cap for Commit 28 (speed vs cost).
- **Q8** Consent policy: are users told recordings/corrections may train models?

Q5 (local specs) is largely answered by §2; I still need the owner's disk
budget and overnight-job permission.

---

## 7. What I did and did not do

- **Did:** read the authoritative chord docs, AGENTS/PRIORITIES/CODER/eval/
  provenance docs, production chord/solo/correction/confidence code, and the
  chord scripts; ran local hardware/stack/CQT/Demucs benchmarks; inventoried
  local data and Modal volumes; drafted the Commit 27 spec.
- **Did not:** modify production code, start training, run any Modal job, pull
  >20 GB, or claim a gate is reachable. WS1–WS15 remain to be executed after
  approval.
