# Chord Model v2 — Documentation Drift Register (WS1)

**Status:** proposed edits; only `docs/chord/v2/*` is owned by this workstream.
**Date:** 2026-12-02
**Authority:** `docs/chord/CHORD_170_PROGRAM_REPORT.md` (dated 2026-11-24) is
the source of truth for chord state. `CHORD_170_HANDOFF.md` is a compact
continuation card and is stale in §12 and several summary rows.

This register lists every contradiction found in the "read first" set, the
evidence that resolves it, and the exact edit proposed. Edits are **not**
applied outside `docs/chord/v2/`; the owner (or a later commit) must apply
them. No production code was changed.

---

## 1. Contradictions and proposed edits

### D1 — MT3 ">80% MIREX-25 on GuitarSet" is not measured

- **Claim:** `PRIORITIES.md:42` — "MT3 is the teacher at >80% MIREX-25 on
  GuitarSet."
- **Evidence:** `docs/EVALUATION.md` §"Calibration measurement (Commit 184)"
  reports **0.090 chord accuracy / mean confidence 0.834 / ECE 0.7441** on
  three GuitarSet player-05 tracks (134 events, 70.8 s). It also records that
  `backend/tests/test_guitarset_mt3_accuracy.py` has **not** been validating
  the ≥80% claim: the test looks for `data/guitarset/audio/` while the audio
  lives under `raw/audio_mono-mix/`, and it maps 277-class labels through the
  25-class vocabulary. The test skips when audio is absent
  (`test_guitarset_mt3_accuracy.py:113`).
- **Resolution:** the >80% number is **UNVERIFIED**, not a measured result.
- **Proposed edit:** replace `PRIORITIES.md:42` with:
  > CRNN real-world accuracy is **34.7%**. MT3 GuitarSet MIREX-25 accuracy is
  > **unverified**: the local 3-track check scored 0.090 with ECE 0.7441, and
  > `test_guitarset_mt3_accuracy.py` currently skips (wrong audio path and a
  > 277→25 label mapping bug). See `docs/EVALUATION.md` and Commit 28.
- **Also:** `docs/EVALUATION.md` and `docs/KNOWN_FAILURES.md` already describe
  the caveat correctly; no change needed there.

### D2 — Model registry does not describe the shipped binary

- **Claim:** `backend/app/model_registry.json` has `active_version: "1.0.3"`
  (277-class, 40-bin CRNN, val 0.8375).
- **Evidence:** `docs/chord/CHORD_170_PHASE0_BASELINE.md` §Finding 1 — the
  shipped `backend/app/chord_model.keras` is the **25-class MIREX Commit 148
  multi-task model** (chord 25 / root 13 / presence 1), Conv1D 32/64, input
  `128 × 144`. It scores **0.0432 exact** on held-out GuitarSet player-05.
- **Resolution:** registry is wrong; do not change it before Phase 5/Commit 29.
- **Proposed edit:** add a one-line note at the top of
  `backend/app/model_registry.json`'s companion doc
  `docs/MODEL_PROVENANCE.md` (after "Active model (runtime)"): "Interim
  provenance: the shipped `.keras` is the 25-class Commit 148 model, not the
  registry-claimed 1.0.3. See `docs/chord/CHORD_170_PHASE0_BASELINE.md`."
  Do **not** edit the registry itself in Commit 27.

### D3 — "40-bin" in AGENTS.md vs 144-bin constants

- **Claim:** `AGENTS.md:595` — dataset pipeline step 1: "`librosa.cqt()` →
  40-bin features (36 chroma + 4 bass) at 0.1 s hop".
- **Evidence:** `backend/app/cqt_constants.py` is the single source of truth:
  `BINS_PER_OCTAVE=24`, `NUM_OCTAVES=6`, `CHROMA_BINS=144`, `BASS_BINS=0`,
  `FEATURE_DIM=144`, `WINDOW=128`, `HOP_FRAMES=64`, `TARGET_SR=44100`,
  `HOP_SEC=0.1`. Production `chord_inference._extract_features()` uses
  `_CHROMA_BINS=144` and `_BINS_PER_OCTAVE=24`. The 40-bin/36+4 description is
  the old Commit 148 feature layout.
- **Proposed edit:** replace `AGENTS.md:595` with:
  > Audio → `librosa.cqt()` → **144-bin** features (24 bins/octave × 6
  > octaves; `BASS_BINS=0`) at 0.1 s hop, per-frame L1-normalised; see
  > `backend/app/cqt_constants.py`.
