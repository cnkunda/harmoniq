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

**Pending:** inter-perspective offset estimation (≤100 ms) by onset-envelope
cross-correlation, performance_id tagging, and label derivation for micamp. The
alignment report will include residual offsets and the number of tracks that
fail alignment (`>100 ms`).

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
- `slakh_balanced` on the Modal volume is **dangling** (hardlinks do not survive);
  the balanced subset must be rebuilt locally from `slakh_fine` with
  `scripts/build_slakh_subset.py` logic when needed.

## 4. Existing-source re-validation

- **Feature tail bug:** the fine extractors dropped the last 8 frames (0.8 s)
  per track. Fixed and re-extracted; see `V2_FEATURE_DATA.md`. Old caches remain
  for DEV-TEST comparability only.
- **Structural annotations:** `.lab` sources contain `verse`/`refrain`/`intro`
  markers (6.2% of total annotation time). The vocab-stat reader skips them;
  all future readers must do the same.
- **Label vocabulary:** 89.94% exact / 8.57% collapsed / 1.49% unrepresentable
  by the 170 vocabulary; 15.49% slash. See `V2_VOCAB_DECISION.md`.

## 5. Label-noise / alignment audit (not yet run)

Planned, cheap, high-value:

1. For each source, compare dataset labels against independent systems on fine
   windows (BTC where cached, chroma templates, and production CRNN/chroma).
2. Rank a review queue where ≥2 independent systems agree with each other
   against the dataset label.
3. Report alignment residuals for GuitarSet lead-sheet vs note-derived
   boundaries and Slakh MIDI-derived boundaries.
4. Do not silently relabel; propose changes with evidence.

Current inputs available for the audit: the chroma baseline predictions
(`chord_v2_chroma_baseline.json`), the 12-track BTC subset cache, and the W5
per-track MT3 artifacts. A full BTC audit would cost ~4–6 h locally; it is
queued, not claimed.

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

- Demucs `htdemucs_6s` is ~0.15×RT locally; the planned bed-variant subset is
  capped at ~3–4 h of audio (~24 h wall). No Demucs variants have been built.
- Codec (AAC/Opus/MP3) variants are not built.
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
