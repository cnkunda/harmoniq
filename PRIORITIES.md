# Harmoniq — AMT Research Roadmap

Harmoniq is a research project and demo app for **Automatic Music Transcription (AMT)**, focused on guitar. This file is the active work plan. Completed work lives in [`priorities-archive.md`](priorities-archive.md); every new spec follows [`docs/COMMIT_TEMPLATE.md`](docs/COMMIT_TEMPLATE.md).

The immediate research question is no longer “can the pipeline transcribe a song?” — it can, with documented failure modes. The question is whether the pipeline can become a **measured, reproducible guitar-AMT system** whose teacher/student choices, evaluation protocol, and tablature output are defensible against the current research landscape.

---

## At a glance

| | |
| --- | --- |
| **Active research** | **Chord + Solo Model v2 program (Commits 27–36)** — Branch A (chords) and Branch B (solo) pretraining, Modal training, integration, and joint regression. Commit 1 is complete and archived 2026-11-11; see [`priorities-archive.md`](priorities-archive.md). |
| **Tech debt** | **Commits 2–25 complete and archived** — audit in [`techdebt/REPORT.md`](docs/techdebt/REPORT.md); prioritized backlog in [`techdebt/backlog.json`](docs/techdebt/backlog.json) |
| **Publication** | **Commit 26 — Part 3 Blog Post — The Meta-Layer** (deferred; Commit 1 results are now available) |
| **Archive** | [`priorities-archive.md`](priorities-archive.md) (completed and superseded work) |
| **Spec template** | [`docs/COMMIT_TEMPLATE.md`](docs/COMMIT_TEMPLATE.md) |
| **Research framework** | [`docs/RESEARCH.md`](docs/RESEARCH.md) |
| **Evaluation results** | [`docs/EVALUATION.md`](docs/EVALUATION.md) |
| **Known failures** | [`docs/KNOWN_FAILURES.md`](docs/KNOWN_FAILURES.md) |
| **Implementation workflow** | [`docs/CODER.md`](docs/CODER.md) |

---

## Research context

The current pipeline is a four-tier fallback chain:

```
Audio → Demucs 6-stem → two-branch transcription
                          ├── Branch A (chords): full mix / harmonic bed → MT3 → CRNN → chroma
                          └── Branch B (solo):   guitar stem + full mix → MT3 (program-filtered)
                          ↓
                    MusicXML → LessonJSON → practice UI
```

What is already true:

- MT3 is the primary transcriber; the CRNN and chroma paths are confidence-gated fallbacks.
- Two-branch routing is implemented: chords from the full mix, solo from the guitar stem.
- Evaluation exists but is small: 5 songs, 3 pass / 1 warn / 1 fail, chord-focused.
- CRNN real-world accuracy is **34.7%**. MT3 GuitarSet MIREX-25 accuracy is **unverified**: the local 3-track check scored 0.090 and the accuracy test currently skips (see `docs/EVALUATION.md`); do not use the old >80% claim.
- CPU latency is roughly **5 minutes per song**.
- Confidence is a hand-tuned heuristic; the Commit 184 measurement found **ECE 0.7441** on 3 GuitarSet tracks — severe overconfidence. Raw percentages are deliberately not shown in the UI.
- The research community has moved past vanilla MT3: the 2025 AI4Musicians challenge was won by YourMT3+/MusicFM-based systems (F1 ≈ 0.60 vs MT3 ≈ 0.39), and guitar-specific tablature work now treats string/fret assignment as a separate learned task.

This program exists to close the gap between “working demo” and “credible, measured AMT research.”

---

## How this roadmap works

- **One commit = one spec.** Do not combine unrelated work.
- Every spec follows [`docs/COMMIT_TEMPLATE.md`](docs/COMMIT_TEMPLATE.md): status, evidence, goal, research questions, current state, prior art, scope, workstreams, acceptance criteria, verification, risks, references.
- **Acceptance criteria are gates.** A criterion that cannot be verified by a command, artifact, or documented decision is not a criterion.
- **Archive on completion.** Move the full spec to [`priorities-archive.md`](priorities-archive.md) with a completion date and verification summary.
- **Renumbering is allowed.** Active-roadmap numbers are local; archived commits keep their original numbers for traceability.
- **Superseded work stays traceable.** The original spec is preserved in the archive with a pointer to its replacement.

---

## Program map — Branch A (chords) and Branch B (solo)

The v2 program is one pipeline with two branches and a shared research spine.
Numbering is local; archived commits keep their original numbers.

| Commit | Branch | Status | Purpose |
| ---: | --- | --- | --- |
| 27 | Shared / A | **in progress** | Chord v2 pretraining and shared infrastructure (`READY_FOR_TRAINING`) |
| 28 | A | planned | Chord model v2 training on Modal (`READY_FOR_TRAINING` gate) |
| 29 | A | planned | Chord production integration (shadow/canary/rollback) |
| 30 | A | planned | On-device Live Mic student |
| 31 | B | planned | Solo fallback hotfix (Basic Pitch path; can ship early) |
| 32 | Shared | planned | Corrections schema v2 design/implementation |
| 33 | B | approved | Solo v2 pretraining (`READY_FOR_TRAINING_SOLO`); kickoff approved 2026-12-02 |
| 34 | B | planned | Solo model v2 training on Modal |
| 35 | B | planned | Solo production integration (timing/confidence/technique/schema) |
| 36 | Shared / A+B | planned | Joint branch regression, shared-backbone arm, combined latency/export |

**Ordering.** Commit 27 and Commit 33 are local pretraining; Commit 28 and
Commit 34 are Modal training; Commit 29 and Commit 35 are production
integration. Commit 31 is a small, independent fallback fix that can ship
before 33/34. Commit 32 feeds both branches. Commit 36 is the cross-branch gate.

**Shared contracts (do not fork).** Both branches reuse the Commit 27 artifacts
and rules:

- licence tags and CLEAN/RESEARCH arms (`docs/chord/v2/LICENCE_TRACKS.md`);
- append-only locked-test access ledger (`docs/chord/v2/locked_test_access_ledger.jsonl`);
- content-addressed feature snapshot + dataset card;
- CQT/training parity tests and loader profiling;
- event-level confidence / risk–coverage procedure;
- export parity (SavedModel/ONNX) and CPU latency reporting;
- experiment registry (config hash → run dir → metrics JSONL).

**Cross-branch requirement.** Commit 28 must not regress Branch B, and Commit 34
must not regress Branch A. Both must pass a same-song end-to-end smoke test and
the Commit 36 joint gate before either replaces production.

---

## Technical Debt Paydown Program (Commits 2–25) — Complete

All 24 technical-debt commits are complete and archived in [`priorities-archive.md`](priorities-archive.md). The audit lives in [`techdebt/REPORT.md`](docs/techdebt/REPORT.md) and the scored backlog in [`techdebt/backlog.json`](docs/techdebt/backlog.json).

- **Commits 2–12:** CI gates, coverage, Docker drift, configuration docs, npm triage, Python lock/audit, exception narrowing, repo bloat, API centralization, marker hygiene, deployment automation.
- **Commits 13 & 15:** closed as accepted risk (intentional single-maintainer project).
- **Commit 14:** shipped stub flows replaced or gated.
- **Commits 16–25:** job runtime, DB unification, critical-path tests, console-log cleanup, suite runtime, Expo SDK 58 upgrade, backend split, frontend split, dead dependency removal, and the docs refresh.

**Accepted without a commit:** bundled soundfonts/WASM (required for offline playback) and local Compose credentials (development-only). The rationale is recorded in [`techdebt/REPORT.md`](docs/techdebt/REPORT.md); neither item is in [`techdebt/backlog.json`](docs/techdebt/backlog.json).

---

