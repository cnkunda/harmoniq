# Chord Model v2 — Artifact Ledger (WS0)

**Status:** local mirror pulled 2026-12-02.
**Local mirror:** `backend/data/chord170/v2_staging/` (gitignored; never commit).
**Hashes:** SHA-256. Directory hashes are the SHA-256 of the sorted per-file
`<sha256>  <path>` lines (a deterministic content address for the directory).
Raw audio is **not** per-file hashed here; WS6 will emit a content-addressed
features-only snapshot manifest.

---

## 1. Pulled checkpoints (from `harmoniq-chord170-runs`)

| Checkpoint | Bytes | SHA-256 | Licence class | Purpose |
| --- | ---: | --- | :---: | --- |
| `context-s96-b3-s2-ft-synth` | 22,310,325 | `073fb412baacb8a9a6d67a343412b237f6e98d4449efa9208b8e5686d0b1e6cd` | RESEARCH | best macro/MIREX/ECE ensemble member |
| `context-s128-b4-s1` | 28,435,926 | `93f1b80517f5b4868a53d83d3bc678bdecbf850d4681fc93d024659cc1a8b039` | CLEAN* | cross-context ensemble member |
| `context-s96-b3-guitar-only` | 22,310,933 | `728454c476cf24aa85c227c7435ded87f023f359315fb5bf9121484334f88138` | CLEAN | CLEAN control / exact-MIREX ensemble member |
| `context-s96-b3-s2-ft` | 22,310,325 | `5624682bb73a42f1629487dbdfe46e7346c64e8a0fa77af81b3c8e70bed6edee` | CLEAN* | finalist |
| `context-s96-b3-s3` | 22,310,697 | `4671e19df8ba871c7b3292c07447cccbc6718d813cff7f989657c56e8d701415` | CLEAN* | seed ensemble member |
| `context-full-s64-guitarft` | 16,189,487 | `61f9d6977f59c4e0f92f292feb459c3a0eeaae5f606c0ebd90992e1df6575c09` | CLEAN* | bass/slash ensemble member |
| `context-s64-guitar-bal-ft` | 16,189,487 | `cbb246139b3d985dc207d9c654fafb287a9f82ad60ff0da7237afa0daa15f11a` | CLEAN* | best-slash ensemble member |
| `context-s96-b3-s2-ft-synth2` | 22,310,325 | `ce87d3bb913dc9bfdb607ebaa1baa27236b642ca01d2b45cf5ccc7d695b28e00` | RESEARCH | synthetic scale-up (macro point estimate) |

`CLEAN*` = every source is CC BY **under the Slakh caveat** in
`LICENCE_TRACKS.md` §6. `RESEARCH` = the JAAH-derived synthetic fine-tune
contaminates the checkpoint. The aggregate checkpoint hash (all files under
`checkpoints/`) is
`82e42772346150348164a1ddfc0a008679260ac773b3d248acf3ce4322e5b81b`
(172,571,094 bytes). Each run directory also contains `config.json` and
`metrics.json`.

---

## 2. Pulled fine features (DEV-TEST / training)

| Source | Files | Windows | Bytes | Directory SHA-256 | Licence class | Domain |
| --- | ---: | ---: | ---: | --- | :---: | --- |
| GuitarSet fine | 360 | 7,056 | 59,259,052 | `5c58c6a3b930eb2b93e3db5054adfccabb07aec661a7f91ea37051fd911e6a6a` | CLEAN | mic |
| EGSet12 fine | 12 | 235 | 1,973,669 | `0775df344615a0622352e964b913023d3cb7b21b29f807e37432098b1cf1cc88` | CLEAN | di |
| IDMT-SMT-Guitar fine | 129 | 2,574 | 21,298,507 | `e305579bab816fea555aa1a7c353ac7dad34c9329960570c6fe070c6daf555ac` | RESEARCH | di |
| RWC-P fine | 100 | 15,184 | 127,942,007 | `cf24f4ed7e690802d85f80f18866aae7b49c1430e35f76eb21db451cb27e57c1` | RESEARCH | full_mix |
| **Total** | **601** | **25,049** | **210,473,235** | — | **42.7% CLEAN** | — |

`split` counts (via `splits.json`): train 18,934 / val 2,994 / **test 3,121**
(GuitarSet 1,176 + EGSet12 63 + IDMT 265 + RWC 1,617). This reproduces the
program report's 3,121-window DEV-TEST exactly. The prior full-data count
(31,281 real windows) also includes Guitar-TECHS DI 6,056, IDMT-d1 176, and
other coarse windows not in this mirror.

`slakh_balanced` is **broken on the volume** (hardlink targets dangling; `get`
returns 0 files). Pull `slakh_fine` (~1.2 GB) in P2 and rebuild the balanced
subset locally. `slakh_fine` single-file download works.

---

## 3. Splits and reports

| Artifact | Bytes | SHA-256 | Licence class | Purpose |
| --- | ---: | --- | :---: | --- |
| `splits.json` | 28,105 | `8b921d861f76315c278c057407dcb58419fe2907f7c312958f1ecf4f7634b88b` | CLEAN (metadata) | external track splits |
| `chord170_phases_1_3.json` | 101,116 | `6e652b8061eef3cdfddfd91c35691f28a98546d0566659dc5ee69c9d46779fa5` | metadata | final metrics/ensembles |
| `chord170_phase0_baseline.json` | 1,541 | `4a8477a13325bbd6271ec154aefb9fee11f2be5e320619a6364f51fe6480782a` | metadata | production baseline |
| `chord170_phase2_dataset.json` | 11,311 | `f2848c457d57aaa83caa0c0031ece63e8eb09a8268f7a8f580d0b36a97adb0ac` | metadata | dataset card |
| `w2_teacher_comparison.json` | 822,190 | `a30ea0389306da365c0a968cf2a099dca4c0a68e7d48dcd96ec44d4e46461862` | metadata | teacher comparison |
| `w5_calibration.json` | 37,811 | `926fc307e73d46114a89245dcd66fb980a600d058f958947bbe261d7d2deefa7` | metadata | production calibration |
| `amt_manifest.json` | 441,483 | `138fcee9cd55d18799f0f0895b3a2ad042d85342a050496238e0aa7a1ffcd354` | metadata | W0 manifest |
| **Local mirror total** | **383,074,482** | — | — | 626 files |