- **Also:** `docs/CHORD_MODEL_REFACTOR_PLAN.md:15` ("Feature resolution too low
  (40 bins)") is a historical design note, not a current fact; mark it
  superseded rather than rewriting.

### D4 — `CHORD_170_HANDOFF.md` §12 and summary rows are stale

- **Claim:** `CHORD_170_HANDOFF.md:645-649` tells the next session the best is
  macro 0.278 / exact 0.451 / MIREX 0.633 / bass 0.773 / slash 0.182 / ECE
  0.083, checkpoint `/runs/chord170/slakh-full-fine/best.keras`.
- **Evidence:** the same file's §1 table and the program report give the best
  honest finalist as macro **0.359**, exact 0.576, MIREX 0.699, bass 0.834,
  slash 0.266, ECE 0.0147, checkpoint pair
  `context-s96-b3-s2-ft-synth` + `context-s128-b4-s1`. The 0.278 row is the
  older full-Slakh recipe.
- **Proposed edit:** replace §12's numbers with the §1 table and add:
  > **§12 is a historical continuation prompt.** Do not use its numbers; read
  > `CHORD_170_PROGRAM_REPORT.md` §1 and §7 instead.

### D5 — "277-class" docstrings in a 25-class production module

- **Claim:** `backend/app/chord_inference.py` has 277-class docstrings/comments
  at lines **530, 539, 594, 648, 848, 882** while `_NUM_CLASSES =
  NUM_CLASSES_MIREX = 25`.
- **Evidence:** `chord_inference.py:52-54` sets `CHORD_VOCAB = MIREX_VOCAB`,
  `_NUM_CLASSES = 25`; `_project_chroma_to_full()` allocates
  `np.zeros((T, _NUM_CLASSES))` (25). `_run_keras_raw`/`_run_tflite_raw` read
  the 25-class `chord_probs` head.
- **Proposed edit (production code — ask before applying):**
  - line 530: "The model outputs (batch, **25**)".
  - line 539: same.
  - line 594: same.
  - line 648: "projected back into the full **25-class MIREX** space".
  - line 848: "The Keras/TFLite models still operate over the full **25-class
    MIREX** vocabulary" (the 277 note is the legacy training vocabulary).
  - line 882: "Project [T, _NUM_CHROMA] probabilities to [T, **25**]".
  This is a comment-only edit but is still production code; Commit 27 must not
  touch it. Write it up and ask.

### D6 — RESEARCH.md "Commit 2" should be Commit 26

- **Claim:** `docs/RESEARCH.md:232` — "Part 3 blog post … Planned — after the
  AMT Research Program (Commit 2)".
- **Evidence:** `PRIORITIES.md` assigns the AMT Research Program to **Commit 1**
  (archived) and the Part 3 blog post to **Commit 26**. `PRIORITIES.md:15`
  says Part 3 is Commit 26.
- **Proposed edit:** change `(Commit 2)` → `(Commit 26)`.

### D7 — `chord_vocab.py` docstring count is correct but easy to misread

- **Claim:** `backend/app/chord_vocab.py:7` says "23 qualities × 12 roots + 1
  No-Chord = 277 total".
- **Evidence:** the dict has exactly 23 qualities, so 23×12+1 = 277. This is
  **not** an error, but the 170 program's docs sometimes call the legacy
  vocabulary "277-class" and the production path "25-class"; add a clarifying
  sentence when touching this file:
  > The runtime chord head is MIREX-25; 277 is the legacy annotation/training
  > vocabulary.
- **Status:** optional, no correctness impact.

### D8 — Program report and Phase-0/Phase-3 wording

- No numerical contradiction found in `CHORD_170_PROGRAM_REPORT.md` §1/§7 vs
  `CHORD_170_IMPLEMENTATION.md` after the 2026-11-24 updates.
- `CHORD_170_IMPLEMENTATION.md` still contains superseded Phase 3/4 test
  numbers, but the file marks them "Superseded" at the top of each section.
  No edit required; always use the program report.

---

## 2. Facts that replace stale claims

Use these in Commit 28 and later docs:

| Fact | Value | Source |
| --- | --- | --- |
| Best honest dev-test (3121 windows) | macro 0.359 / exact 0.576 / MIREX 0.699 / bass 0.834 / slash 0.266 / ECE 0.0147 | program report §1.2 |
| Dev-test nature | used for selection on dozens of configs → **DEV-TEST**, not a locked test | Commit 27 rule |
| Production shipped chord model | 25-class Commit 148 multi-task; exact 0.0432 on GuitarSet p05 | Phase 0 |
| Production feature layout | 144 bins (24/octave × 6), 0.1 s hop, L1-normalised | `cqt_constants.py` |
| MT3 GuitarSet accuracy | **unverified**; 0.090 on 3 tracks | `EVALUATION.md` |
| MT3 note confidence | hardcoded 0.9 placeholder | `EVALUATION.md`, `KNOWN_FAILURES.md` |
| W5 chord-template ECE | 0.7281 on 526 tracks | `EVALUATION.md` |

---

## 3. Edits applied in this workstream

None outside `docs/chord/v2/`. The register is the deliverable; applying the
edits above to `AGENTS.md`, `PRIORITIES.md`, `README.md`, `docs/RESEARCH.md`,
`docs/MODEL_PROVENANCE.md`, `CHORD_170_HANDOFF.md`, or
`backend/app/chord_inference.py` is explicitly **not** done in Commit 27.

> Note: `PRIORITIES.md` already contains a user-authored Commit 28 spec in the
> working tree. It is an unrelated edit and must not be staged with Commit 27.