## Commit 26: Part 3 Blog Post — The Meta-Layer

**Status:** deferred — after Commit 1 produces results
**Priority:** P1
**Depends on:** Part 2 published; Commit 1 results for concrete metrics
**Evidence:** [`docs/blog/why-harmoniq-part-2.md`](docs/blog/why-harmoniq-part-2.md) closing paragraph.

### Goal

Write and publish Part 3 of the Harmoniq blog series: building an AI product with AI assistance — the recursive loop of planning, implementing, reviewing, and deciding when to push through a plateau versus change approach.

### Current state

Part 2 is published at harmoniq.ai/blog (owner-confirmed live October 20, 2026) and lives in-repo at [`docs/blog/why-harmoniq-part-2.md`](docs/blog/why-harmoniq-part-2.md). It promises Part 3 at its conclusion:

> “Part 3 will be about the meta-layer of this project: building an AI product with AI assistance, and what that recursive loop taught me about learning, building, and when to push through a plateau versus when to find a different path.”

No Part 3 draft exists. Moving it after Commit 1 means the post can cite measured AMT research results rather than only process anecdotes.

### Scope

- Draft `docs/blog/why-harmoniq-part-3.md` covering the agent-driven workflow (roadmap → spec → commit → review), what the merge/code-review passes surfaced (dead code, stale roadmaps), and honest lessons on process vs. velocity.
- Include concrete examples from this repo: evaluation results, fallback-architecture honesty, and the AMT research programme.
- Publish to harmoniq.ai/blog.
- Link Part 3 from Part 2’s closing paragraph, README, and the [`docs/blog/`](docs/blog/) index.

### Acceptance criteria

- [ ] Part 3 published to harmoniq.ai/blog.
- [ ] Part 2, README, and docs cross-link to Part 3.
- [ ] Post includes real metrics/results from the repo (no placeholder claims).

---

## Commit 27: Chord Model v2 — Pretraining Readiness

**Status:** **in progress** — gate written (`docs/chord/v2/READY_FOR_TRAINING.md`);
**NOT READY** for the full Commit 28 run because EGDB-PG/locked test and the
$30 budget decision are pending. Control + T0 profiling can start.
**Priority:** P0
**Depends on:** owner decisions (vocab, metrics, licence); local WSL CPU/GPU;
`modal volume get` for existing checkpoints/features (no Modal jobs)
**Evidence:** full spec and artifacts in [`docs/chord/v2/`](docs/chord/v2/):
`PRETRAIN_KICKOFF.md`, `COMMIT_27_SPEC.md`, `LOCAL_COMPUTE_PLAN.md`,
`ARTIFACT_LEDGER.md`, `DOC_DRIFT.md`, `DOWNSTREAM_CONTRACT.md`,
`LICENCE_TRACKS.md`, `V2_VOCAB_DECISION.md`, `TARGET_REPERTOIRE.md`,
`V2_EVAL_PROTOCOL.md`, `V2_FEATURE_DATA.md`, `V2_BASELINES.md`,
`V2_INFERENCE_LEVERS.md`, `V2_DATA_REPORT.md`, `V2_TEACHER_PLAN.md`,
`V2_CORRECTIONS_SCHEMA.md`, `V2_TRAIN_INFRA_READINESS.md`,
`V2_SOLO_BRANCH_PLAN.md`, `READY_FOR_TRAINING.md`, plus
`docs/audit/amt/chord_v2_*.json` and the snapshot manifests.

**Goal:** Produce the `READY_FOR_TRAINING` gate and measured numbers that replace
the placeholders in Commit 28: licences, vocabulary, metrics, locked test,
baselines, feature parity, snapshot, domain variants, teacher yield, inference
levers, confidence, and training-cost readiness.

**Research questions:**

1. Which data is commercial-safe, and what fraction of windows is CLEAN?
2. Does 170 remain the right vocabulary, or is a new class justified by data and
   safe for downstream consumers?
3. Does the CQT ceiling survive reference systems (BTC/CREMA/NNLS/madmom), and
   does MT3-on-mix beat chroma for chords?
4. Is teacher/pseudo-label precision high enough at 1.6 s to expand data?
5. Which inference-only levers (Viterbi, tuning, TTA, stitching, export) move
   DEV-TEST and at what latency?
6. What is the measured GPU-hour cost that replaces Commit 28's `R` unit?

**Current state (measured):**

- DEV-TEST re-run of the best two-context 170 ensemble: **exact 0.568, macro
  0.359 (≥10 0.477 / ≥20 0.523), MIREX 0.692, bass 0.830, slash 0.238, ECE
  0.0148** on 3,121 windows / 86 tracks. Production chroma floor: **0.457 exact
  / 0.377 macro (MIREX-25)**. BTC subset: **0.509 exact / 0.289 macro (170)**.
- **Keep 170** (owner-approved); power/add9 are display aliases/flags, not new
  classes. Structural `.lab` markers are filtered.
- Licence matrix complete; **CLEAN 275,848 / RESEARCH 17,869** snapshot windows
  (93.9% CLEAN under the Slakh caveat).
- **Feature tail bug found and fixed**: fine extractors dropped the last 8 frames
  (0.8 s); real corpora re-extracted. Snapshot hash
  `0dfea801…202bd1` (293,717 windows, 2,379 files).
- **Inference levers:** data-estimated 170×170 Viterbi improves exact
  0.555→0.582 and min-support macro 0.469→0.493. s96 latency 0.364 s/window
  (~54 s per 4-min song); s128 ~122 s; SavedModel parity 1.0.
- **Risk–coverage:** max-prob AURC 0.243; 80% coverage ≈0.60 accuracy. Teacher
  agreement (BTC + ensemble, max-prob ≥0.5) yields 36.7% at 84.3% precision on a
  12-track pilot.
- EGDB-PG download is blocked/throttled at the source; the 27 GB subset (or the
  128 GB full archive) is pending an owner download. Guitar-TECHS has no unused
  chord performances for a locked test.

**Scope:**

In:
- WS0 inventory/ledger; WS1 doc drift + downstream contract; WS2 licence/tags.
- WS3 vocabulary decision; WS4 metrics, DEV-TEST, locked-test plan, k-fold,
  ledger; WS5 baselines/references; WS6 parity/snapshot/loader; WS7 data
  curation; WS8 domain variants; WS9 teacher pilot; WS10 inference levers;
  WS11 confidence/risk–coverage; WS12 corrections schema design; WS13 solo
  repro; WS14 cost model; WS15 `READY_FOR_TRAINING.md`.

Out:
- Any `backend/app/` or frontend change.
- Real training, hyperparameter search, or Modal jobs (Commit 28).
- Uploading commercial audio or raw audio to Modal/git/third parties.
- Selecting on the locked test.

**Workstreams:** W0 inventory, W1 evidence/contract, W2 licences/tags, W3 vocab,
W4 eval/locked test, W5 baselines, W6 parity/snapshot/loader, W7 data, W8 domain
variants, W9 teacher, W10 inference levers, W11 confidence, W12 corrections
design, W13 solo repro, W14 cost, W15 gate. Full details in
[`docs/chord/v2/COMMIT_27_SPEC.md`](docs/chord/v2/COMMIT_27_SPEC.md).

**Acceptance criteria:**

- [ ] Licence matrix + per-window tags; clean-only loader tested.
- [ ] Vocabulary decision approved; downstream contract shows consumers handle
  the 170 set (or lists Commit 29 fixes).
- [ ] DEV-TEST frozen as regression; locked test composed, ≤35% per corpus, with
  access ledger and k-fold manifests.
- [ ] Baselines (production chroma/CRNN, chroma floors, BTC/references, 170
  ensembles) with CIs on identical windows.
