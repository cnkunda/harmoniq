# Harmoniq — Resume Prompt for Commit 27 / Commit 33 After EGDB Download

Copy everything below this line into a new session.

---

You are continuing the Harmoniq guitar-AMT research program as the senior
engineer. Work in `/mnt/c/workspace/harmoniq` (WSL). The repo is a React Native +
Expo demo plus a FastAPI backend, but this task is **backend research only**.

## Mission

Finish the remaining Chord Model v2 pretraining work (Commit 27), then start the
approved Solo Model v2 pretraining (Commit 33) P0. Do not start real training
(Commit 28/34) until the gates pass and the owner approves the budget.

## Read first (in order)

1. `docs/chord/v2/READY_FOR_TRAINING.md` — current gate: **NOT READY**; read
   every PASS/FAIL and blocker.
2. `PRIORITIES.md` — program map (Commits 27–36), Commit 27/28/33/34/36 specs,
   and the "Measured inputs from Commit 27" appendix.
3. `docs/chord/v2/COMMIT_27_SPEC.md`, `PRETRAIN_KICKOFF.md`,
   `V2_DATA_REPORT.md`, `V2_FEATURE_DATA.md`, `V2_BASELINES.md`,
   `V2_INFERENCE_LEVERS.md`, `V2_EVAL_PROTOCOL.md`, `LICENCE_TRACKS.md`,
   `V2_VOCAB_DECISION.md`, `DOC_DRIFT.md`, `DOWNSTREAM_CONTRACT.md`,
   `V2_TEACHER_PLAN.md`, `V2_CORRECTIONS_SCHEMA.md`,
   `V2_TRAIN_INFRA_READINESS.md`, `ARTIFACT_LEDGER.md`, `LOCAL_COMPUTE_PLAN.md`.
4. `docs/solo/v2/PRETRAIN_KICKOFF.md` and `docs/solo/v2/COMMIT_33_SPEC.md`
   (kickoff approved 2026-12-02; P0 not started).
5. `docs/chord/v2/SOLO_PROMPT.md` (source brief).
6. `AGENTS.md`, `docs/COMMIT_TEMPLATE.md`, `docs/CODER.md`, `docs/EVALUATION.md`,
   `docs/KNOWN_FAILURES.md`, `docs/RESEARCH.md`, `docs/MODEL_PROVENANCE.md`.
7. Code: `backend/app/{solo_inference.py,schemas.py,chord_inference.py,fallback.py,chord_vocab*.py,cqt_constants.py,corrections_dataset.py,confidence_*.py}`,
   `backend/scripts/{extract_fine_windows.py,chord_data_v2.py,prepare_slakh.py,build_slakh_subset.py,btc_teacher.py,modal_chord_170.py,eval_chord_170.py}`,
   `backend/research/chord_v2/*`, `backend/scripts/chord_v2_*.py`.

## Current state (do not redo)

- **Commit 27 is complete except external blockers.** Gate is written; full
  Commit 28 is NOT READY because EGDB/locked test, full domain variants, and the
  $30 budget decision are pending.
- Key measured numbers: DEV-TEST 170 ensemble exact **0.568**, macro **0.359**
  (≥10 0.477 / ≥20 0.523), MIREX 0.692, bass 0.830, slash 0.238, ECE 0.0148;
  production chroma floor 0.457 exact / 0.377 macro (MIREX-25); BTC subset 0.509
  exact / 0.289 macro.
- Snapshot: `0dfea801…202bd1`, 293,717 windows / 2,379 files, 93.9% CLEAN /
  6.1% RESEARCH, float16 materialized. Real fine corpora re-extracted after a
  tail-drop bug (last 8 frames).
- Inference: data-estimated 170×170 Viterbi exact 0.555→0.582; s96 0.364
  s/window (~54 s/4-min), s128 0.815 s/window; SavedModel parity 1.0.
