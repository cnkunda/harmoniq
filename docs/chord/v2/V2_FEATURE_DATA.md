# Chord Model v2 — Feature Parity, Snapshot, and Loader (WS6)

**Status:** parity fixed and measured; snapshot manifest built; materialization
in progress; loader microbench measured.
**Date:** 2026-12-02
**Artifacts:** `docs/audit/amt/chord_v2_parity.json`,
`docs/audit/amt/chord_v2_reextract_report.json`,
`docs/audit/amt/chord_v2_loader_profile.json`,
`docs/chord/v2/snapshots/0dfea801…/manifest.json`.

---

## 1. Production/training CQT parity

Verified on four real files (GuitarSet, EGSet12, IDMT-d4, RWC-P):

| File | max abs diff | mean abs diff | float16 max | allclose 1e-5 |
| --- | ---: | ---: | ---: | :---: |
| GuitarSet `00_BN1-129-Eb_comp_mix.wav` | 0.0 | 0.0 | 1.21e-4 | ✅ |
| EGSet12 `01.wav` | 0.0 | 0.0 | 1.18e-4 | ✅ |
| IDMT `classical_1_80BPM.wav` | 0.0 | 0.0 | 1.22e-4 | ✅ |
| RWC-P `RWC_P001.wav` | 0.0 | 0.0 | 6.08e-5 | ✅ |

The production and training extractors now produce **identical float32
per-frame CQT** (144 bins, 24 bins/octave, 44.1 kHz, 0.1 s hop, L1-normalised).
The only difference is the expected float16 rounding (<1.3e-4 max).

### Finding and fix: the fine extractor dropped the tail

The original fine extractor used `n_windows = ceil(T / hop)` with symmetric
half-window padding. With `window = hop = 16` and `half = 8`, the final window
started at feature `16k - 8`, so the last **8 frames (0.8 s)** of every track were
never covered. This affected `extract_fine_windows.py`, `prepare_slakh.py`, and
`pseudo_label_btc.py`.

Fix: `n_windows = max(1, (T + half - 1) // hop + 1)`, plus a short-slice guard
when the last window extends past the padded array. The parity test now passes
exactly for all four files.

**Consequence:** the existing fine caches (and the 3,121-window DEV-TEST) were
built with the truncated extractor. DEV-TEST stays frozen as the regression set
for comparability, but Commit 28 training must use the corrected features. The
four real fine corpora were re-extracted locally:

| Source | Old windows | Corrected windows | Delta |
| --- | ---: | ---: | ---: |
| GuitarSet | 7,056 | 7,200 | +144 |
| EGSet12 | 235 | 244 | +9 |
| IDMT-SMT-Guitar | 2,574 | 2,631 | +57 |
| RWC-P | 15,184 | 15,238 | +54 |

`backend/data/chord170/fine/` now holds the corrected real-cache copy; the
Modal fine caches remain the old ones and must be rebuilt/ignored for Commit 28.

---

## 2. Content-addressed snapshot

Snapshot hash: **`0dfea801c85d3b06904cd8b4cb1f213a3d7a7f3daa8a940bdf5bd5becf202bd1`**
(built from corrected fine + 68 Guitar-TECHS sidecars + 1,710 Slakh-fine files).

| Source | Files | Windows |
| --- | ---: | ---: |
| GuitarSet | 360 | 7,200 |
| EGSet12 | 12 | 244 |
| IDMT-SMT-Guitar | 129 | 2,631 |
| RWC-P | 100 | 15,238 |
| Guitar-TECHS (labels only) | 68 | 1,534 |
| Slakh-fine | 1,710 | 266,870 |
| **Total** | **2,379** | **293,717** |

Licence split: **275,848 CLEAN windows (93.9%) / 17,869 RESEARCH (6.1%)** under
the conservative Slakh caveat. Domains: DI 209 files, mic 360, full_mix 100,
synthetic 1,710.

Materialization writes float16 feature arrays to
`backend/data/chord_v2/snapshots/<hash>/features/` and never copies raw audio.
The manifest records per-file sha256, size, windows, licence/domain, split, and
the snapshot hash. `dataset_card.md` is generated alongside it. The corrected
snapshot tags Slakh as **16 kHz band-limited** (`sr=16000`), unlike the 44.1 kHz
GuitarSet/IDMT/RWC/Guitar-TECHS caches; this is a domain/parity caveat, not a
bug.

## 3. Loader microbenchmark

2,000 windows, batch 128, 10 batches, CPU, no augmentation, no disk I/O:

| Loader | Examples/s |
| --- | ---: |
| `ChordSequence` (Keras Sequence) | **194,920** |
| in-memory `tf.data` (`batch` + `prefetch`) | 86,318 |

The training `ChordSequence` is faster in this microbenchmark because it avoids
tf.data graph overhead on a fully in-memory array. This is a loader-only number;
it does not include model compute or feature extraction. The GPU-class decision
for Commit 28 should use the real training step throughput, not this table. The
profiling procedure is documented in `V2_TRAIN_INFRA_READINESS.md` (WS14).

## 4. Caveats

- The snapshot manifest was written before materialization finished; the
  materialized file count is appended to the manifest when the job completes.
- The old Modal caches are not silently replaced: the local corrected copy is
  the Commit 28 source, and `docs/audit/amt/chord_v2_reextract_report.json`
  records the re-extraction.
- Slakh is 16 kHz; do not compare its CQT bin content directly to 44.1 kHz
  sources without a band-limit note.
- The DEV-TEST remains the old 3,121-window set by design; a corrected DEV-TEST
  would break comparability with the program report.

## 5. Reproduce

```bash
cd backend
.venv-wsl/bin/python scripts/chord_v2_parity.py \
  --audio data/guitarset/raw/audio_mono-mix/00_BN1-129-Eb_comp_mix.wav \
  --audio data/egset12/raw/01.wav \
  --audio data/idmt_smt_guitar/raw/audio/dataset4/acoustic_mic/fast/classical/audio/classical_1_80BPM.wav \
  --audio data/rwc/raw/audio/RWC-P/RWC_P001.wav \
  --out ../docs/audit/amt/chord_v2_parity.json
.venv-wsl/bin/python scripts/extract_fine_windows.py \
  --datasets guitarset,egset12,idmt_smt_guitar,rwc --workers 4 \
  --report ../docs/audit/amt/chord_v2_reextract_report.json
.venv-wsl/bin/python scripts/chord_v2_snapshot.py \
  --data-root data/chord170 --out-dir ../docs/chord/v2/snapshots --materialize
.venv-wsl/bin/python scripts/chord_v2_loader_profile.py \
  --windows 2000 --batch-size 128 --batches 10 \
  --out ../docs/audit/amt/chord_v2_loader_profile.json
```