- [ ] CQT parity passes; snapshot manifest/hash built; float16 features.
- [ ] EGDB-PG/Guitar-TECHS additions ingested/audited (or explicitly pending).
- [ ] Domain variants and tuning study measured.
- [ ] Teacher precision/yield pilot measured.
- [ ] Inference levers and export parity/latency measured.
- [ ] Confidence/risk–coverage procedure defined.
- [ ] Cost model measured; Commit 28 `R` replaced.
- [ ] `READY_FOR_TRAINING.md` all PASS/FAIL with evidence.
- [ ] `npm run lint` and chord tests green before each commit.

**Verification:**

```bash
cd backend
.venv-wsl/bin/python -m pytest -q tests/test_chord_v2_*.py
.venv-wsl/bin/python scripts/eval_chord_v2.py --check-labels
cd .. && npm run lint
```

**Risks / open questions:** licence ambiguity (Slakh/BTC/MT3/Demucs) is flagged
for counsel; EGDB download is an external blocker; the locked test needs owner
recordings/gold set. Q1–Q8 are answered in `PRETRAIN_KICKOFF.md` except the
repertoire list (now frozen as a 40-song proxy) and the EGDB delivery.

---

## Commit 28: Chord Model v2 — Production Training Program (Modal)

> **Branch A of the program map.** Branch B is Commit 34; the joint gate is
> Commit 36. Reuses Commit 27's licence tags, ledger, snapshot, loader, and
> confidence/export infrastructure.

**Status:** planned — blocked on Commit 27 (Chord v2 Pretraining) `READY_FOR_TRAINING.md` gate
**Priority:** P0
**Depends on:** Commit 27 (local pretraining: licence tracks, vocab decision, locked test + k-fold manifests, baselines, dataset snapshot, parity test, cost model)
**Evidence:** [`docs/chord/CHORD_170_PROGRAM_REPORT.md`](docs/chord/CHORD_170_PROGRAM_REPORT.md) (best ensemble: macro 0.359, exact 0.576, MIREX 0.699, bass 0.834, slash 0.266, ECE 0.0147 on the dev-test; selected on that same set), [`docs/EVALUATION.md`](docs/EVALUATION.md) W5 (production MT3-template chords: accuracy 0.2026, ECE 0.7281, 526 tracks), W2 (MT3 chord acc 0.2667, YourMT3+ 0.2164), and the Commit 27 deliverables in `docs/chord/v2/`.

### Goal

Train, on Modal GPUs only, a neural chord model that becomes Branch A's primary engine (neural → chroma → MT3 only if Commit 27 shows MT3 adds value), selected under a pre-registered protocol that is not contaminated by test-set selection, with a commercial-clean licence arm, an event-level calibrated confidence, and an exportable server artifact (ONNX/SavedModel, no Keras-version fragility). Production integration is a separate commit (see Out of scope).

### Research questions

- **RQ1.** What is the honest performance of the current best recipe on the locked protocol (k-fold dev, locked test, full tracks, product domains), and how much survives the CLEAN licence arm?
- **RQ2.** Which data additions move the primary metric beyond the minimum detectable effect: Guitar-TECHS multi-perspective, EGDB-PG subset, Demucs-bed/codec/tuning variants, licence-clean pseudo-labels?
- **RQ3.** Does a transposition-equivariant / root-relative model, a joint chord+bass decoder trained from scratch, or a hard-class curriculum beat the control under paired bootstrap?
- **RQ4.** Does noisy-student self-training with a clean teacher plus an MT3/YourMT3+ pitch-class agreement filter add precision-verified data at useful scale?
- **RQ5.** Can the ensemble be distilled into one server model within the latency budget with no meaningful loss, and is event-level confidence calibrated enough to drive the fallback gate (risk-coverage)?
- **RQ6.** Can a shared chord/solo backbone help both branches without regressing either (joint gate with Commit 34, evaluated in Commit 36)?

### Current state

- The chord research baseline is saturated for CQT + flat objective + 96/128-frame contexts + ensembles (program report sec 7). Numbers were selected on the dev-test; its macro CI is [0.286, 0.367] and RWC is 52% of its windows.
- The production chord path measures ~0.20 (W5) on a different manifest. No identical-window comparison existed before Commit 27.
- Training so far ran on a single A10G with sequential sweeps and a Keras `Sequence` loader. Throughput and the cheapest adequate GPU class are unmeasured.
- Checkpoints depend on tf_keras 2.20 and custom layers. Export parity and CPU latency are measured in Commit 27 WS10.

### Measured inputs from Commit 27 (2026-12-02)

Append-only update; the original placeholders above remain for traceability.

- DEV-TEST two-context 170 ensemble: **exact 0.568, macro 0.359 (≥10 0.477 /
  ≥20 0.523), MIREX 0.692, bass 0.830, slash 0.238, ECE 0.0148** (3,121
  windows / 86 tracks). Production chroma floor: **0.457 exact / 0.377 macro
  (MIREX-25)**. BTC subset: 0.509 exact / 0.289 macro (170).
- Vocabulary: **keep 170** (owner-approved); power/add9 are aliases/flags.
- Snapshot: `0dfea801…202bd1`, **293,717 windows / 2,379 files**, 93.9% CLEAN /
  6.1% RESEARCH, float16 materialized. Feature tail bug fixed and real corpora
  re-extracted.
- Lever: data-estimated 170×170 Viterbi improves exact 0.555→0.582 and
  min-support macro 0.469→0.493.
- Latency/export: s96 0.364 s/window (~54 s per 4-min song), s128 0.815 s/window
  (~122 s), SavedModel parity 1.0. Single model is at the 60 s target; the
  two-model ensemble is over budget and needs distillation/batching.
- Risk–coverage: max-prob AURC 0.243; ~0.60 accuracy at 80% coverage; ensemble
  disagreement is weaker alone (AURC 0.365).
- Teacher agreement pilot: BTC + s96 agreement, max-prob ≥0.5 → **36.7% yield
  at 84.3% precision** on 12 tracks.
- **Cost (critical):** local CPU step 96/3 = 38.1 examples/s; projected R =
  **3.57–10.71 GPU-hours** under 5–15× speedup. The 54R plan is ≈193–578
  GPU-hours (≈$212–$636 at $1.10/h), so the **$30 cap cannot fund the full
  plan** without a much faster measured GPU step. Commit 28 T0 must profile
  T4/L4/A10G first; a $30-scoped plan is T0 + control + one data arm.
- Pending external blockers: EGDB-PG download/curation and the completed locked
  test. `READY_FOR_TRAINING.md` is therefore **not yet fully PASS**.

### Prior art

- Program report sec 6 and sec 12.4 (negative-results index) — do not repeat without a changed premise.
- Structured chord decomposition (ISMIR 2017, 2019), curriculum learning for rare chords (ISMIR 2021), ChordFormer (arXiv:2502.11840), Noisy Student for rare chords (arXiv:2012.07055).

### Scope

- Train and select models from the frozen Commit 27 dataset snapshot (features only, float16, licence/domain/performance tags).
- Two arms in every phase: **RESEARCH** (all data) and **CLEAN** (CC BY/owned/consented only).
- Selection only on track-grouped k-fold dev folds. Calibration only on the held-out calibration split. The locked test is evaluated through the access ledger once per release candidate.
- Output: model artifacts on the runs volume, export (ONNX/SavedModel) with parity report, calibration artifact, risk-coverage thresholds, model card, licence statement per artifact.

### Out of scope (follow-up commits)

- Production integration (`chord_inference.py` rewrite for 170-class stitching, new transition matrix, gate retuning, ChordEvent/UI changes) — **Commit 29**: shadow mode, canary, rollback.
- On-device Live Mic student and on-device CQT extractor — **Commit 30**.
- Solo-branch fixes and benchmark follow-through — **Commit 31**.
- Corrections schema v2 implementation and consent UX — **Commit 32**.
- Any change to the vocabulary after Commit 27 approval.

