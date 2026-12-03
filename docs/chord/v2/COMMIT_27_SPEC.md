# Commit 27: Chord Model v2 — Pretraining Readiness

**Status:** in progress — added to `PRIORITIES.md` as Commit 27
**Priority:** P0
**Depends on:** owner go-ahead; `modal volume get` for existing checkpoints/fine
features; WS3 vocabulary decision; WS4 metric/locked-test approval; licence
answers (Q1/Q4/Q6)
**Evidence:** `docs/chord/CHORD_170_PROGRAM_REPORT.md`,
`docs/chord/CHORD_170_IMPLEMENTATION.md`,
`docs/chord/CHORD_170_PHASE0_BASELINE.md`, `docs/audit/amt/chord170_*.json`,
`docs/audit/amt/w2_*` and `w5_*`, local WS0 measurements in
`docs/chord/v2/PRETRAIN_KICKOFF.md`.

**Goal:** Produce an evidence-backed `READY_FOR_TRAINING` gate for the Chord
Model v2 program: licences, vocabulary, metrics, locked evaluation, baselines,
data, feature parity, domain simulation, teacher yield, inference levers,
export/serving, and training-infrastructure cost are measured and frozen so
Commit 28 (Modal real training) can start without re-litigating them.

**Research questions:**

1. Which training data is commercial-safe, and what fraction of current and
   planned windows is CLEAN?
2. Does the 170-class vocabulary match the target repertoire, or is a new class
   (e.g. power 5, add9) justified by data and safe for downstream consumers?
3. What is production's true floor on the frozen DEV-TEST, and do reference
   systems (BTC/CREMA/NNLS/madmom) show the CQT ceiling is a data/objective
   bottleneck rather than a representation limit?
4. Does MT3-on-mix beat plain chroma for chords? If not, what does removing it
   from Branch A save?
5. Is teacher/pseudo-label precision and yield high enough at 1.6 s to expand
   real data locally, and at what scale?
6. Which inference-only levers (tuning, TTA, beat-level Viterbi, stitching,
   export) move the dev-test, and what is the export/latency story?
7. What is the measured GPU-hour cost and loader throughput that replaces the
   Commit 28 cost placeholders?

**Current state:** best honest 170 model is macro-F1 0.359 / exact 0.576 /
WCSR-MIREX 0.699 / bass 0.834 / slash 0.266 / ECE 0.0147 on 3,121 windows used
for selection. Bass and ECE pass; macro and slash fail. Local GPU is a 4 GB
GTX 1050 (cc 6.1); Demucs runs at ≈0.15×RT, CQT at ≈32×RT, TF import ≈124 s.
Checkpoints and fine caches are on Modal volumes; local raw audio exists for
GuitarSet, Guitar-TECHS, IDMT, EGSet12, RWC, YouTube, and VST synthetic.

**Prior art / external signals:** program report §8 (data acquisition and
metric options); commitment to `mir_eval`; BTC/YourMT3+/MR-MT3 teacher results;
W5 calibration ECE 0.7281; the 2025–2026 MIREX ACE/SLASH lines. See References.

**Scope:**

In:
- Evidence reconciliation and downstream-consumer contract (WS1).
- Licence matrix, CLEAN/RESEARCH tracks, and backward-compatible per-window
  licence/domain tagging (WS2).
- Vocabulary/repertoire analysis and recommendation (WS3, owner decision).
- Frozen DEV-TEST, new locked test, access ledger, cluster-aware k-fold,
  pre-registered metrics, and an eval harness (WS4, owner decision).
- Local baselines and reference systems on identical windows (WS5).
- CQT feature parity, content-addressed snapshot manifest, loader profiling
  (WS6).
- Guitar-TECHS multi-perspective and EGDB-PG curation; label-noise/alignment
  audits (WS7).
- Demucs/codec/tuning domain variants with a local time cap (WS8).
- Teacher/precision-yield pilot (WS9).
- Inference-only levers and ONNX/serving spike under `backend/research/`
  (WS10).
- Risk–coverage calibration procedure (WS11).
- Corrections schema v2 design only (WS12).
- Small solo-branch repro/eval harness (WS13).
- Cost model, loader microbench, registry/entrypoint smoke test (WS14).
- `READY_FOR_TRAINING.md` gate report (WS15).

Out:
- Any production code, registry, feature flag, schema, frontend, or
  `corrections_dataset.py` change (write it up and ask instead).
- Real training, hyperparameter search, multi-seed runs, or Modal
  prepare/eval/train jobs.
