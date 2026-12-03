# Chord Model v2 — Vocabulary and Repertoire Decision (WS3)

**Status:** recommendation for owner approval (P1 STOP).
**Date:** 2026-12-02
**Evidence:** `docs/audit/amt/chord_v2_vocab_stats.json` (raw-label scan of
GuitarSet, RWC-P, IDMT-d4, Isophonics/Billboard/JAAH `.lab`, and the
MIDI-derived Guitar-TECHS/EGSet12 timelines) + `DOWNSTREAM_CONTRACT.md` +
`LICENCE_TRACKS.md`.
**Target repertoire:** blues/soul/rock/indie/fingerstyle (Mayer, Emmanuel,
White). The owner did not supply the 30–50 song list; the annotation corpora
are used as the proxy and the list remains a later validation check.

---

## 1. Headline numbers

Across **1,081 tracks / 125,987 s of chord time** in the raw-annotation scan:

| Status | Share of chord time | Meaning |
| --- | ---: | --- |
| exact in 170 | **89.94%** | maps 1:1 to a 170 quality |
| collapsed in 170 | **8.57%** | maps to a coarser 170 class (9/11/13→7, maj9→maj7, min9→min7, 5→maj, 7sus4→sus4, altered→7) |
| unrepresentable | **1.49%** | no 170 class (complex Harte interval sets, add9/6-9 if present) |
| slash chord | **15.49%** of chord time | bass ≠ root |
| structural annotation | 6.24% of total annotation time | “verse/refrain/bridge” markers, not chords |

The combined numbers are dominated by JAAH (22,969 s) and Beatles (28,021 s);
the per-source table is the honest view.

## 2. Per-source raw-label stats

| Source | Tracks | Chord s | Exact | Collapse | Unrep | Slash | Notes |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| GuitarSet | 360 | 21,937 | 0.832 | 0.162 | 0.006 | **0.500** | Harte slash degrees; 899 s of `(1,5)` power sets (4.1%) |
| EGSet12 (derived) | 12 | 153 | 0.736 | 0.264 | 0.000 | 0.000 | 9/11/alt dominate collapses |
| Guitar-TECHS (derived) | 104 | 8,259 | 0.979 | 0.021 | 0.000 | 0.000 | 7b5/7b9/7sus4 |
| IDMT-d4 | 129 | 10,365 | 0.775 | 0.218 | 0.006 | 0.210 | `5` = 977 s / 32 tracks; `13` = 588 s |
| RWC-P | 100 | 23,798 | 0.953 | 0.047 | 0.000 | 0.106 | `sus4(b7)`, maj9, min9 |
| Isophonics Beatles | 180 | 28,021 | 0.958 | 0.042 | 0.000 | 0.073 | 9/min9 collapse |
| Isophonics Queen | 50 | 5,438 | 0.707 | 0.041 | **0.252** | 0.091 | structural labels + complex interval sets |
| Isophonics Carole King | 14 | 1,614 | 0.910 | 0.048 | 0.042 | 0.206 | structural labels |
| Isophonics Zweieck | 18 | 3,290 | 0.937 | 0.063 | 0.000 | 0.096 | — |
| JAAH | 113 | 22,969 | 0.905 | 0.085 | 0.010 | 0.027 | jazz interval sets + extensions |
| Billboard | 1 | 143 | 1.000 | 0.000 | 0.000 | 0.000 | single full.lab |

**Data hygiene finding:** `.lab` files contain structural section markers
(`verse`, `refrain`, `intro`, `instrumental_solo`, …). They must be filtered by
every reader. The existing synthetic builder skips labels that do not parse as a
root, but a shared structural-label guard is safer.

## 3. The specific candidate classes

| Candidate | Raw support in corpora | Recommendation |
| --- | --- | --- |
| Power `5` | **32 IDMT tracks / 701 chords / 977 s**; **80 GuitarSet tracks / 899 s** as `(1,5)`; a few Queen/Zweieck/Beatles seconds | **Display alias now; candidate class later.** Current 277→170 map sends `5 → maj`, which adds a third the player did not play. Keep that mapping in Commit 28 (so controls stay comparable) but tag power frames in eval. Revisit as a dedicated class only after Commit 28 data expansion and a measured paired-bootstrap gain. |
| `add9` / `madd9` | **0 occurrences** in the scanned corpora | Do not add. No training support; display alias only if a UI wants it. |
| `6/9` | **0 occurrences** | Do not add. |
| `9` / `11` / `13` | Present in every source; 9 is common (e.g. RWC 71 s, Beatles 290 s, JAAH 345 s) | Keep collapse `9/11/13 → 7`, `maj9 → maj7`, `min9 → min7`. Report a “simplified extension” flag; do not add six extension classes. |
| `7sus4` / `sus7` | 16 Guitar-TECHS tracks / 19 s; a few RWC/JAAH | Keep `7sus4 → sus4`. Not enough support for a class. |
| `alt` / `7#9` / `7b9` / `7b5` | Small but present (GuitarSet, EGSet12, Guitar-TECHS, Beatles) | Keep altered→7 collapse. Not enough support. |
| Slash bass | **15.49% of chord time** (GuitarSet 50%, IDMT 21%, RWC 11%) | Keep the separate 13-class bass head. Do not add slash variants to the flat chord head. Emit `chord` root-position + `bass` field. |
| `X` (unknown) | Rare in truth; a model output | Keep as a training/eval class; map to `N` or an explicit unknown UI state at the production boundary. |

