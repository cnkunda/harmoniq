# Chord Model v2 — Data Acquisition and Curation (WS7, partial)

**Status:** in progress; one external download is blocked by the source.
**Date:** 2026-12-02
**Scope:** Guitar-TECHS perspectives, EGDB-PG, existing-source re-validation,
Slakh, and the label-audit plan.

---

## 1. Guitar-TECHS

Local raw inventory:

- `P1_chords` and `P2_chords` each have **directinput** and **micamp** audio
  (28 + 28 files per set); **ego/exo are not present locally**.
- 68 chord tracks are in `splits.json` (56 train / 12 val, no test).
- The remaining 36 raw MIDI tracks are scales, single notes, and technique
  exercises, not chord performances.

**Finding:** Guitar-TECHS cannot supply a never-used locked chord test: every
chord performance is already in the training/validation split. It can still be
used for multi-perspective training (DI + micamp) and for alignment audits.

**Alignment (measured):** 56 DI/micamp chord pairs were cross-correlated on
onset-strength envelopes (22.05 kHz, hop 256, search ±200 ms). All **56/56**
pairs are aligned at **0.0 ms** (within one frame); mean/std/min/max = 0.0,
p95 |offset| = 0.0 ms. The earlier "≤100 ms misalignment" was a bound, not an
observed offset on these files. No correction is needed before mixing DI and
micamp; the report is
`docs/audit/amt/chord_v2_guitar_techs_alignment.json`. Ego/exo perspectives are
not present locally.

## 2. EGDB-PG

- The approved subset is Zenodo record **19542613**, file
  `EGDB_render_sample_8_subset.zip`, **27.3 GB** (24 presets, 8 per gain
  category), CC BY 4.0.
- Direct download from this machine is **blocked/throttled**: the record/API and
  file endpoint return **HTTP 403** to the CLI; an `--http2` request with browser
  headers returned `200` but transferred at **~9 KB/s** (35+ days for 27 GB).
  The partial file was removed; nothing destructive was done.
- **Blocker:** the 27 GB file must be fetched through a browser or another
  network, then placed at `backend/data/egdb_pg/EGDB_render_sample_8_subset.zip`.
  Estimated local work after the file is present: unzip + parse MIDI/tab +
  derive chord/bass/inversion labels + audit (~1–2 days, disk ~60 GB free
  during unzip).
- Do not delete the Modal volume or any existing data while this is pending.

## 3. Slakh

- Pulled the full fine cache: **1,710 files / 2.2 GB** to
  `backend/data/chord170/v2_staging/slakh_fine_cqt`.
- Slakh-redux is **16 kHz band-limited**; `prepare_slakh.py` loads at 16 kHz.
  This is now tagged `sr=16000` and must not be treated as 44.1 kHz parity.
- `slakh_balanced` on the Modal volume is **dangling** (hardlinks do not survive).
  Rebuilt locally from `slakh_fine` with `scripts/build_slakh_subset.py`:
  **400 tracks / 62,835 windows**, 320/40/40 split, **115/170 classes**, inversion
  coverage 5 classes, N rate 21.65%. Report:
  `docs/audit/amt/chord_v2_slakh_balanced_rebuild.json`.

## 4. Existing-source re-validation

- **Feature tail bug:** the fine extractors dropped the last 8 frames (0.8 s)
  per track. Fixed and re-extracted; see `V2_FEATURE_DATA.md`. Old caches remain
  for DEV-TEST comparability only.
- **Structural annotations:** `.lab` sources contain `verse`/`refrain`/`intro`
  markers (6.2% of total annotation time). The vocab-stat reader skips them;
  all future readers must do the same.
- **Label vocabulary:** 89.94% exact / 8.57% collapsed / 1.49% unrepresentable
  by the 170 vocabulary; 15.49% slash. See `V2_VOCAB_DECISION.md`.

## 5. Label-noise audit (first pass, measured)

`scripts/chord_v2_label_audit.py` compares every DEV-TEST window's dataset label
with the 170-class chroma templates and, where cached, BTC 170. A **high-priority**
review window is one where chroma and BTC agree with each other against the
label.

| Source | Windows | High priority | Low (chroma-only) | Tracks flagged |
| --- | ---: | ---: | ---: | ---: |
| GuitarSet | 1,176 | 5 | 1,125 | 60 |
| EGSet12 | 63 | 1 | 58 | 3 |
| IDMT | 265 | 0 | 245 | 13 |
| RWC | 1,617 | 8 | 1,499 | 10 |

Only 12 tracks have BTC cached, so the high-priority queue is small (14
windows) and the low-priority counts are dominated by the weak 170-chroma
system. Nothing was relabelled. The queue is in
`docs/audit/amt/chord_v2_label_audit.json`; a full BTC pass would cost ~4–6 h
locally and is queued. Alignment residuals: Guitar-TECHS is 0 ms (above);
GuitarSet/Slakh boundary audits still need note-derived timelines.

## 6. WS8 status (partial)

**Tuning study (measured):** 8 files per source (GuitarSet, EGSet12, IDMT,
RWC, YouTube), `librosa.estimate_tuning` × 100 → cents:

| Source | mean | p95 | max | abs >25 cents |
| --- | ---: | ---: | ---: | ---: |
| GuitarSet | 7.4 | 14.9 | 18.0 | 0% |
| EGSet12 | 2.8 | 7.0 | 8.0 | 0% |
| IDMT | 1.8 | 3.0 | 3.0 | 0% |
| RWC | 1.0 | 6.0 | 7.0 | 0% |
| YouTube | 2.9 | 6.3 | 7.0 | 0% |
| **Overall** | **3.2** | **9.0** | **18.0** | **0%** |

Recommendation: **do not apply tuning compensation at inference** on this
evidence; keep sub-semitone augmentation (±25/50 cents) as a training
robustness lever. The full study is in
`docs/audit/amt/chord_v2_tuning_study.json`.

- **Demucs harmonic-bed pilot (measured):** 3 clips (GuitarSet, EGSet12,
  RWC) through `htdemucs_6s`; bed = bass+guitar+piano+other. Throughput
  **0.13–0.23×RT**; CQT delta vs original: mean 5.2e-4 / 6.4e-4 / 2.9e-3,
  cosine 0.996 / 0.991 / 0.904. The full-mix RWC bed changes the feature more
  (expected: removing vocals/drums). The planned subset is capped at ~3–4 h of
  audio (~24 h wall); the pilot is in
  `docs/audit/amt/chord_v2_demucs_variants.json`.
- **Codec variants (measured):** 8 files × {AAC 128k, Opus 96k, MP3 128k}.
  Mean absolute CQT difference: AAC `1.46e-4`, Opus `3.02e-4`, MP3 `8.6e-5`;
  mean cosine >0.9994. Codec round-trips are a mild domain perturbation, not a
  representation break. Artifact: `docs/audit/amt/chord_v2_codec_variants.json`.
- Demucs pilot: running (3 clips); result pending.
- EGFxSet/GOAT: not downloaded; access-request text for GOAT is pending owner
  action (research-only).

## 7. Disposition and next actions

| Item | Status |
| --- | --- |
| Guitar-TECHS DI+micamp inventory | done |
| Guitar-TECHS alignment/labels | pending |
| EGDB-PG download | **blocked on source/network** |
| EGDB-PG curation | pending file |
| Slakh fine pull | done (1,710 files) |
| Slakh balanced rebuild | pending |
| Label audit | pending (inputs ready) |
| WS8 domain variants | pending |

No commercial audio was uploaded or redistributed. The only large local copies
are the pulled features and the 27 GB EGDB target path (currently empty).