### Compute policy

- Modal is used for training, k-fold, calibration fits and teacher inference at scale only. Data acquisition, feature building, baselines and smoke tests stay local (Commit 27).
- Upload features only. No raw audio, no commercial audio, ever.
- GPU class chosen by the Commit 27 profiling procedure (T4/L4/A10G). Seeds and arms run in parallel (`Function.map`/`spawn`), jobs use `modal run --detach`, resumable checkpoints, retries, and a hard timeout.
- **Budget:** planning unit **R** = one full-schedule run of the 96/3 model. Commit 27 WS14 measured **R = 3.57–10.71 GPU-hours** (5–15× speedup assumption), so the 54R plan is ≈$212–$636 and **exceeds the $30 cap**. T0 profiling must replace the projection before T1; a $30-scoped plan is T0 + control + one data arm. Spend is reported at every 25% of the cap; stop and ask at the cap.

### Workstreams

**T0 — Gate check + GPU profiling.** Verify every item of `READY_FOR_TRAINING.md`; full training fails closed, but T4/L4/A10G profiling is allowed while the locked test is pending. Record the measured GPU step and re-cost before T1.

**T1 — Control re-baseline (≈ 6R).**
Retrain the best known recipe (96-frame/3-block, guitar + balanced Slakh → guitar/synthetic fine-tune as applicable) on the new snapshot and vocabulary, 3 seeds × {RESEARCH, CLEAN}, with k-fold CV.
Hypothesis: the recipe reproduces within seed noise on the new protocol. Outputs: honest control CIs, seed variance, and the clean-vs-research gap.
Kill/stop: if the control is >0.05 below the program-report numbers on the dev-test, stop and debug (leakage fix, feature parity, vocab effect) before spending more.

**T2 — Data levers (≈ 12R).**
Additive arms on the control, 3 seeds each, same budget:

1. Guitar-TECHS all perspectives
2. EGDB-PG subset
3. Demucs-bed + codec + tuning variants (domain-matched)
4. (1)+(2)+(3) combined

Metric: primary + domain-stratified results. Adopt an arm only if the paired-bootstrap Δ exceeds the MDE from Commit 27 and exact/MIREX/ECE do not regress. Run a learning-curve sub-experiment (25/50/100% of added data) on the best arm to decide whether to scale EGDB-PG to the full 135 GB.

**T3 — Objective/architecture (≈ 8R screening + 9R finalists).**
Arms, screened at 0.5R × 2 seeds, finalists at full schedule × 3 seeds:

- (a) transposition-equivariant / root-relative output and shift-equivariant frequency handling
- (b) joint (chord, bass) decoder trained from scratch with component-consistency loss (not a post-hoc composition head)
- (c) hard-class curriculum
- (d) sub-semitone augmentation (+-50 cents) with the tuning variants
- (e) (a)+(b)+(c) combined
- (f) shared chord/solo backbone with Commit 34 T3(d); adopt only if neither branch regresses beyond noise (Commit 36)

Kill criteria: drop an arm that does not beat control by the MDE on its target metric (min-support macro for a/c, slash for b) while holding exact/MIREX. Document losers in the negative-results index.

**T4 — Noisy student (≈ 6R + teacher inference).**

- Round 1: teacher = best CLEAN ensemble plus an MT3/YourMT3+ pitch-class agreement filter on licence-verified unlabeled audio.
- Retain only labels meeting the Commit 27 precision target.
- Retrain the student with a pseudo-label weight sweep.
- Round 2 only if round 1 beats the MDE.
- BTC-labelled data is RESEARCH-arm only.

**T5 — Final models (≈ 10R + 3R).**

- Top configurations × 5 seeds.
- Choose the final ensemble on k-fold.
- Distill into a single student (target: within 1 point of the ensemble on the primary metric at ≤ the Commit 27 latency budget).
- Temperature calibration on the calibration split; event-level ECE; risk-coverage thresholds.
- Export to ONNX/SavedModel with 100% argmax parity.

**T6 — Release-candidate evaluation.**

- One locked-test run per candidate through the ledger: full-track and window metrics, per-domain, per-corpus, CLEAN and RESEARCH separately, CIs, error analysis (rare classes, slash, over-segmentation), failure gallery.
- Compare against the production pipeline and reference systems from Commit 27 on identical data.

**T7 — Model card and handoff.**
Licence statement, data lineage (snapshot hash), known failures, recommended gating thresholds, and the Commit 29 integration contract.

### Proposed gates (placeholders — ratified or changed in `V2_EVAL_PROTOCOL.md`; never moved silently)

| Gate | Ship-A (server, replaces production) | Research target |
| --- | --- | --- |
| Full-track WCSR-MIREX vs production pipeline | Paired-bootstrap lower bound of gain > 0 and gain ≥ +0.15 abs | ≥ 0.75 |
| Frame exact accuracy (locked) | ≥ 0.60 | ≥ 0.65 |
| Macro-F1, classes with ≥ 10 test frames (k-fold) | ≥ 0.50 | ≥ 0.60 |
| Full-vocab macro-F1 (secondary, with CI) | report | ≥ 0.45 |
| Slash accuracy | ≥ 0.35 | ≥ 0.50 |
| Bass accuracy (known) | ≥ 0.80 | ≥ 0.85 |
| Event-level ECE (post-stitching) | ≤ 0.10 | ≤ 0.05 |
| Risk-coverage: accuracy at 80% coverage | ≥ baseline + 0.05 | report AURC |
| Server CPU latency per 4-min song (model only) | ≤ 60 s | ≤ 30 s |
| Export parity | 100% argmax | 100% argmax |
| CLEAN arm | meets Ship-A | gap to RESEARCH reported |

### Acceptance criteria

- [ ] T0: `READY_FOR_TRAINING.md` all PASS, linked in the run report.
- [ ] T1: control reproduced with 3-seed CIs for both arms; deviation from program-report numbers documented.
- [ ] T2–T4: every arm has a paired-bootstrap result vs control, a decision (adopt/drop), and negative results added to the index.
- [ ] T5: final model(s) exported; parity report shows 100% argmax; calibration artifact and risk-coverage thresholds committed.
- [ ] T6: locked-test evaluation recorded in the ledger (one entry per candidate, clean git tree); Ship-A gates evaluated and reported pass/fail with CIs for CLEAN and RESEARCH separately.
- [ ] Total Modal spend ≤ approved cap; per-phase spend table committed.
- [ ] No raw or commercial audio on any Modal volume (audit listing committed).
- [ ] Model card with licence statement and dataset snapshot hash.
- [ ] `PRIORITIES.md`/`README`/`docs/EVALUATION.md` updated with the measured results; stale MT3 ">80%" claim removed.
- [ ] Joint branch smoke test with Commit 34 outputs passes (Commit 36).

### Verification

```bash
cd backend
python -m pytest -q tests/test_chord_vocab_170.py tests/test_chord_eval_170.py \
  tests/test_chord_v2_*.py                      # includes parity, snapshot, ledger, mir_eval vocab tests
python scripts/eval_chord_v2.py --ledger-check  # refuses dirty tree; appends to access ledger
python scripts/check_snapshot.py --manifest data/chord_v2/snapshots/<hash>/manifest.json
python scripts/export_chord_v2.py --verify-parity --checkpoint <run>   # ONNX/SavedModel argmax parity
modal volume ls harmoniq-chord170-data /           # confirms features only, no raw audio
cd .. && npm run lint
```

### Risks

