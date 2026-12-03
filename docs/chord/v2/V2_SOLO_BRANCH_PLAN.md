# Chord Model v2 — Solo Branch Prep (WS13)

**Status:** reproduction tests complete; eval harness and baselines pending.
**Date:** 2026-12-02
**Scope:** Branch B (solo, guitar stem) only. No production code was changed.

---

## 1. Confirmed behaviour (reproduction tests)

`backend/tests/test_chord_v2_solo_branch.py` documents the current solo path:

1. **One note per beat slot.** `_beat_slot_index()` assigns both notes inside a
   beat interval to the same slot; the inline selection in `infer_solo()` keeps
   the highest-amplitude note in that slot. The test confirms the slot mapping
   (it does not refactor the inline selection).
2. **Start/end snapped to beat ticks.** `_snap_to_grid()` returns the nearest
   tick; the test covers before/inside/after the grid and an empty grid.
3. **Notes crossing a 12.8 s window boundary are dropped.**
   `_merge_boundary_notes()` puts a spanning note in `segment_notes` but
   `closed_notes` only keeps notes whose end is ≤ the boundary; the spanning note
   is in neither `closed_notes` nor `remaining`, so it disappears.
4. **The resolved tie is unused.** `resolved = registry.resolve_segment_start(...)`
   is assigned and never used, so a tie that should merge across the boundary is
   not emitted; only the later note survives. The test asserts the later note's
   original duration (no merge).

These are **confirmed current behaviours**, not desired behaviours. Any fix is a
separate production commit (ask first).

## 2. Solo eval harness (planned)

Metrics:
- GuitarSet/EGSet12: string/fret exact and note onset/pitch/offset F1 at ±50 ms.
- Guitar-TECHS: per-string/fret accuracy against MIDI.
- EGDB/EGDB-PG: note F1 and tab accuracy once the subset is available.
- Split by track/performance; no window leakage.

Local-feasible baselines:
- Basic Pitch (existing `app/solo_inference.py` path).
- pYIN / CREPE + onset detector.
- Reuse W2 stored MT3/YourMT3+/MR-MT3 results rather than re-running.
- Prototype f0-contour bend/vibrato detection on a tiny set.
- A Viterbi string/fret pass conditioned on chord-branch key/position priors
  (feasibility only, not a final model).

Slakh leakage benchmark:
- Replace the `leakage_risk` proxy with a ground-truth-stem benchmark: run the
  solo decoder on the guitar stem and on the full mix, compare per-note
  instrument leakage. Design only unless the Slakh audio download is approved
  (it is already local for the fine feature cache, but the raw stems are on the
  data volume; pulling them is a separate approval).

## 3. Status

| Item | Status |
| --- | --- |
| Boundary/slot/snap reproduction tests | done (5 tests) |
| Solo eval harness | pending |
| Basic Pitch / pYIN / CREPE baselines | pending |
| W2 reuse | pending |
| Bend/vibrato prototype | pending |
| Slakh leakage design | pending |

## 4. Verification

```bash
cd backend
.venv-wsl/bin/python -m pytest -q tests/test_chord_v2_solo_branch.py
```

Expected: 5 passed. These tests are documentation; they fail only if the solo
path changes.
