# Chord Model v2 — Local Compute Plan (WS0)

**Status:** measured 2026-12-02 on the owner's WSL machine.
**Policy:** all pretraining work is local. Modal is used **only** for
`modal volume get` of existing artifacts. No Modal prepare/eval/train job.

---

## 1. Measured machine

| Item | Value |
| --- | --- |
| GPU | NVIDIA GeForce GTX 1050, **4.29 GB**, compute capability **6.1** |
| Driver / CUDA | 525.104 / CUDA 12.0 |
| CPU | Intel i7-7700HQ, 4 cores / 8 threads, 2.8 GHz |
| RAM | 15 GiB total (~13 GiB available) |
| Disk | WSL `/` **838 GB free**; Windows `C:` **170 GB free**; `backend/data` 31 GB |
| Python | 3.12.1 in `backend/.venv-wsl` |
| Stack | tensorflow 2.20.0, tf-keras 2.20.1, torch 2.5.1+cu124, jax 0.10.2, librosa 0.11.0, demucs 4.0.1, basic-pitch 0.4.0, mir_eval 0.8.2 |
| Missing | `onnx`, `onnxruntime` (install for WS10 export spike) |

**TF on GPU:** TF sees `GPU:0` and an fp32 512×512 matmul succeeds. Usable GPU
memory is ~2.7 GB (the rest is reserved/desktop). TF import takes ~124 s from
this mount. Mixed-precision LSTM is still expected to fall back to CPU at
cc 6.1 (program report); profile per experiment.

---

## 2. Measured throughput

| Operation | Measurement | Rate |
| --- | --- | --- |
| CQT, 144 bins, 0.1 s hop | 22.3 s audio → 0.70 s warm (5.76 s cold) | **≈32× realtime**, 322 frames/s |
| Demucs `htdemucs_6s`, segment 7 | 22.3 s audio → CPU **127.9 s**, GPU **173.8 s** | **≈0.15× realtime** |
| BTC 170 inference, 22.3 s clip | CPU **75.5 s**, GPU **93.0 s** (includes load) | **≈0.30× / 0.24× realtime** |

**Consequence:** CQT, eval and loader work are cheap. Demucs is the expensive
operation: 1 h of audio ≈ 6.7 h wall. WS8 (Demucs bed variants) is **capped at
≈3–4 h of source audio (~24 h wall)**; anything larger needs an explicit owner
decision or Commit 28/Modal. BTC teacher pilots are affordable for 50–200
clips, not thousands.

---

## 3. Task split and wall-clock estimates

| Workstream | Task | Where | Estimate | Disk |
| --- | --- | --- | --- | --- |
| W0 | Hardware/stack/throughput inventory; pull 8 checkpoints + splits + fine caches | local + `modal volume get` | ~2 h (done) | 0.38 GB pulled |
| W1 | Doc drift + downstream contract | local, docs | 4–8 h | negligible |
| W2 | Licence matrix + tags + tests | local | 1–2 d | negligible |
| W3 | Vocabulary histogram over cached labels | local | 4–8 h | <5 GB derived |
| W4 | Eval harness, locked-test manifests, ledger | local | 1–2 d | manifests only |
| W5 | Production/chroma/reference baselines on DEV-TEST | local CPU | 1–3 d (BTC/Chordino/CREMA installs) | ~1–2 GB |
| W6 | CQT parity, snapshot manifest, loader profiling | local | 1 d | features 1–3 GB |
| W7 | Guitar-TECHS perspectives (already local) + EGDB-PG subset | local | 1–2 d | EGDB-PG 27 GB (ask) |
| W8 | Domain variants (Demucs/codec/tuning) | local | **cap ~24 h wall** | derived features only |
| W9 | Teacher pilot 50–100 clips | local CPU | 0.5–2 d | ~1 GB |
| W10 | Inference levers + ONNX export/latency | local | 1–2 d | ~1 GB |
| W11 | Risk–coverage | local | 4–8 h | negligible |
| W12 | Corrections schema (design only) | local | 4–6 h | none |
| W13 | Solo repro/eval | local | 1 d | negligible |
| W14 | Cost model + loader/entrypoint smoke | local | 1 d | negligible |
| W15 | Ready-for-training gate | local | 4–6 h | none |

No task requires Modal compute. If a task exceeds the local budget, stop and
ask; do not silently move it to Modal.

---

## 4. Download plan (`modal volume get`)

Downloaded to `backend/data/chord170/v2_staging/` (gitignored):

| Artifact | Remote | Local size | Status |
| --- | --- | --- | --- |
| 8 final `best.keras` + config/metrics | runs `/chord170/<run>/` | 172.6 MB | ✅ |
| `splits.json` | data `/backend/data/chord170/splits.json` | 28 KB | ✅ |
| GuitarSet fine | `/backend/data/chord170/fine/guitarset/processed/cqt` | 59 MB (360 files) | ✅ |
| EGSet12 fine | same pattern | 2.0 MB (12 files) | ✅ |
| IDMT fine | same pattern | 21 MB (129 files) | ✅ |
| RWC fine | same pattern | 128 MB (100 files) | ✅ |
| Slakh balanced fine | `/backend/data/chord170/slakh_balanced/processed/cqt` | — | ❌ **dangling on volume** |
| Slakh full fine (fallback) | `/backend/data/chord170/slakh_fine/processed/cqt` | ~1.2 GB (1,710 files) | not pulled (P2, <20 GB) |

**Finding:** `slakh_balanced` and `slakh_balanced/processed/cqt` list files on
`harmoniq-chord170-data`, but both single-file and recursive `modal volume get`
return "Finished" with **0 bytes / no file**. The balanced subset was built with
hardlinks; those links are dangling on the volume. Do **not** rely on
`slakh_balanced`; pull `slakh_fine` and rebuild the balanced subset locally
(`scripts/build_slakh_subset.py` logic) during WS6. The four real fine corpora
are intact.

Total pulled: **383 MB / 626 files**. No artifact over 20 GB was pulled; no raw
commercial audio was uploaded.

---

## 5. Environment notes / traps

- `modal volume get <vol> <remote-dir> <dest>` requires the destination to
  exist and end with `/`; otherwise Modal writes one file or errors "Is a
  directory". Verified with EGSet12.
- Slakh fine single-file download works; balanced is broken (see §4).
- The runs volume has all eight finalists and `config.json`/`metrics.json`.
- `backend/data/chord170/v2_staging/` is the local mirror used for WS5/WS6; it
  must never be committed.
- `onnx`/`onnxruntime` are absent; WS10 installs them locally.
