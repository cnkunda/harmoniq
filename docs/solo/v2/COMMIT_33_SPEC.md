# Commit 33: Solo Model v2 — Pretraining Readiness

**Status:** ready — kickoff approved 2026-12-02; P0 execution not started
**Priority:** P0
**Depends on:** Commit 27 shared infrastructure (licence tags, access ledger,
snapshot format, loader profile, export parity, confidence/risk-coverage);
Commit 31 fallback hotfix for a fair Basic Pitch baseline
**Evidence:** `docs/chord/v2/SOLO_PROMPT.md` (source brief);
`docs/EVALUATION.md` W2/W3/W4/W5; `docs/audit/amt/w2_*`, `w3_*`, `w4_*`,
`w5_*`; `backend/app/solo_inference.py`; `docs/chord/v2/*` (shared Commit 27
infrastructure).

**Goal:** Produce an evidence-backed `READY_FOR_TRAINING_SOLO.md` gate and the
measured numbers that replace the placeholders in Commit 34, so a guitar-only
Branch B model can be trained on Modal without re-litigating metrics, data,
licences, teacher yield, tab/timing representation, confidence, scoring
robustness, or cost.

**Research questions:**

1. On identical clips and the Demucs-stem domain, how do production MT3,
   YourMT3+, Basic Pitch, f0+onset baselines, and the new model compare on note,
   bar-level, tab, and technique metrics?
2. Does fine-tuning YourMT3+ with guitar-only decoding beat a framewise
   guitar model distilled from it, and what does each cost at inference?
3. Which data moves the primary metric beyond the MDE: owner recordings,
   reamped variants, Guitar-TECHS perspectives, EGDB-PG, IDMT d2/d3, filtered
   pseudo-labels, Demucs-stem data?
4. Can a shared chord/solo backbone help both branches without regressing
   either?
5. Is multi-system-agreement + model-probability note confidence calibrated
   enough to gate "approximate bar" flags and coaching hedges?

**Current state:**

- Production solo is stock MT3 on the Demucs guitar stem with GM guitar-program
  filtering; Basic Pitch is the fallback. MT3 note confidence is a hardcoded
  `0.9` placeholder.
- The W3 student solo head produced **0.0 matched-note F1**; the W2 teacher
  comparison gives MT3 onset F1 0.5092 vs YourMT3+ 0.5723, with leakage 0.6962
  vs 0.5756 and RTF 3.16 vs 0.19.
- The W4 tab DP is symbolic only (tab accuracy 0.5893 vs 0.5031); audio→string/
  fret has never been scored.
- Commit 27 built the shared licence tags, access ledger, snapshot manifest,
  CQT parity, and confidence/risk-coverage infrastructure. This commit reuses
  them; it does not fork them.
- Known fallback defects (documented, not fixed here): `_merge_boundary_notes`
  drops notes spanning a 12.8 s boundary and assigns `resolved` without using
  it; `by_slot` keeps one note per beat slot; onsets/offsets are snapped to the
  beat grid. Regression tests live in
  `backend/tests/test_chord_v2_solo_branch.py` (Commit 27 WS13); Commit 31 is
  the owner-approved fix.

**Prior art / external signals:** YourMT3+ (arXiv:2407.04822), MR-MT3
(arXiv:2403.10024), Basic Pitch (ICASSP 2022), Fretting-Transformer
(arXiv:2506.14223), TART (arXiv:2510.02597). W2/W3/W4 are the local reference
points.

**Scope:**

In:
- WS0 inventory/local feasibility and solo artifact ledger.
- WS1 code/evidence audit + failing repro tests + downstream contract.
- WS2 solo licence matrix and tagging (shared schema).
- WS3 product metric definitions (owner STOP).
- WS4 DEV-TEST, locked test, gold solo set, ledger reuse (owner STOP).
- WS5 baselines + error taxonomy on identical clips.
- WS6 Slakh stem leakage/SI-SDR benchmark (with Q5 approval).
- WS7 data acquisition/curation + owner recording protocol + reamp pipeline.
- WS8 technique prototype; WS9 tuning/capo/string-fret; WS10 lead/harmony;
  WS11 timing representation; WS12 note confidence; WS13 scoring robustness;
  WS14 teacher/student/shared-backbone design; WS15 training-infra readiness;
  WS16 READY_FOR_TRAINING_SOLO gate.

Out:
- Production changes under `backend/app/` or the frontend (Commit 31/35).
- Real training or hyperparameter search (Commit 34).
- Schema changes for raw+quantised time, confidence, or technique (Commit 35).
- Downloading commercial audio to Modal/git/third parties.
- Selecting on the locked test; touching it outside the access ledger.

**Workstreams:**

| ID | Deliverable | Gate |
| --- | --- | --- |
| W0 | `LOCAL_COMPUTE_PLAN.md`, solo artifacts in shared ledger | Hardware/throughput measured |
| W1 | Repro tests + `SOLO_CODE_AUDIT.md` + `DOWNSTREAM_CONTRACT_SOLO.md` | Bugs confirmed/refuted; consumers mapped |
| W2 | `LICENCE_TRACKS_SOLO.md` + tagging | CLEAN/RESEARCH per source; shared schema |
| W3 | `V2_SOLO_METRICS.md` | Owner-approved metrics (STOP) |
| W4 | DEV-TEST + locked test + gold solo set + manifests | Owner-approved; ledger reused (STOP) |
| W5 | `V2_SOLO_BASELINES.md` + error taxonomy | Same clips/metrics; CIs |
| W6 | `V2_SOLO_SEPARATION.md` | SI-SDR/leakage measured or waived |
| W7 | `V2_SOLO_DATA.md` | Data ingested/audited; recordings/reamp |
| W8 | `V2_SOLO_TECHNIQUE.md` | Bend/vibrato/slide measured |
| W9 | `V2_SOLO_TAB.md` | Tuning/capo/position accuracy measured |
| W10 | `V2_SOLO_LEAD_HARMONY.md` | Blue-note recall safe |
| W11 | `V2_SOLO_TIMING.md` | Raw vs quantised proposal |
| W12 | `V2_SOLO_CONFIDENCE.md` | Note-level ECE/AURC |
| W13 | `V2_SOLO_SCORING.md` | Error sensitivity + stem-referenced prototype |
| W14 | `V2_SOLO_TEACHER_STUDENT.md` | Precision/yield; candidates costed |
| W15 | `V2_SOLO_TRAIN_INFRA_READINESS.md` | Measured cost table |
| W16 | `READY_FOR_TRAINING_SOLO.md` | Every item PASS/FAIL with evidence |