- **Vocab change** invalidates earlier checkpoints, so controls must be retrained (budgeted in T1).
- **Test contamination:** mitigated by the ledger, the dev/locked/calibration split, and pre-registered metrics.
- **Overfitting to RWC/GuitarSet:** per-corpus caps and domain-stratified reporting.
- **Label noise:** the Commit 27 audit queue; adopt corrections only with review.
- **CLEAN arm underperforms:** report the gap honestly. Ship-A applies to the CLEAN artifact if commercial intent (Q1) binds.
- **Cost overrun:** screening at 0.5R, kill criteria, 25% spend checkpoints, and a hard cap.
- **Export fragility:** the parity check is a gate, and Commit 27 de-risks it before any training.
- **Pseudo-label yield** stays low as in the 264-clip run (283 windows): T4 is skipped, not forced, if the pilot precision/yield is poor.

### References

Program report sec 6–8 and 12.4; `docs/chord/v2/*` (Commit 27 deliverables); `docs/EVALUATION.md` W2/W5; ISMIR 2017/2019/2021 chord papers; arXiv:2502.11840; arXiv:2012.07055.

---

## Commit 29: Chord Model v2 — Production Integration

**Status:** planned — blocked on Commit 28 and the approved vocab/metrics
**Priority:** P0
**Depends on:** Commit 28; Commit 27 `DOWNSTREAM_CONTRACT.md`; access ledger
**Evidence:** `docs/chord/v2/DOWNSTREAM_CONTRACT.md`; Commit 28 model card and
export parity report; `docs/chord/v2/V2_INFERENCE_LEVERS.md`.

**Goal:** Wire the trained Branch A model into production as the primary chord
engine (neural → chroma → MT3 only if Commit 27/28 evidence justifies MT3), with
a 170-class transition matrix, bass/slash handling, UI/schema compatibility,
shadow mode, canary, and one-command rollback.

**Scope:**

In:
- Replace the 25-class chord inference path with the exported 170-class model
  and stitcher; rebuild the transition matrix for 170; key constraint.
- Emit `ChordEvent` with root-position `chord` + separate `bass`/`inversion`;
  map `X→N` at the API boundary.
- Apply the six downstream fixes from `DOWNSTREAM_CONTRACT.md` §3A
  (MusicXML map, intervals, chord DB, jam prefill, correction UI, transition
  matrix).
- Feature flag, shadow comparison, canary cohort, rollback, registry/provenance
  docs, model card.

Out:
- Retraining or vocabulary changes (Commit 28/27).
- Solo branch (Commit 35).
- On-device Live Mic (Commit 30).

**Acceptance criteria:**

- [ ] Branch A neural path is primary; chroma fallback; MT3 only if measured to
  add value.
- [ ] 170 transition matrix and key constraint; slash/bass behavior matches the
  contract.
- [ ] Downstream consumers pass the §3A tests; `X→N` policy implemented.
- [ ] Shadow mode shows no regression; canary gates and rollback verified.
- [ ] Registry/provenance/evaluation docs updated; model card includes licence
  statement and snapshot hash.
- [ ] Joint branch smoke test with Commit 34 passes (Commit 36).

**Verification:**

```bash
cd backend
python -m pytest -q tests/test_chord_v2_*.py tests/test_musicxml_builder.py \
  tests/test_musicxml_slash.py tests/test_chord_vocab_170.py
cd .. && npm run lint
```

**Risks:** transition-matrix drift, slash/bass UI regressions, downstream label
gaps, feature-flag leakage. Mitigate with shadow/canary and the contract tests.

---

## Commit 30: On-Device Live Mic Student

**Status:** planned — after Commit 28/29
**Priority:** P1
**Depends on:** Commit 28 (teacher), Commit 29 (serving contract)
**Evidence:** W3 student (0.5128 GuitarSet root, 0.002986 ms/frame); Commit 27
latency/export; `HARMONIQ_STUDENT_ENABLED` path.

**Goal:** Distill the server chord model into a CPU/mobile student with an
on-device CQT/mel front-end, TFLite/ONNX export, and a latency budget for Live
Mic Mode, without changing the server contract.

**Scope:** distillation, student architecture, on-device feature extraction,
TFLite/ONNX conversion, parity/latency/memory, feature flag and fallback.
**Out:** server model changes, solo branch, schema changes.

**Acceptance criteria:**

- [ ] Student export parity with the teacher on DEV-TEST argmax.
- [ ] CPU latency target met (e.g. <120 ms per 1.6 s window) with measured
  memory; on-device CQT parity.
- [ ] Feature flag/fallback; no server regression; model card/provenance.

**Verification:** export/parity script, latency report, `npm run lint`.

**Risks:** INT8/Flex conversion fragility, device variance, drift from server
vocabulary. Keep the server path as fallback and report the accuracy gap.

---

## Commit 31: Solo Fallback Hotfix (Basic Pitch path)

**Status:** planned — can ship before Commits 27/33
**Priority:** P0 (small)
**Depends on:** none (confirm bugs with the Commit 33 WS1 repro tests if already written; otherwise write them first in this commit)
**Evidence:** `backend/app/solo_inference.py` (read 2026-12-02): onsets/offsets snapped to `beat_grid.beats` and `by_slot` keeps one note per beat slot; `_merge_boundary_notes` computes `resolved` and never uses it, and a note that starts before a 12.8 s boundary and ends after it is in neither `closed_notes` nor `remaining`.

### Goal

Stop the Basic Pitch fallback (and tab generation if it shares the path) from discarding fast notes and boundary-spanning notes, without changing schemas or the MT3 primary path.

### Scope

- Replace beat-slot selection with a time-overlap monophonic selector that keeps fast runs (8th/16th) and drops only genuinely overlapping lower-amplitude notes.
- Snap to a subdivided grid (derived from the beat grid; triplet-aware if the grid is swung) or leave the time unsnapped when the grid is coarser than the note spacing. No schema change; raw-time retention is Commit 35.
- Remove `_merge_boundary_notes` window logic, or fix it so spanning notes are retained. It is a chord-window artefact.
- Verify whether `build_gp5_from_note_events` / tab generation has the same beat-slot loss; fix only if confirmed, in this commit.

### Out of scope

MT3 solo path changes, schema changes, YourMT3+ wiring, scoring changes (Commits 33–35).

### Acceptance criteria

- [ ] Regression tests: synthetic 16th-note run keeps all notes; a note spanning a 12.8 s boundary survives; swung eighths are not collapsed.
- [ ] On a local GuitarSet solo subset, fallback note onset F1 at ±50 ms is reported before/after (numbers committed in the PR notes; must not regress).
- [ ] `python -m pytest -q` from `backend/` and `npm run lint` pass.
- [ ] `docs/KNOWN_FAILURES.md` updated.

### Verification

```bash
cd backend
python -m pytest -q tests/test_solo_inference*.py tests/test_tab_*.py
python scripts/quick_smoke_test.py
cd .. && npm run lint
```

### Risks

Changing note density changes tab difficulty and skeleton filtering. Run the existing tab tests and review the fixtures.

---

## Commit 32: Corrections Dataset v2 and Consent UX

**Status:** planned — design from Commit 27 WS12; implementation after 27/33
**Priority:** P1
**Depends on:** Commit 27 WS12 (`V2_CORRECTIONS_SCHEMA.md`); Commit 33 data
contracts; legal/privacy review
**Evidence:** `backend/app/corrections_dataset.py` (v1); Commit 27 WS12 design;
`docs/chord/v2/LICENCE_TRACKS.md`; user-correction loop evidence in the 170
program report §8.3.

**Goal:** Turn in-app corrections into a licence- and privacy-safe training
source for both branches: stable ids, feature snapshots, model provenance,
consent/terms version, data-origin class, sampling policy, deletion/opt-out, and
gold-set QA.

**Scope:**

In:
- Additive schema v2 (audio sha256, time range, pipeline/model/feature versions,
  predicted top-k + bass/inversion + confidence, corrected chord/bass/inversion,
  ambiguity tag, consent/terms version, origin class, retention/deletion,
  feature snapshot).
