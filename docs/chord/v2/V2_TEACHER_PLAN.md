# Chord Model v2 — Teacher / Pseudo-Label Plan (WS9)

**Status:** pilot measured on the 12 cached BTC tracks; scale-up not run.
**Date:** 2026-12-02
**Artifact:** `docs/audit/amt/chord_v2_teacher_pilot.json`
**Harness:** `backend/research/chord_v2/teacher_pilot.py`.

---

## 1. Pilot design

- 12 DEV-TEST tracks (3 per source) with cached BTC 170 argmax predictions.
- Ensemble: s96 context probabilities (`data/chord170/v2_probs/s96_synth.npz`).
- 591 windows with both systems and ground-truth 170 labels.
- Filters:
  - **BTC-only** (reference precision; BTC confidence not cached),
  - **ensemble-only** with `max-prob ≥ t`,
  - **agreement**: `BTC == ensemble` and `max-prob ≥ t`,
  - **agreement_no_n**: same, but exclude N predictions.

Precision = exact 170-label agreement with ground truth on retained windows.
Yield = retained windows / pilot windows.

## 2. Measured precision–yield

| Filter | Threshold | Yield | Precision | N rate |
| --- | ---: | ---: | ---: | ---: |
| BTC-only | — | 1.000 | 0.509 | — |
| Ensemble-only | 0.3 | 0.812 | 0.556 | — |
| Ensemble-only | 0.5 | 0.575 | 0.656 | — |
| Ensemble-only | 0.7 | 0.352 | 0.755 | — |
| **Agreement** | 0.3 | **0.440** | **0.812** | — |
| **Agreement** | **0.5** | **0.367** | **0.843** | — |
| Agreement | 0.7 | 0.276 | 0.853 | — |
| Agreement | 0.9 | 0.102 | 0.883 | — |
| Agreement no-N | 0.5 | 0.330 | 0.846 | 0 |

The agreement filter is the useful teacher: at threshold 0.5 it retains **36.7%**
of windows at **84.3% precision**, versus 47.7% ensemble-only precision at full
yield. Excluding N costs ~3.7 points of yield at threshold 0.5 and does not
improve precision materially.

## 3. What this says about the earlier low-yield result

The earlier 264-clip BTC run yielded only 283 windows because clips were mostly
silence/N and the filter required ≥3 chroma pitches/confidence. The pilot shows
the precision/yield trade-off is usable **when a second system agrees**; the
failure was scale and source quality, not the agreement idea. At 1.6 s windows,
~37% yield at ~84% precision is a plausible pseudo-label regime, but 12 tracks
is not enough to set the final threshold.

## 4. Recommended Commit 28 teacher setup

- Teacher: **BTC 170 + best CLEAN ensemble agreement**, `max-prob ≥ 0.5`,
  N ≤20% cap. Exclude N from the student objective or give it a lower weight.
- Do not use BTC-only labels: 0.509 precision is too noisy for a teacher.
- Keep BTC-labelled data in the **RESEARCH arm only** (BTC weights are
  NC/ambiguous; see `LICENCE_TRACKS.md`).
- Use MT3/YourMT3+ pitch-class agreement only as an additional filter, not as
  the primary labeler (W1/Phase 4 showed the template path is weak).
- Scale/pilot the threshold on 50–100 clips from mixed domains before a large
  pseudo-label run; the current 12-track curve is directional.

## 5. Compute and scale

- BTC inference is ~**0.30×RT CPU** on this machine (measured WS0); 100 h of
  audio would need ~333 h of BTC inference locally. That is a Modal job for
  Commit 28 T4, not local pretraining.
- The ensemble is ~0.36–0.82 s/window CPU; teacher inference at scale should run
  on Modal GPUs in Commit 28.
- Local scale recommendation: a 10–20 h licence-verified unlabeled pilot is
  feasible locally (~30–60 h BTC), but the full teacher run belongs to Commit 28.

## 6. Candidate unlabeled audio (licence-clean)

Not yet surveyed in detail. The strongest candidates are:
- EGDB-PG held-out/extra tracks (CC BY 4.0; being downloaded),
- Guitar-TECHS micamp/ego/exo perspectives (CC BY 4.0; same performances),
- owner recordings with consent (CLEAN),
- EGFxSet (timbre only, no chord labels).
Avoid YouTube-crawled audio and any NC/ambiguous source in the CLEAN arm.

## 7. Limitations

- Only 12 tracks / 591 windows; the precision CIs are wide (not computed here).
- BTC confidence is not cached, so only argmax agreement is evaluated.
- The pilot is on DEV-TEST material already used for selection; it is a
  feasibility signal, not a locked-test result.
- The 1.6 s window scale is the relevant product scale; no full-track event
  precision is claimed.