The reports are already committed under `docs/audit/amt/`; the mirror copies
are for reproducibility only.

---

## 4. Local raw corpora (not per-file hashed here)

| Path | Bytes | Licence class | Purpose |
| --- | ---: | :---: | --- |
| `backend/data/guitarset` | 2,372,717,432 | CLEAN | real acoustic guitar + JAMS |
| `backend/data/guitar_techs` | 11,776,196,013 | CLEAN | real electric guitar, 4 perspectives |
| `backend/data/egset12` | 110,816,366 | CLEAN | real electric guitar |
| `backend/data/idmt_smt_guitar` | 3,337,219,171 | RESEARCH | NC-ND academic |
| `backend/data/rwc` | 8,361,619,513 | RESEARCH | NC full mixes |
| `backend/data/vst_synthetic` | 3,062,076,852 | RESEARCH* | *VST/sample licences unverified |
| `backend/data/youtube_crawl` | 1,588,179,757 | RESEARCH | YouTube ToS |
| `backend/data/annotations` | 5,819,085 | RESEARCH* | *mixed Isophonics/Billboard/JAAH |
| `backend/data/pseudo_label` | 179,781,440 | RESEARCH | W1 teacher labels |

---

## 5. Modal volume inventory (read-only; no jobs)

### `harmoniq-chord170-data`

- `/backend/app`, `/backend/scripts`, `/backend/configs` (code bundle; re-upload
  after code changes — not needed for Commit 27).
- `/backend/data/chord170/fine/{guitarset,egset12,idmt_smt_guitar,rwc,guitar_techs,idmt_chords}`.
- `/backend/data/chord170/slakh_fine` (1,710 tracks), `slakh` (coarse),
  `slakh_raw`, `slakh_balanced` (**dangling**).
- `/backend/data/chord170/synthetic_guitar`, `muq`, `pseudo_v2`, `pseudo_btc`,
  `chord_mix`.
- `/backend/data/chord170/splits.json`, report JSONs.
- `/backend/data/{models,guitarset,guitar_techs,egset12,idmt_smt_guitar,rwc,annotations,youtube_crawl,...}`.
- `.cache/slakh2100_redux_16k.tar.gz` (48.7 GB archive; **do not pull**).

### `harmoniq-chord170-runs`

- `/chord170/<run>/{best.keras,final.keras,metrics.json,config.json,history.json,training_log.csv,per_class.json,confusion.npy}`.
- All eight finalists in §1 plus the sweep/ablation directories.
- Ensemble JSONs (`ensemble-*.json`).

---

## 6. Disposition

- Keep the local mirror for P1/P2 (WS5 baselines, WS6 parity/snapshot).
- Never commit `backend/data/**` or any checkpoint.
- Delete nothing on Modal. The `slakh_balanced` dangling entries should be
  reported to the owner but not removed without approval.
- Any future artifact (snapshot manifest, ONNX export, eval JSON) gets a row
  here or in the WS6 snapshot manifest with sha256, size, licence class, and
  purpose.

---

## 7. Commit 27 generated artifacts (update 2026-12-02)

| Artifact | Location | Licence/class | Purpose |
| --- | --- | :---: | --- |
| Snapshot manifest + card | `docs/chord/v2/snapshots/0dfea801…202bd1/` | derived features | 293,717 windows; hash + dataset card |
| Materialized float16 features | `backend/data/chord_v2/snapshots/0dfea801…/features/` | derived | 2,311 feature files; no raw audio |
| Corrected fine caches | `backend/data/chord170/fine/{guitarset,egset12,idmt_smt_guitar,rwc}` | mixed (see tags) | tail-bug-fixed re-extraction |
| Slakh fine | `backend/data/chord170/v2_staging/slakh_fine_cqt` | CLEAN* | 1,710 files / 2.2 GB |
| Rebuilt Slakh balanced | `backend/data/chord170/slakh_balanced/processed/cqt` | CLEAN* | 400 tracks / 62,835 windows |
| EGDB-PG target | `backend/data/egdb_pg/` | pending | empty until owner download |

Audit JSONs (all under `docs/audit/amt/`): `chord_v2_parity.json`,
`chord_v2_chroma_baseline.json`, `chord_v2_btc_baseline_subset.json`,
`chord_v2_baseline_ensemble_96_128.json`, `chord_v2_loader_profile.json`,
`chord_v2_inference_levers.json`, `chord_v2_export_spike.json`,
`chord_v2_teacher_pilot.json`, `chord_v2_frame_stitching.json`,
`chord_v2_transposition_tta.json`, `chord_v2_tuning_study.json`,
`chord_v2_codec_variants.json`, `chord_v2_demucs_variants.json`,
`chord_v2_guitar_techs_alignment.json`, `chord_v2_label_audit.json`,
`chord_v2_slakh_balanced_rebuild.json`, `chord_v2_train_step_profile.json`,
`chord_v2_vocab_stats.json`, `chord_v2_reextract_report.json`.