- Uploading commercial/copyrighted audio to Modal, git, or third parties.
- Selecting a model on the locked test; touching it without the access ledger.
- Downloading >20 GB or deleting anything without explicit approval.

**Workstreams:**

| ID | Deliverable | Gate |
| --- | --- | --- |
| W0 | `LOCAL_COMPUTE_PLAN.md`, `ARTIFACT_LEDGER.md` (sha256/size/licence) | Every artifact has location + licence class |
| W1 | `DOC_DRIFT.md`, `DOWNSTREAM_CONTRACT.md` | Contradictions listed; every chord-string consumer classified |
| W2 | `LICENCE_TRACKS.md` + tagging code/tests | Clean-only loader excludes RWC/IDMT/JAAH/BTC-pseudo/YouTube |
| W3 | `V2_VOCAB_DECISION.md` | Recommendation with per-class data support (owner STOP) |
| W4 | `V2_EVAL_PROTOCOL.md`, harness, manifests, ledger | mir_eval parses every 170 quality; locked test frozen (owner STOP) |
| W5 | `V2_BASELINES.md` + audit JSON | Production, chroma, references, 170 ensembles on identical windows |
| W6 | Snapshot manifest + parity tests + loader profile | Max/mean feature differences reported; manifest hashed |
| W7 | `V2_DATA_REPORT.md` + dataset cards | Perspectives aligned; labels audited; no silent relabel |
| W8 | Domain-variant assets + `V2_DOMAIN_*.md` | Variants built within local budget; DEV-TEST variants exist |
| W9 | `V2_TEACHER_PLAN.md` | Precision/yield curves measured on pilot |
| W10 | `V2_INFERENCE_LEVERS.md` | Levers measured; ONNX argmax parity + latency |
| W11 | Risk–coverage section + script/tests | AURC and gating procedure specified |
| W12 | `V2_CORRECTIONS_SCHEMA.md` | Additive schema, consent/sampling/retention designed |
| W13 | `V2_SOLO_BRANCH_PLAN.md` | Beat-slot/boundary claims confirmed or refuted with repro |
| W14 | `V2_TRAIN_INFRA_READINESS.md` | Measured examples/s and GPU-hour table |
| W15 | `READY_FOR_TRAINING.md` | Every checklist item PASS/FAIL with evidence |

**Acceptance criteria:**

- [ ] Licence matrix complete from primary sources (URL + retrieval date);
  every current/planned dataset and checkpoint component classified, with
  ambiguities flagged for counsel.
- [ ] Per-window licence/domain tags implemented additively; a clean-only loader
  is tested to exclude RWC, IDMT, JAAH-derived synthetic, BTC pseudo-labels, and
  YouTube.
- [ ] Vocabulary decision approved; `DOWNSTREAM_CONTRACT.md` shows every
  consumer handles the chosen qualities, slash bass, X, and N (or lists exact
  required changes outside this commit).
- [ ] DEV-TEST frozen as a regression set, with a written record that it was
  used for selection.
- [ ] Locked test composed, stratified, ≤35% from any corpus, frozen in a
  manifest; access ledger refuses a dirty tree and appends provenance.
- [ ] Track/performance-cluster-aware k-fold and a separate calibration split
  are frozen in manifests.
- [ ] Metrics pre-registered (WCSR on full tracks, frame exact, min-support
  macro-F1, bass/slash, per-quality, ECE, risk–coverage/AURC, boundary F),
  `mir_eval` quality-parsing tests pass, cluster/paired bootstrap and minimum
  detectable effect reported.
- [ ] Baselines table with CIs on identical windows/tracks (production chroma
  and CRNN, chroma floor, references where licences allow, 170 ensembles);
  answers the three WS5 decision questions.
- [ ] CQT parity test reports max/mean differences and rounding effect between
  production and training extractors; training-side fixed if needed.
- [ ] Content-addressed snapshot manifest (sha256, counts, splits,
  feature_version) built reproducibly; dataset card written.
- [ ] Guitar-TECHS perspectives aligned (≤100 ms) and ingested; EGDB-PG subset
  (if approved) labelled, split by track, audited.
- [ ] Label-noise/alignment audit emits a ranked review queue; per-source noise
  estimates recorded; no silent relabelling.
- [ ] Domain variants (Demucs bed, AAC/Opus/MP3, tuning, EQ/IR where licensed)
  built for a stratified subset and for DEV-TEST, within the local budget.
- [ ] Teacher pilot measures precision/yield at 1.6 s for BTC, YourMT3+/MT3
  pitch-class, and the 170 ensemble; recommends a scale and compute split.
