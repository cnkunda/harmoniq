# Chord Model v2 — Training-Infrastructure Readiness (WS14)

**Status:** measured local cost model; GPU-class procedure defined; no Modal
training.
**Date:** 2026-12-02
**Artifacts:** `docs/audit/amt/chord_v2_train_step_profile.json`,
`docs/audit/amt/chord_v2_loader_profile.json`,
`docs/audit/amt/chord_v2_inference_levers.json`,
`docs/audit/amt/chord_v2_export_spike.json`.

---

## 1. Measured local throughput

Hardware: GTX 1050 4.29 GB cc 6.1 (mixed precision LSTM falls back to CPU),
8 threads / 15 GiB RAM, TensorFlow 2.20 / tf-keras 2.20.

| Measurement | Value |
| --- | ---: |
| `ChordSequence`, 2,000 windows, batch 128, 10 batches | **194,920 examples/s** |
| in-memory `tf.data` (batch+prefetch), same setup | 86,318 examples/s |
| 96/3 context model, CPU train step (batch 8) | **0.210 s/step**, 38.1 examples/s |
| 128/4 context model, CPU train step (batch 8) | 0.274 s/step, 29.2 examples/s |
| s96 inference (DEV-TEST) | 0.364 s/window; 54 s per 4-min song |
| s128 inference | 0.815 s/window; 122 s per 4-min song |
| SavedModel export parity | 1.0 argmax; 150 contexts 53.94 s; RSS 880 MB |

The loader microbench excludes disk I/O and model compute. The CPU train-step
number is **not** a GPU prediction; it is the local floor and a sanity check for
the architecture/step.

## 2. Cost model and projection

Snapshot: **293,717 windows**.

- 25 epochs = **7,342,925 examples**.
- 40 epochs = **11,748,680 examples**.

`R` = one full-schedule 96/3 run. Using the local CPU examples/s and an explicit
GPU speedup assumption (the local GPU is not representative):

| Architecture | CPU ex/s | 5× GPU h | 10× GPU h | 15× GPU h |
| --- | ---: | ---: | ---: | ---: |
| 96/3 | 38.1 | **10.71** | **5.35** | **3.57** |
| 128/4 | 29.2 | 13.98 | 6.99 | 4.66 |

The Commit 28 workstream plan is ≈54R (T1 6R + T2 12R + T3 17R + T4 6R + T5
13R). At the mid assumption 54R ≈ **289 GPU-hours** ≈ **$318** at $1.10/h; at
the high assumption 54R ≈ 193 h ≈ **$212**; at the low assumption 54R ≈ 578 h
≈ **$636**.

**This is a gate finding, not a training result:** the approved **$30** cap
(≈27 A10G-hours at $1.10/h) cannot fund the full 54R plan unless the real GPU
profiling shows a much smaller step time than this projection. Do not start the
full plan from this table. Commit 28 T0 must profile 100 real steps on T4/L4/A10G
and re-cost before any multi-seed spend.

A **$30-scoped** option: T0 profile (<$1), then T1 control (6R) plus one data
arm; stop at the cap and report. The full T1–T5 program needs either a larger
cap or a reduced arms/seeds plan; the owner should choose explicitly.

## 3. Modal GPU-class procedure

1. Build the real snapshot loader and the 96/3 model on each candidate
   (T4 16 GB, L4 24 GB, A10G 24 GB).
2. Run 100 real training steps after 10 warm-up steps; record examples/s,
   step time, peak VRAM, and any mixed-precision fallback.
3. Compute cost per example at the current Modal price; choose the cheapest GPU
   that fits the model + batch and meets the step-time target.
4. Record `{gpu_class, batch_size, examples_per_s, seconds_per_step,
   price_per_hour, measured_at, git_sha, snapshot_hash}` in the experiment
   registry.
5. Do not infer the GPU class from this CPU table; the GTX 1050 is not in the
   candidate set.

## 4. Checkpointing, determinism, and registry

- **Checkpointing:** save `best.keras`/`last.keras` plus optimizer state every
  epoch to the runs volume; resume from `last` after a retry; hard timeout per
  job. `modal run --detach` for long jobs.
- **Determinism:** set `tf.keras.utils.set_random_seed(seed)`,
  `TF_DETERMINISTIC_OPS=1`, and document any GPU nondeterministic kernels. Record
  the seed in the run config. Do not rely on bitwise reproducibility across GPU
  classes.
- **Seeds/arms:** `Function.map`/`spawn` over `{seed, arm}`; each job writes its
  own run dir. No shared mutable state.
- **Experiment registry:** append-only JSONL row per run:
  `run_id, config_hash, git_sha, snapshot_hash, arm, seed, gpu_class, start,
  end, status, metrics_path, model_sha256, notes`. `config_hash` is a SHA-256 of
  the canonical config + git sha + snapshot hash.
- **Smoke test:** an overfit-one-batch entrypoint on 2 batches, plus a pytest
  that imports the training entrypoint and checks the registry writer. No real
  training in Commit 27.

## 5. Storage plan (list only; delete nothing without approval)

Modal `harmoniq-chord170-data`:

- `.cache/slakh2100_redux_16k.tar.gz` **48.7 GB** (archive; superseded by the
  extracted fine cache once verified).
- `slakh_fine` (1,710 tracks / ~266k windows), `slakh` (coarse), `slakh_raw`
  (raw audio; should not be needed for feature-only training).
- `slakh_balanced` (dangling hardlinks; the local rebuild is the source).
- `fine/*` (old caches), `synthetic_guitar`, `muq`, `pseudo_v2`, `pseudo_btc`,
  `chord_mix`.
- `models` (MT3/BTC checkpoints), dataset reports.

Modal `harmoniq-chord170-runs`:

- Finalists and sweeps; old probe/sweep dirs can be archived after Commit 28
  selects finalists. Keep the eight finalists and their configs.

Local: snapshot materialized ~1.2 GB; corrected fine ~?; EGDB-PG target 128 GB
(pending). Disk has 838 GB free; the EGDB zip + unzip needs ~260 GB peak.

Proposed cleanup (ask first): archive/delete the 48.7 GB Slakh tarball after
verifying the extracted cache; remove dangling `slakh_balanced` volume entries;
archive old probe runs. No deletion in Commit 27.

## 6. Budget recommendation

- Do **not** launch 54R from the $30 cap. Run T0 profiling first, then choose:
  (a) a reduced $30 plan (control + one data arm), or (b) raise the cap for the
  full plan. The measured cost table above replaces the old `R ≈ 2 A10G-hours`
  placeholder; the real number must come from T0.
- Report spend at every 25% of the cap and stop at the cap.