- Sampling policy (entropy, ensemble disagreement, rare-class/inversion quotas,
  random control), gold-set QA, consent UX requirements, and no-account
  attribution/withdrawal.
- Persist feature snapshots independently of job-dir purges.

Out:
- Training with corrections at scale (later commit).
- Raw audio upload by default; YouTube-ingested data is excluded from training.

**Acceptance criteria:**

- [ ] Schema v2 is additive and backward-compatible; v1 rows still load.
- [ ] Consent/terms version and deletion/opt-out path defined and tested.
- [ ] Feature snapshot persisted; job purge does not lose it.
- [ ] Sampling policy and gold-set QA documented; no YouTube-ingested data in
  training.
- [ ] `npm run lint` and backend tests pass.

**Verification:** schema/loader tests, consent/deletion tests, `npm run lint`.

**Risks:** privacy/consent gaps, label quality, retention. Mitigate with
minimisation, explicit consent, gold QA, and deletion tests.

---

## Commit 33: Solo Model v2 — Pretraining Readiness

**Status:** ready — kickoff approved 2026-12-02; P0 execution not started
**Priority:** P0
**Depends on:** Commit 27 shared infrastructure (licence tags, access ledger,
snapshot format, loader, export/confidence); Commit 31 fallback baseline
**Evidence:** full spec at [`docs/solo/v2/COMMIT_33_SPEC.md`](docs/solo/v2/COMMIT_33_SPEC.md);
source brief [`docs/chord/v2/SOLO_PROMPT.md`](docs/chord/v2/SOLO_PROMPT.md);
W2/W3/W4/W5 artifacts.

**Goal:** Produce `READY_FOR_TRAINING_SOLO.md` plus measured numbers that replace
the placeholders in Commit 34: metrics, locked test/gold solo set, baselines,
error taxonomy, data, technique/tab/tuning prototypes, teacher feasibility,
confidence, scoring robustness, and cost.

**Research questions:** best engine per domain; YourMT3+ fine-tune vs framewise
student; which data moves the MDE; shared chord/solo backbone; calibrated note
confidence for "approximate bar" flags.

**Current state:** production solo is stock MT3 on the guitar stem + Basic Pitch
fallback; MT3 note confidence is a 0.9 placeholder; W3 solo head F1 0.0; W4 tab
is symbolic only; W2 onset F1 MT3 0.5092 vs YourMT3+ 0.5723. Commit 27 WS13
confirms the Basic Pitch boundary/beat-slot defects for Commit 31.

**Scope:** WS0 inventory; WS1 code/evidence audit + repro tests + downstream
contract; WS2 solo licence tags; WS3 metrics; WS4 DEV-TEST/locked test/gold solo
set; WS5 baselines/error taxonomy; WS6 separation/leakage; WS7 data/owner
recordings/reamp; WS8 technique; WS9 tuning/tab; WS10 lead/harmony; WS11 timing;
WS12 confidence; WS13 scoring robustness; WS14 teacher/student/shared backbone;
WS15 cost; WS16 gate. **Out:** production changes, real training, schema changes.

**Acceptance criteria:** the 16-item `READY_FOR_TRAINING_SOLO.md` checklist in
[`docs/solo/v2/COMMIT_33_SPEC.md`](docs/solo/v2/COMMIT_33_SPEC.md), including
repro tests, licence tags, approved metrics/locked test, baselines/error
taxonomy, separation benchmark, data/recording protocol, technique/tab/tuning,
lead/harmony blue-note safety, timing/scoring, note confidence, teacher yield,
cost model, and the gate report. `npm run lint` and backend tests green.

**Verification:**

```bash
cd backend
.venv-wsl/bin/python -m pytest -q tests/test_solo_v2_*.py tests/test_chord_v2_solo_branch.py
.venv-wsl/bin/python scripts/eval_solo_v2.py --ledger-check
cd .. && npm run lint
```

**Risks / open questions:** S1–S8 in the full spec (lead/rhythm scope, owner
recordings/gear, commercial intent, bar usability thresholds, Slakh/EGDB-PG/
MedleyDB/GOAT, overnight jobs, tab completeness vs precision, amp-sim/IR).

---

## Commit 34: Solo Model v2 — Production Training Program (Modal)

> **Branch B of the program map.** Branch A is Commit 28; the joint gate is
> Commit 36. Reuses Commit 27/33's licence tags, ledger, snapshot, loader, and
> confidence/export infrastructure.

**Status:** planned — blocked on Commit 33 (Solo v2 Pretraining) `READY_FOR_TRAINING_SOLO.md` gate
**Priority:** P0
**Depends on:** Commit 33; shared Commit 27/33 infrastructure (licence tags, ledger, snapshot format, loader, experiment registry)
**Evidence:** `docs/EVALUATION.md` W2 (guitar-filtered onset F1: MT3 0.5092, YourMT3+ 0.5723; leakage 0.6962 vs 0.5756; RTF 3.16 vs 0.19), W3 (student solo F1 0.0), W4 (tab accuracy 0.5893 symbolic only), W5 note confidence placeholder 0.9, and the Commit 33 deliverables in `docs/solo/v2/`.

### Goal

Train, on Modal GPUs only, a guitar-only solo transcription model (onset, frame, offset, string activity, f0 contour) that replaces stock MT3 on Branch B, with per-note calibrated confidence, a measured technique head, per-song tuning handling, and an exportable server artifact. Selection is under a pre-registered protocol with a locked test. Integration is Commit 35.

### Research questions

- **RQ1.** On identical clips and the Demucs-stem domain, how do production (MT3), YourMT3+, Basic Pitch, f0+onset baselines and the new model compare on note, bar-level, tab and technique metrics?
- **RQ2.** Does fine-tuning YourMT3+ with guitar-only decoding beat a framewise guitar model distilled from it? What does each cost at inference?
- **RQ3.** Which data moves the primary metric beyond the MDE: owner recordings, reamped variants, Guitar-TECHS perspectives, EGDB-PG, IDMT d2/d3, filtered pseudo-labels, Demucs-stem domain data?
- **RQ4.** Can a shared backbone with the chord model help both branches without regressing either?
- **RQ5.** Is multi-system-agreement + model-probability note confidence calibrated enough to gate "approximate bar" flags and coaching hedges?

### Current state

- Production solo is stock MT3 on the Demucs guitar stem with GM guitar-program filtering; Basic Pitch fallback is patched in Commit 31. MT3 note confidence is 0.9 for every note.
- Technique tags are heuristic and unscored. The W3 student's solo head produced 0.0 F1.
- Tab assignment is a symbolic DP; audio→string/fret has never been scored.
- Training infrastructure and local measurements come from Commit 33 WS15.

### Scope

- Train from the frozen Commit 33 snapshot (features only; licence/domain/performance tags). Two arms throughout: **RESEARCH** and **CLEAN**.
- Frameworks: YourMT3+ fine-tuning is PyTorch, the framewise student may be TF or PyTorch. Use separate Modal images. Never install torch into the TF chord image.
- Selection on track/performance-grouped k-fold only. Calibration on its own split. The locked test goes through the ledger once per release candidate.
- Outputs: model artifacts, export (ONNX/SavedModel) with parity report, calibration artifact, tuning/technique module versions, model card, licence statement.

### Out of scope

- Integration: schema changes (raw + quantised times, confidence, technique fields), solo decoder wiring, tab/score changes, stem-referenced scoring, shadow/canary (Commit 35).
- On-device solo student.
- Learned Fretting-Transformer (revisit only if Commit 33 WS9 justifies it).

### Compute policy