- Risk–coverage: max-prob AURC 0.243; ~0.60 accuracy at 80% coverage.
- Teacher pilot: BTC+s96 agreement, max-prob ≥0.5 → 36.7% yield / 84.3%
  precision (12 tracks).
- Cost: R = 3.57–10.71 GPU-hours under 5–15× speedup; 54R ≈ $212–$636, so the
  **$30 cap cannot fund the full Commit 28 plan**. T0 GPU profiling is required;
  a $30-scoped plan is T0 + control + one data arm.
- Solo P0 is approved but not started. Commit 27 WS13 repro tests document the
  Basic Pitch boundary/beat-slot defects for Commit 31.
- Do not change `backend/app/`, the frontend, `model_registry.json`, feature
  flags, schemas, or `corrections_dataset.py`.

## EGDB download is now complete

The owner has downloaded the EGDB archive; it is under
`backend/data/egdb_pg/` (the owner says ~128 GB; the record may be the 135 GB
FLAC bundle or the 27 GB subset). Start by inspecting, not assuming:

```bash
cd /mnt/c/workspace/harmoniq/backend
ls -lh data/egdb_pg/
file data/egdb_pg/*
df -h .
```

Then:

1. Verify sha256 if a manifest/checksum exists; record size/licence.
2. Check disk: the zip + extraction can peak at ~2× the archive size. WSL has
   ~838 GB free; if not enough, ask before deleting anything.
3. Extract to `backend/data/egdb_pg/extracted/` (resumable if possible). Do not
   upload audio to Modal/git/third parties.
4. Inventory audio (FLAC/WAV), MIDI/tab, preset metadata; write a dataset card.
5. Licence: EGDB-PG is CC BY 4.0 with a BiasFX2 plugin/EULA caveat; tag
   `license_class=clean` only under the documented caveat, `domain=amp`.
6. Derive chord/bass/inversion labels from MIDI/tab using the existing
   `chord_data_v2`/`parse_*`/template-match logic. Track-level splits; group by
   `performance_id`; record amp/preset domain tags.
7. Extract fine CQT features (44.1 kHz, 144 bins, 0.1 s hop, L1; window=hop=16)
   for a resumable subset. Log to disk; background long runs.
8. Hold out **whole tracks** for the locked test (≤35% of locked windows), plus
   dev/calibration. Update `docs/chord/v2/manifests/locked_test_plan.json`,
   `kfold_manifest.json`, `dev_test_manifest.json` only if the set changes
   deliberately.
9. Update `V2_DATA_REPORT.md`, `ARTIFACT_LEDGER.md`, the snapshot manifest/hash,
   and the dataset card. Re-run the gate.

## Remaining Commit 27 work (in order)

1. **EGDB ingest + locked test** (above). This is the main blocker.
2. **Guitar-TECHS perspectives:** DI + micamp are aligned (56/56 at 0.0 ms) and
   already local; ingest them (performance_id, labels, features) into the
   snapshot. Ego/exo are absent.
3. **Full DEV-TEST domain variants:** codec (AAC 128k/Opus 96k/MP3 128k), tuning,
   and a capped Demucs bed subset (≈3–4 h audio, ~24 h wall). The pilots exist:
   `chord_v2_codec_variants.json`, `chord_v2_demucs_variants.json`,
   `chord_v2_tuning_study.json`.
4. **Optional WS10:** full-track 0.1 s stitching and a larger TTA run; current
   pilots are 6 tracks/92 windows and 120 windows.
5. **WS14:** run T0 GPU profiling (T4/L4/A10G, 100 real steps) and replace the
   CPU projection. The $30 cap decision is the owner's; do not start the full
   54R plan.
6. **WS15:** re-run `READY_FOR_TRAINING.md` and mark PASS/FAIL. Do not claim a
   gate that is not measured.

## Then start Solo Commit 33 P0 (approved)

Execute only P0, then STOP:

