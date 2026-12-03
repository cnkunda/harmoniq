# Chord Model v2 — READY_FOR_TRAINING Gate (Commit 27 WS15)

**Status:** **NOT READY — conditional.** The control arm and GPU profiling can
start on the current snapshot, but the full Commit 28 program and the locked test
are blocked by the EGDB-PG delivery, the completed locked test, and the Modal
budget decision.
**Date:** 2026-12-02
**Authority:** this checklist is the Commit 28 T0 gate. Do not start a real
training run until every required item is PASS.

---

## 1. Checklist

| # | Item | Status | Evidence / blocker |
| ---: | --- | :---: | --- |
| 1 | Licence matrix complete; per-window tags; clean-only loader tested | **PASS** | `LICENCE_TRACKS.md`; `test_chord_v2_tags.py` (26 tests); 11 ambiguities escalated |
| 2 | Vocab approved; downstream consumers handled | **PASS** | Owner approved keep-170; `V2_VOCAB_DECISION.md`; `DOWNSTREAM_CONTRACT.md` lists the six Commit 29 fixes |
| 3 | Metrics + DEV-TEST + k-fold + ledger frozen | **PASS** | `V2_EVAL_PROTOCOL.md`; `manifests/dev_test_manifest.json` (3,121); `kfold_manifest.json`; `chord_v2_access_ledger.py` |
| 4 | Locked test composed and frozen | **FAIL** | Plan frozen (`locked_test_plan.json`), but EGDB-PG and the gold set are pending; Guitar-TECHS has no unused chord performances. Cheapest unblock: finish the EGDB download + owner gold set |
| 5 | Baselines table with CIs | **PASS*** | Chroma 0.457/0.377 (25-class), BTC subset 0.509/0.289, 170 ensemble 0.568/0.359; full BTC and reference systems (CREMA/madmom/Chordino) are not run |
| 6 | CQT parity + snapshot manifest | **PASS** | `V2_FEATURE_DATA.md`; float32 max diff 0; snapshot `0dfea801…202bd1` (293,717 windows) |
| 7 | Additions ingested/audited (Guitar-TECHS perspectives, EGDB-PG) | **FAIL** | Guitar-TECHS DI+micamp aligned (56/56 at 0 ms) but not ingested; EGDB pending; Slakh balanced rebuilt (400 tracks / 62,835 windows) |
| 8 | Domain-variant assets with DEV-TEST variants | **PARTIAL** | Tuning study (40 files), codec variants (8 files), Demucs pilot (3 clips); no full DEV-TEST variant set |
| 9 | Teacher pilot precision/yield measured | **PASS*** | 12 tracks: BTC+ensemble agreement, max-prob ≥0.5 → 36.7% yield at 84.3% precision; scale-up pending |
| 10 | Inference levers + export parity/latency | **PASS*** | Viterbi exact 0.555→0.582; per-frame 0.397 (6 tracks), 0.1 s over-seg 5.83; TTA pilot mixed; SavedModel parity 1.0, s96 ~54 s/4-min song |
| 11 | Confidence / risk–coverage procedure | **PASS** | max-prob AURC 0.243; 80% coverage ≈0.60; temperature-only calibration procedure in `V2_EVAL_PROTOCOL.md` |
| 12 | Cost model measured; Modal budget proposed | **PASS*** | `V2_TRAIN_INFRA_READINESS.md`: R = 3.57–10.71 GPU-h; 54R ≈ 193–578 h ≈ $212–$636. **The $30 cap cannot fund the full plan**; T0 GPU profiling is required |
| 13 | Commit 28 spec updated with measured numbers | **PASS** | `PRIORITIES.md` Commit 28 “Measured inputs from Commit 27” appendix |
| 14 | Lint/tests green | **PASS** | `npm run lint`; chord v2 tests; docs links |

`*` = measured but with a stated scope limit (subset, missing reference system,
or unmeasured full-track variant).

## 2. What can start now

- **Commit 28 T0:** GPU-class profiling on T4/L4/A10G (100 real steps) to replace
  the CPU projection before spending.
- **Commit 28 T1 control:** 96/3 on the current snapshot, RESEARCH and CLEAN
  arms, k-fold, 3 seeds — **if** the cost model/T0 fits the $30 cap.
- **Commit 28 T2 partial:** Guitar-TECHS DI+micamp and Slakh-balanced arms once
  ingested; the EGDB arm is blocked.

What cannot start: the EGDB data arm, the full T1–T5 54R plan under the $30 cap,
and any locked-test release-candidate evaluation.

## 3. Cheapest unblockers

| FAIL/PARTIAL | Cheapest unblock |
| --- | --- |
| Locked test (item 4) | Finish the EGDB-PG download; curate held-out tracks; owner gold set (20–40 songs); then freeze the manifest |
| EGDB/Guitar-TECHS data (item 7) | Ingest the already-aligned Guitar-TECHS DI+micamp; parse EGDB after download |
| Full domain variants (item 8) | Run codec/tuning variants on a stratified DEV-TEST subset; cap Demucs at ~3–4 h |
| Budget (item 12) | T0 GPU profiling; choose a reduced $30 plan (T0 + control + one arm) or raise the cap |

## 4. Honest summary

The **research infrastructure, data snapshot, baselines, parity, inference
levers, confidence, and cost model are ready**. The program is **not** ready for
the full Commit 28 run or a locked-test release because the EGDB data and the
completed locked test do not exist yet, and the measured cost projection exceeds
the approved $30 cap for the 54R plan. The control run can start if T0 confirms a
much faster GPU step or the owner accepts the reduced plan.

## 5. Verification

```bash
cd backend
.venv-wsl/bin/python -m pytest -q tests/test_chord_v2_*.py
.venv-wsl/bin/python scripts/eval_chord_v2.py --check-labels
cd .. && npm run lint
```

## 6. References

`docs/chord/v2/*` (Commit 27 deliverables); `docs/audit/amt/chord_v2_*.json`;
`PRIORITIES.md` Commit 27/28.