Modal for training and large-scale teacher inference only. Features and labels only, never raw commercial audio. GPU class from the Commit 33 profiling procedure. Parallel seeds/arms, `modal run --detach`, resumable checkpoints, hard timeouts. Budget unit **S** = one full-schedule run of the framewise model. Commit 33 WS15 replaces the placeholder with a measured value. Spend is reported every 25% of the cap, and work stops at the cap.

### Workstreams

**T0 — Gate check (no GPU).** Every item of `READY_FOR_TRAINING_SOLO.md` is PASS.

**T1 — Control (≈ 6S).**

- (a) YourMT3+ guitar-filtered, zero-shot, plus fine-tune on existing real data only.
- (b) Framewise model from scratch on existing real data.
- 3 seeds × {RESEARCH, CLEAN}, with k-fold.
- Kill: if (a) zero-shot does not reproduce the W2 numbers within noise on the new protocol, stop and debug the harness.

**T2 — Data levers (≈ 12S).** Additive arms on the better control, 3 seeds each:

1. owner recordings (DI/amp/mic)
2. reamped variants
3. Guitar-TECHS all perspectives + EGDB-PG subset + IDMT d2/d3
4. Demucs-stem-domain data (Slakh stems and bed-separated mixes)
5. combined

Adopt an arm only if the paired-bootstrap gain exceeds the MDE on the primary metric, with domain-stratified results and no regression on blue-note or fast-passage recall. Run a learning-curve sub-experiment on owner recordings to decide how much more to record.

**T3 — Architecture and heads (≈ 8S screening + 9S finalists).** Screened at 0.5S × 2 seeds, finalists at full schedule × 3 seeds:

- (a) fine-tuned YourMT3+ (guitar-only vocabulary)
- (b) framewise model with onset/frame/offset/string/f0 heads
- (c) (b) distilled from (a) on filtered pseudo-labels
- (d) (b) with a shared chord backbone (multi-task, with Commit 28 T3(f)) — adopt only if neither branch regresses beyond noise

Drop any arm that fails to beat control by the MDE on its target metric. Record losers in the negative-results index.

**T4 — Technique and tuning heads (≈ 4S).** Learn only what the Commit 33 deterministic prototypes cannot do:

- bend/vibrato refinement from the f0 head;
- tuning/capo estimator hardening on owner and reamped data.

Keep the deterministic detector as the default unless the learned one wins on P/R and cents error.

**T5 — Noisy student / pseudo-labels (≈ 6S + teacher inference).** Run only if the Commit 33 pilot precision/yield justify it. The teacher is YourMT3+ (or the best clean model) with agreement filters. BTC-like NC-weight teachers apply to the RESEARCH arm only.

**T6 — Finals (≈ 10S + 3S).**

- Top configs × 5 seeds.
- Choose the final model on k-fold.
- Note-level confidence fit and calibration.
- "Approximate bar" threshold.
- Export with 100% parity on note decisions (frame argmax and decoded note sets).

**T7 — Release-candidate evaluation.** One locked-test run per candidate through the ledger: note, bar-level, tab (audio→string/fret and ±2-fret position), technique, confidence (ECE/AURC), separation-domain and distortion-domain splits, per-corpus. Compare to production and to the Commit 33 baselines. Include a failure gallery and an error taxonomy.

**T8 — Model card and handoff.** Licence statement, snapshot hash, known failures, recommended confidence thresholds, and the Commit 35 integration contract (schema, scoring changes).

### Proposed gates (placeholders, ratified in `V2_SOLO_METRICS.md`)

| Gate | Ship-B (replaces production solo) | Research target |
| --- | --- | --- |
| Onset+pitch F1 (±50 ms), locked, Demucs-stem domain | paired-bootstrap gain over production, lower CI bound > 0, gain ≥ +0.10 abs | ≥ 0.70 |
| Onset+pitch F1 (±50 ms), clean/DI domain | ≥ production + 0.05 | ≥ 0.80 |
| Bar-level usability rate (thresholds from S4) | ≥ production + 0.15 | ≥ 0.75 |
| Fast-passage recall (≥ 6 notes/s bucket) | ≥ production + 0.10 | report |
| Blue-note / out-of-key note recall | no regression vs control | ≥ 0.85 |
| Position accuracy from audio (±2 frets) | ≥ production DP + 0.05 | ≥ 0.85 |
| Exact string/fret from audio | report | ≥ 0.65 |
| Bend event recall / cents error | recall ≥ 0.70, MAE ≤ 30 cents | ≥ 0.85 / ≤ 20 |
| Vibrato recall | ≥ 0.70 | ≥ 0.85 |
| Note-level ECE | ≤ 0.10 | ≤ 0.05 |
| Risk-coverage: precision at 80% note coverage | ≥ baseline + 0.05 | report AURC |
| Server CPU time per 4-min stem (model only) | ≤ 90 s | ≤ 45 s |
| Export parity | 100% | 100% |
| CLEAN arm | meets Ship-B | gap reported |

### Acceptance criteria

- [ ] T0 complete; `READY_FOR_TRAINING_SOLO.md` linked in the run report.
- [ ] T1 control reproduced with 3-seed CIs for both arms.
- [ ] T2–T5: every arm has a paired-bootstrap result vs control, an adopt/drop decision, and negative results added to the index.
- [ ] T6: final model exported with parity report; confidence calibration artifact and thresholds committed.
- [ ] T7: locked test in the ledger (one entry per candidate, clean tree); Ship-B gates reported pass/fail with CIs for CLEAN and RESEARCH separately.
- [ ] Modal spend ≤ approved cap with per-phase table; no raw/commercial audio on any volume (listing committed).
- [ ] Model card with licence statement and snapshot hash.
- [ ] `docs/EVALUATION.md`, `docs/RESEARCH.md`, `docs/KNOWN_FAILURES.md` updated with measured results.
- [ ] Joint branch smoke test with Commit 28 outputs passes (Commit 36).

### Verification

```bash
cd backend
python -m pytest -q tests/test_solo_v2_*.py       # metrics, ledger, parity, snapshot, technique, tuning tests
python scripts/eval_solo_v2.py --ledger-check     # refuses dirty tree; appends to access ledger
python scripts/export_solo_v2.py --verify-parity --checkpoint <run>
python scripts/check_snapshot.py --manifest data/solo_v2/snapshots/<hash>/manifest.json
modal volume ls <solo-data-volume> /              # features only
cd .. && npm run lint
```

### Risks

- **Domain gap:** the Demucs-stem domain differs from the research corpora. The mitigation is stem-domain training/eval data and separate reporting.
- **Licence:** YourMT3+ weights and several datasets are unverified. The CLEAN arm may lose accuracy, and the gap is reported.
- **Autoregressive failure repeats** (W3). The framewise design avoids token decoding, with YourMT3+ fine-tune as the comparison.
- **Harmony or technique heuristics delete idiomatic notes:** blue-note recall is a gate.
- **Separate framework images** add Modal setup cost.
- **Small own-recording set overfits:** report learning curves and use it mainly for locked test and technique heads.
- **Gold set small:** MDE is stated, and claims are limited to what it can detect.

### References

`docs/EVALUATION.md` W2–W5; Fretting-Transformer (arXiv:2506.14223); TART (arXiv:2510.02597); YourMT3+ (arXiv:2407.04822); MR-MT3 (arXiv:2403.10024); `docs/solo/v2/*` (Commit 33 deliverables).

---

## Commit 35: Solo Model v2 — Production Integration

**Status:** planned — blocked on Commit 34
**Priority:** P0
**Depends on:** Commit 34; Commit 33 `DOWNSTREAM_CONTRACT_SOLO.md`; Commit 31
fallback fix; shared ledger/export
**Evidence:** Commit 34 model card/export; `docs/solo/v2/V2_SOLO_TIMING.md`,
`V2_SOLO_CONFIDENCE.md`, `V2_SOLO_SCORING.md`, `V2_SOLO_TAB.md`.