### Ambiguity merges

- `maj6` and its relative `min7` are pitch-class-identical. Bass/voicing
  distinguishes them, but a frame-level model often cannot.
- `sus2` and a `sus4` inversion can be pitch-class-identical.
- **Recommendation:** keep both classes in training (the current 170 set) and
  report merged variants as secondary diagnostics:
  `maj6_min7_merged`, `sus2_sus4_merged`. Do not merge labels before training;
  the bass-aware disambiguation gain was only +0.002 macro, so merging is an
  evaluation/display decision, not a data fix.

## 4. Data support for the 170 classes

From the existing 170 sidecars (GuitarSet, EGSet12, Guitar-TECHS, IDMT, RWC):

- 107 classes have at least one track; **only 53 have ≥10 training tracks**.
- 54 classes have <10 tracks: 7 classes have 1 track, 1 has 2, 2 have 3, 6 have 4,
  4 have 5, and the rest 6–9.
- The rarest classes include `A#:min7`, `B:min7`, most `sus4` roots,
  `D:sus2`/`C:sus2`, `B:min6`, `A:min7`, `C#:min6`, `F#:min6`, `F:min7`.

**Rule applied:** a class with <10 training tracks is a **display alias**, not a
new class. Adding `5`/`add9`/`6/9` would create more such classes and invalidate
every prior checkpoint.

## 5. Recommendation (approve/modify)

**Keep the 170-class flat vocabulary unchanged for Commit 28.** Specifically:

1. Keep the 14 qualities + N + X and the 13-class bass head.
2. Keep the existing 277→170 collapse table:
   `9/11/13→7`, `maj9→maj7`, `min9→min7`, altered→7, `7sus4→sus4`, `5→maj`.
3. Add **evaluation-only flags** (not classes):
   `power`, `simplified_extension`, `ambiguous_maj6_min7`, `ambiguous_sus2_sus4`.
4. Keep slash bass separate; never embed `/bass` in `chord`.
5. Map `X → N` for production consumers; keep `X` in training/eval.
6. Filter structural `.lab` markers (`verse`, `refrain`, …) in every reader.
7. Revisit a dedicated `5` class only if Commit 28's learning curve on
   EGDB-PG/Guitar-TECHS perspectives shows a paired-bootstrap gain over the
   control. That would be a **new vocabulary commit** that retrains controls.

**Why not add power/add9 now:** only 1.5% of chord time is unrepresentable, the
collapses already cover 8.6%, 54/107 classes are thin, and every vocabulary
change invalidates all eight checkpoints and the DEV-TEST comparability. The
product repertoire can be served with the `5→maj` alias plus a display flag
until the data supports a class.

## 6. Label-mapping rules per source

| Source | Raw form | Mapping |
| --- | --- | --- |
| GuitarSet | JAMS Harte `root:quality`, slash degrees, interval sets | quality through 277→170; `5`/`(1,5)`→maj (flag); complex interval set → best-match or drop; slash degree → bass head. |
| Guitar-TECHS | per-string MIDI | Pitch-set template match to 277; `5`→maj; bass = lowest active pitch class; performance_id groups perspectives. |
| EGSet12 | JAMS `note_midi` | Same pitch-set matcher; 9/11→7, maj9→maj7, min9→min7. |
| IDMT-d4 | CSV shorthand `G`, `D7/C`, `79`, `min75b`, `713` | `5`→maj; `79/79b/75b/713/913`→7; `min75b`→hdim7; slash pitch class → bass head; `minmaj79`→minmaj7. |
| RWC-P | Harte `root:quality` with slash degrees | `sus4(b7)`→sus4, maj9→maj7, min9→min7; bass degree → bass head; no unrepresentable. |
| Slakh | MIDI-template-derived | Use existing 170 labels; no raw extension vocabulary; N cap. |
| Synthetic | Isophonics/Billboard/JAAH `.lab` | Skip `(`, `*`, `N`; shorthand only; JAAH → research; structural labels skipped. |
| BTC/W1 pseudo | BTC 170 or MT3-template | BTC 170 directly; confidence/agreement filters; research. |
| UGC/corrections | user labels | Validate against 170; unknown requests are a data signal, not an immediate class. |

## 7. Effect on prior checkpoints

| Decision | Effect |
| --- | --- |
| Keep 170 (recommended) | All 8 checkpoints and the 3,121-window DEV-TEST remain comparable; Commit 28 control is valid. |
| Add `5` | All checkpoints invalid (old models never saw a `5` label; power was trained as maj). Requires relabel + retrain + a new transition matrix + downstream UI. |
| Add `add9`/`6/9` | No training support (0 raw occurrences); would be noise. |
| Merge `maj6/min7` or `sus2/sus4` in training | Changes the label space; controls retrain; report merged metrics instead. |
| Switch to slash-in-chord strings | Breaks MusicXML, jam prefill, voicing; use the `bass` field. |

## 8. Verification

- `python -m pytest -q tests/test_chord_v2_vocab_stats.py`
- `python scripts/chord_v2_vocab_stats.py --out ../docs/audit/amt/chord_v2_vocab_stats.json`
- `python scripts/eval_chord_v2.py --check-labels` (all 170 qualities parse in
  `mir_eval`; `maj6`, `min6`, `minmaj7`, `hdim7`, `sus2`, `sus4`, `N` verified).
- Re-run after the owner supplies the 30–50 song list; the proxy is not a
  substitute for the product repertoire check.