**Acceptance criteria:**

- [ ] WS0 hardware/throughput measured locally; Modal-only artifacts inventoried;
  download plan is features/teacher outputs only.
- [ ] WS1 repro tests written for snapping, beat-slot loss, `_merge_boundary_notes`
  spanning-note drop/unused `resolved`, tie/legato, velocity, and tab/Basic Pitch
  sharing; findings accepted as Commit 31 input.
- [ ] WS1 downstream contract lists every SoloNotes/tab consumer and whether
  dual raw+quantised time, confidence, or technique fields are required.
- [ ] WS2 licence matrix complete from primary sources; solo sources tagged with
  the shared schema; clean-only loader tested.
- [ ] WS3 metrics approved: note onset/pitch/offset, melody, bar-level usability,
  skeleton tab, position/exact string-fret from audio, technique, blue-note/
  fast-passage recall, confidence ECE/AURC, separation, runtime; bootstrap/MDE
  specified.
- [ ] WS4 DEV-TEST/locked test/gold solo set frozen; performance-cluster splits;
  no corpus >35%; access ledger reused.
- [ ] WS5 baselines and error taxonomy on identical clips/domains with CIs;
  answers best engine per domain, post-processing cost, stem-vs-mix, dominant
  failures.
- [ ] WS6 separation/leakage benchmark measured or explicitly waived; leakage
  proxy replaced by a measurable signal.
- [ ] WS7 data additions ingested/audited; owner recording protocol + reamp
  validation executed or dated.
- [ ] WS8 technique detector and tuning estimator measured.
- [ ] WS9 audio→tab position accuracy measured; learned Fretting-Transformer
  costed, not trained.
- [ ] WS10 lead/harmony study measured; blue-note recall protected.
- [ ] WS11 timing representation proposal and scoring sensitivity measured.
- [ ] WS12 note confidence fitted on calibration split; ECE/AURC and
  "approximate bar" thresholds proposed.
- [ ] WS13 scoring robustness study done; tab vs stem recommendation.
- [ ] WS14 teacher pilot precision/yield measured; student candidates costed;
  shared-backbone design documented.
- [ ] WS15 cost model measured; Modal GPU-class procedure; experiment registry.
- [ ] WS16 gate report with every item PASS/FAIL and cheapest unblock.
- [ ] `npm run lint` and backend tests green before each commit; every new script
  has a co-located pytest.

**Verification:**

```bash
cd backend
.venv-wsl/bin/python -m pytest -q tests/test_solo_v2_*.py tests/test_chord_v2_solo_branch.py
.venv-wsl/bin/python scripts/eval_solo_v2.py --ledger-check
.venv-wsl/bin/python scripts/export_solo_v2.py --verify-parity --checkpoint <run>
cd .. && npm run lint
```

**Risks / mitigations:**

| Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- |
| YourMT3+ weights/datasets unverified | High | High | CLEAN/RESEARCH arms; report the gap |
| Demucs-stem domain gap | High | High | Stem-domain training/eval; separate reporting |
| Autoregressive failure repeats (W3) | Medium | High | Framewise model; fine-tune comparison |
| Harmony filter deletes blue notes | Medium | High | Blue-note recall gate |
| Gold set too small | High | Medium | MDE stated; claims limited |
| Shared backbone regresses one branch | Medium | High | Commit 36 joint gate |
| Separate TF/PyTorch images add setup cost | Medium | Medium | Separate Modal images; never install torch in TF image |

**Open questions / assumptions:**

- 🛑 S1 lead vs rhythm priority and whole-song vs solo-section scope.
- 🛑 S2 owner recording hours/gear/tunings/capo.
- 🛑 S3 commercial intent and YourMT3+ licence acceptance.
- 🛑 S4 bar-level usability thresholds.
- 🛑 S5 Slakh/EGDB-PG/MedleyDB downloads and GOAT access.
- ⚠️ S6 local specs/overnight jobs (Commit 27 WS0 already measured).
- 🛑 S7 tab completeness vs precision under low confidence.
- 🛑 S8 amp-sim/IR choice for reamping.

**References:**

- `docs/chord/v2/SOLO_PROMPT.md` — source brief and workstream detail.
- `docs/EVALUATION.md` W2–W5; `docs/audit/amt/w2_*`, `w3_*`, `w4_*`, `w5_*`.
- `docs/chord/v2/*` — shared Commit 27 infrastructure (licence tags, ledger,
  snapshot, parity, confidence).
- YourMT3+ (arXiv:2407.04822); MR-MT3 (arXiv:2403.10024); Basic Pitch
  (ICASSP 2022); Fretting-Transformer (arXiv:2506.14223); TART
  (arXiv:2510.02597).
