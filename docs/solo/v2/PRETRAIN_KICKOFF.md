# Solo Model v2 — Pretraining Kickoff (Commit 33)

**Status:** draft for owner approval
**Date:** 2026-12-02
**Source brief:** [`docs/chord/v2/SOLO_PROMPT.md`](../../chord/v2/SOLO_PROMPT.md)
**Full spec:** [`COMMIT_33_SPEC.md`](COMMIT_33_SPEC.md)

---

## 1. Understanding

Branch B (solo, guitar stem) gets its own v2 program: local pretraining
(Commit 33) → Modal training (Commit 34) → production integration (Commit 35),
with a joint chord/solo gate in Commit 36. Commit 33 must produce
`READY_FOR_TRAINING_SOLO.md` and measured numbers for Commit 34; it does not
train a model or change production code.

The shared Commit 27 infrastructure is reused, not forked: licence tags and
CLEAN/RESEARCH arms, the append-only locked-test ledger, content-addressed
feature snapshots, CQT/loader parity, confidence/risk–coverage, export parity,
and the experiment registry.

**Known state:** production solo is stock MT3 on the Demucs guitar stem with GM
guitar-program filtering; Basic Pitch is the fallback. MT3 note confidence is a
hardcoded `0.9`; the W3 student solo head scored 0.0 matched-note F1; W4 tab is
symbolic only. Commit 27 WS13 confirms the Basic Pitch defects
(`_merge_boundary_notes` drops boundary-spanning notes; `resolved` is unused;
one-note-per-beat-slot and beat-grid snapping). Commit 31 is the small,
independent fallback hotfix.

---

## 2. Five highest-risk assumptions

1. **Licence/clean-data feasibility.** YourMT3+ weights and several solo datasets
   are unverified; a strict CLEAN arm may be thin. This can force a smaller
   training set and a reported clean-vs-research gap.
2. **Demucs-stem domain gap.** The product input is a separated guitar stem, not
   the research DI/amp recordings. Stem artifacts and bleed may dominate error;
   WS5/WS6 must measure before Commit 34.
3. **Time representation is the product.** Current snapping to beat slots and
   the 12.8 s boundary merge can delete fast/boundary notes. A dual raw +
   display-quantised representation may be required (Commit 35), and Commit 31
   only fixes the fallback.
4. **Confidence is not real.** MT3 note confidence is 0.9; the W5 chord-template
   ECE was 0.7281. Commit 33 must define and fit note-level confidence on a
   calibration split, not reuse the placeholder.
5. **Shared backbone can regress one branch.** A joint chord/solo backbone is
   attractive but untested. It must be an arm, not an assumption; Commit 36 is
   the joint gate and either branch can be rolled back.

---

## 3. Local vs Modal split

Hardware is already measured in Commit 27 WS0: GTX 1050 4.29 GB cc 6.1,
8 threads / 15 GiB RAM, 838 GB free WSL, TF 2.20, torch 2.5.1, librosa 0.11.
Relevant throughput: Demucs `htdemucs_6s` ≈0.15×RT, BTC ≈0.30×RT, s96 chord
inference ≈0.36 s/window, CQT ≈32×RT. Commit 33 adds solo-specific local
measurements in WS0 (MT3 per-minute decode, YourMT3+ 4 GB feasibility, Basic
Pitch, CREPE/pYIN/RMVPE).

| Work | Where | Estimate |
| --- | --- | --- |
| WS0 inventory/throughput | local | 0.5–1 day |
| WS1 code/evidence audit + repro tests | local | 1–2 days |
| WS2 licence tags | local | 1 day |
| WS3 metrics + WS4 locked/gold set | local + owner | 1–2 days + owner time |
| WS5 baselines/error taxonomy | local CPU | 2–4 days |
| WS6 separation/SI-SDR | local (Slakh subset) | 1–2 days |
| WS7 data/recordings/reamp | local + owner | owner-dependent |
| WS8 technique, WS9 tuning/tab, WS10 lead | local | 2–4 days |
| WS11 timing, WS12 confidence, WS13 scoring | local | 2–3 days |
| WS14 teacher/student/shared backbone | local pilot | 1–2 days |
| WS15 cost model | local | 1 day |
| WS16 gate | local | 0.5 day |

Modal is used only for `modal volume get` of existing checkpoints/teacher
outputs in Commit 33. Real training is Commit 34.

---

## 4. Ordered plan and stop points

- **P0:** WS0, WS1, WS2 → report; **STOP** for approval.
- **P1:** WS3, WS4 → **STOP** for owner approval of metrics, locked test, gold
  solo set.
- **P2:** WS5, WS6, WS7 (long local jobs in background; resumable/logged).
- **P3:** WS8, WS9, WS10, WS11, WS12.
- **P4:** WS13, WS14, WS15, WS16 → `READY_FOR_TRAINING_SOLO.md`.

Every phase report states what ran, wall-clock, disk, and surprises. No
production changes; bugs are repro tests + a report for Commit 31.

---

## 5. Questions to answer before P1

- **S1** Lead lines vs rhythm parts; is a solo section the priority over the
  whole song?
- **S2** Owner recording hours, gear (interface/hex pickup/amp/mic), tunings and
  capo.
- **S3** Commercial intent and YourMT3+ licence acceptance (shared with chord
  Q1).
- **S4** Bar-level usability thresholds (how many wrong notes make a bar not
  worth practising).
- **S5** Approve Slakh/EGDB-PG/MedleyDB downloads and GOAT access request.
- **S6** Local specs/overnight jobs (largely answered by Commit 27 WS0).
- **S7** Tab completeness vs precision when confidence is low.
- **S8** Licence-clean amp-sim/IR choice for reamping.