- [ ] Inference levers measured: tuning, transposition TTA, beat-level
  Viterbi, stitching/per-frame accuracy, edge frames, over-segmentation.
- [ ] ONNX/SavedModel export proves argmax parity on DEV-TEST and reports CPU
  latency and memory for single model and two-model ensemble.
- [ ] Calibration/risk–coverage procedure defined for Commit 28 (temperature
  only; prior calibration rejected on evidence).
- [ ] Loader throughput measured; cost model and Modal GPU-class decision
  procedure written; Commit 28 numbers updated from placeholders.
- [ ] `READY_FOR_TRAINING.md` has every item PASS/FAIL with evidence and a
  cheapest-unblock note for each FAIL.
- [ ] `npm run lint` passes and the chord test suite is green before each
  commit; each new script has a co-located pytest.
- [ ] Only files created by this commit are staged; no production files changed.

**Verification:**

```bash
# Frontend gate (mandatory even for backend-only commits)
npm run lint

# Chord + new pretraining tests (from backend/)
.venv-wsl/bin/python -m pytest -q \
  tests/test_chord_vocab_170.py tests/test_chord_labels_170.py \
  tests/test_chord_eval_170.py tests/test_external_splits.py \
  tests/test_chord_calibration.py tests/test_chord_eval_baseline.py \
  tests/test_chord_v2_pretrain_*.py

# Evidence artifacts
ls docs/chord/v2/{PRETRAIN_KICKOFF,COMMIT_27_SPEC,LOCAL_COMPUTE_PLAN,ARTIFACT_LEDGER,DOC_DRIFT,DOWNSTREAM_CONTRACT,LICENCE_TRACKS,V2_VOCAB_DECISION,V2_EVAL_PROTOCOL,V2_BASELINES,V2_DATA_REPORT,V2_TEACHER_PLAN,V2_INFERENCE_LEVERS,V2_SOLO_BRANCH_PLAN,V2_CORRECTIONS_SCHEMA,V2_TRAIN_INFRA_READINESS,READY_FOR_TRAINING}.md
ls docs/audit/amt/v2_*.json
```

**Risks / mitigations:**

| Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- |
| CLEAN track too thin for a competitive model | High | High | Measure CLEAN window fraction in WS2 early; keep RESEARCH track separate; ask owner/counsel before deciding |
| "CQT saturated" premise wrong | Medium | High | WS5 reference systems on identical windows; state the decision explicitly |
| Vocabulary change invalidates checkpoints | High | High | Freeze vocab in P1 with owner sign-off; retrain controls in Commit 28 |
| Teacher yield too low at 1.6 s | Medium | High | WS9 pilot before scaling; report curves, not point estimates |
| Local compute too slow (Demucs/export) | High | Medium | Cap WS8 to ≈3–4 h audio; stop and ask before exceeding; export spike is bounded |
| Locked-test leakage / selection bias | Medium | High | Performance-cluster splits, access ledger, no selection on locked test |
| Pseudo-label licence contamination | High | High | Tag every window; clean-only loader test; exclude NC teachers from CLEAN |
| Scope creep into production | Medium | High | Hard rule: no `app/` edits; write up and ask |

**Open questions / assumptions:**

- 🛑 Q1 commercial intent for shipped weights — decides how hard CLEAN binds.
- 🛑 Q2 gold-set annotation capacity and tooling.
- 🛑 Q3 target repertoire and vocabulary priorities.
- 🛑 Q4 commercial audio for local evaluation only.
- 🛑 Q6 Slakh/EGDB-PG downloads and GOAT access request.
- 🛑 Q7 Commit 28 Modal budget cap.
- 🛑 Q8 consent policy for recordings/corrections.
- ⚠️ Q5 disk/overnight permission: WS0 found 838 GB free WSL / 170 GB free C:;
  assuming overnight local jobs are allowed unless told otherwise.

**References:**

- `docs/chord/CHORD_170_PROGRAM_REPORT.md` — authoritative chord state and
  ceilings.
- `docs/chord/CHORD_170_IMPLEMENTATION.md` — phase log and negative results.
- `docs/chord/CHORD_170_PHASE0_BASELINE.md` — deployed-model provenance.
- `docs/EVALUATION.md`, `docs/RESEARCH.md`, `docs/KNOWN_FAILURES.md` — pipeline
  metrics, W2/W5 results, known failure modes.
- `docs/MODEL_PROVENANCE.md`, `docs/eval/REPRODUCIBILITY.md` — model archive and
  reproduction commands.
- Program report §8/§12 (accessed 2026-12-02) — data sources, licences, MIREX
  links.