**Goal:** Replace stock MT3 on Branch B with the trained solo model, preserving
raw and display-quantised time, per-note confidence, technique tags, and
string/fret positions, with schema changes, tab/score integration, shadow mode,
canary, and rollback.

**Scope:**

In:
- Solo decoder wiring; dual raw + quantised time; note confidence; technique
  fields; string/fret; part_role; bar_timestamps.
- MusicXML/GP5/skeleton/hardest-bar/SmartScroll/score/coach/lick/jam consumers
  per the downstream contract.
- Feature flag, shadow, canary, rollback, model registry/provenance/model card.

Out:
- Chord branch integration (Commit 29).
- Retraining (Commit 34) or vocabulary changes.
- Corrections implementation (Commit 32).

**Acceptance criteria:**

- [ ] Branch B uses the new model; Basic Pitch/MT3 fallback remains gated.
- [ ] Raw + quantised time, confidence, technique, string/fret fields implemented
  without breaking consumers.
- [ ] Tab/score/coach paths pass contract tests; blue-note/chromatic recall is
  not reduced by harmony filtering.
- [ ] Shadow/canary show no regression; rollback verified.
- [ ] Registry/provenance/docs updated; joint gate with Commit 28 passes
  (Commit 36).

**Verification:** `tests/test_solo_v2_*.py`, schema/consumer tests, ledger check,
`npm run lint`.

**Risks:** schema migration, tab/score regressions, confidence over/under-gating,
technique heuristics deleting idiomatic notes. Use shadow/canary and the
blue-note recall gate.

---

## Commit 36: Joint Branch Regression and Shared-Backbone Gate

**Status:** planned — blocked on Commits 29 and 35
**Priority:** P1
**Depends on:** Commit 29 (chord serving), Commit 35 (solo serving); Commit 27/33
shared snapshot/ledger; Commit 28/34 final models
**Evidence:** Commit 28/34 model cards; `docs/chord/v2/DOWNSTREAM_CONTRACT.md`;
`docs/solo/v2/DOWNSTREAM_CONTRACT_SOLO.md`; the shared-backbone arm in Commit 34
T3(d) and the chord multi-task arm.

**Goal:** Prove the two new branches work together: one feature/backbone
contract, same-song end-to-end chord+solo, no cross-branch regression, combined
latency/export, and a shared-backbone/multi-task arm evaluated under the same
protocol.

**Scope:**

In:
- Same-song end-to-end smoke and regression suite (chord + solo + MusicXML/GP5/
  tab/score).
- Shared CQT/backbone contract; a multi-task or shared-encoder arm trained and
  compared to the two single-branch models.
- Combined CPU latency/memory/export parity; cross-branch failure gallery.
- Joint model card: both branches, licences, snapshot hash, known failures,
  rollback.

Out:
- Production rollout of either branch (29/35).
- New vocabulary or schema beyond 29/35.

**Acceptance criteria:**

- [ ] Same-song end-to-end test passes for chord and solo branches, with a
  documented failure taxonomy.
- [ ] No cross-branch regression beyond the pre-registered MDE; each branch
  still meets its gates.
- [ ] Shared-backbone/multi-task arm is either adopted with a measured gain or
  documented as a negative result.
- [ ] Combined latency and export parity meet the Commit 28/34 budgets.
- [ ] Joint model card and rollback plan committed.

**Verification:** end-to-end Playwright/API smoke, chord+solo tests, export
parity, latency report, `npm run lint`.

**Risks:** shared backbone regresses one branch; joint latency exceeds budget;
schema conflicts. Mitigate with the paired-bootstrap gate, distillation, and
per-branch rollback.

---

## Code review findings (2026-12-02) — schedule before release

Found reviewing the Commit 22/23 changes and the new modules during the whole-site pass. CR-1 is pre-existing (present in the archived `main.py`); the rest were found in the refactored code. None block Commit 26, but CR-1 should be fixed before any public deployment.

| ID | Severity | Location | Issue | Suggested fix |
| --- | --- | --- | --- | --- |
| CR-1 | **High (security)** | `backend/app/routers/system.py:91` | `GET /lesson-file` serves any file under the backend root with no allowlist or extension check — `rel=.env` (present on disk) and `rel=app/main.py` are readable. Containment uses `str.startswith`, which a sibling-prefix path can bypass. | Restrict `rel` to `data/jobs/**` (and any intended asset roots), require an audio suffix, use `Path.is_relative_to`, and/or gate with a token. Add a regression test asserting `rel=.env` is rejected. |
| CR-2 | Medium (race) | `src/session/useTheoryAnnotation.ts:27` | Debounce clears the timer but not an in-flight request; a slower older fetch can overwrite the annotation for the current chord. | Add a monotonic request id or `AbortController`; ignore results whose chord/position no longer matches. |
| CR-3 | Medium (race) | `components/home/useHomeDashboard.ts:150` | `refresh()` has no in-flight token; focus refresh plus regenerate/demo/Spotify callbacks can interleave, letting an older result overwrite newer lessons/plan/error state. | Guard with a request-sequence ref and apply results only when the token is current. |
| CR-4 | Low (bug) | `src/home/homeDerivations.ts:21` | `relativeDateLabel` divides midnight deltas by 24h and floors; on the spring-forward DST day yesterday is 23h → labelled "Today". | Compare calendar dates (UTC-normalised date parts) instead of raw millisecond division. |
| CR-5 | Low (resource) | `components/jam/useJamSession.ts:359` | `hotSwapJamBacking` creates and plays `next` through a ~600ms fade before storing it in `soundRef`; unmount or a seek/fade throw leaves `next` playing (leak). | Track `next` in a ref immediately and clean it up on error/unmount. |
| CR-6 | Low (bug) | `src/home/homeDerivations.ts:32` | `computeValidPlanSlotIndex` compares only `slots[0]`; plans sharing the first slot but differing later keep a stale slot index. | Compare the full slot signature (array of `lesson_ref`/`title`). |
| CR-7 | Low (convention) | `components/fretboard/FretboardToolbar.tsx`, `components/fretboard/FretboardSvg.tsx` | New components use bare `Pressable` (10 + 1 uses), violating the design-system rule to use `AnimatedPressable`. | Migrate to `AnimatedPressable`, preserving behaviour and accessibility labels. |
| CR-8 | Low (convention) | `components/jam/useJamSession.ts`, `src/jam/jamSummaryRunner.ts`, `components/study/StudyCorrectionModals.tsx`, `src/session/useTheoryAnnotation.ts` | Raw `console.*` in new modules instead of `createLogger`. | Migrate to `createLogger`; keep `log.warn` / `log.error`. |
| CR-9 | Low | `backend/app/routers/score.py:24` | `POST /score` returns `str(exc)` for every exception as a 400, leaking internals and misclassifying server errors as client errors. | Catch known score errors; map unexpected exceptions to 500 with a generic message and a server-side log. |

---

## Completed foundation

Completed work is archived; do not re-open it unless a regression is found, in which case create a new commit rather than editing history.

| Track | Commits | Status |
| --- | --- | --- |
| Phase 0 / Phase 1 foundation | 0.1–97 | Archived |
| Phase 2 chord pipeline + MT3-primary migration | 98–155 | Archived |
| Engagement and product features | 159–168 | Archived |
| Infrastructure (tempo, queues, fingerprinting, stem export) | 169–173 | Archived |
| Agents and pitch detection | 177–179 | Archived |
| Verification, calibration, and native environment | 181–184 | Archived |
| Technical debt paydown | 2–25 | Archived |

See [`priorities-archive.md`](priorities-archive.md) for the full specs, implementation notes, and verification records.