- **WS0:** solo hardware/throughput inventory; YourMT3+ 4 GB feasibility;
  Basic Pitch/CREPE/pYIN/RMVPE timing; add solo artifacts to the shared ledger.
- **WS1:** code/evidence audit + failing repro tests (reuse
  `tests/test_chord_v2_solo_branch.py`) + `DOWNSTREAM_CONTRACT_SOLO.md`.
- **WS2:** solo licence audit (YourMT3+/MR-MT3/MT3/Basic Pitch/CREPE/RMVPE,
  GuitarSet, Guitar-TECHS, EGDB, IDMT d2/d3, EGFxSet, MedleyDB, Slakh, amp
  sims/IRs) with the shared tag schema.
- Write `docs/solo/v2/` phase report and **STOP** for P1 approval (metrics,
  locked test, gold solo set). Do not start WS3/WS4 without approval.

## Hard rules

1. Local compute only. Modal only for `modal volume get`; no Modal prepare/
   eval/train in Commit 27/33. If infeasible locally, stop and ask with a time
   estimate.
2. No real training. Allowed: overfit-one-batch, ≤10 min smoke tests, loader
   profiling, non-parametric calibration/Viterbi estimation.
3. No production changes under `backend/app/` or the frontend. Bugs → repro tests
   + report for Commit 31.
4. Data hygiene: commercial/raw audio never leaves this machine; only derived
   features/labels with licence flags. No YouTube audio in CLEAN.
5. Never select on the locked test; only the access ledger
   (`backend/scripts/chord_v2_access_ledger.py`) may touch it.
6. Ask, don't guess: licences, checkpoints, metric definitions, destructive
   actions. One commit per logical change; stage only files you created; run
   `npm run lint` and the relevant backend tests before every commit.
7. Long jobs run in the background (nohup/tmux), resumable, logged to disk;
   never block on them.
8. Be honest: where evidence is thin, say so and design the experiment.

## Key commands

```bash
cd /mnt/c/workspace/harmoniq
npm run lint
npm run check:docs
cd backend
.venv-wsl/bin/python -m pytest -q tests/test_chord_v2_*.py \
  tests/test_chord_vocab_170.py tests/test_chord_labels_170.py \
  tests/test_chord_eval_170.py tests/test_external_splits.py \
  tests/test_chord_calibration.py tests/test_chord_eval_baseline.py
.venv-wsl/bin/python scripts/eval_chord_v2.py --check-labels
```

Useful existing scripts: `scripts/chord_v2_snapshot.py`,
`scripts/chord_v2_splits.py`, `scripts/chord_v2_access_ledger.py`,
`scripts/extract_fine_windows.py`, `scripts/build_slakh_subset.py`,
`research/chord_v2/{cache_dev_probs,inference_levers,export_spike,frame_stitching,transposition_tta,teacher_pilot,train_step_profile}.py`.

## Decisions to confirm early

- EGDB licence/scope: use the 128 GB archive or the 27 GB subset? CLEAN or
  RESEARCH? Any BiasFX2 EULA constraints for derived features?
- Modal budget: $30 reduced plan (T0 + control + one arm) or a larger cap for
  54R? Do not spend without the decision.
- Gold test/solo set: owner recordings and annotation capacity; target list is
  frozen in `TARGET_REPERTOIRE.md`.
- Locked-test composition: EGDB-PG + gold + fresh owner recordings, ≤35% per
  corpus; Guitar-TECHS cannot supply a locked chord set.

## Reporting format

At each phase end report:

- What ran, wall-clock, disk used, artifacts/paths.
- Surprises, failures, and the exact blocker.
- Commit hashes (one commit per logical change).
- Gate status with PASS/FAIL and the cheapest unblock.

Start by reading the gate and `PRIORITIES.md`, inspecting the EGDB archive, and
writing a short plan + current-state diff. Do not redo completed Commit 27 work.
