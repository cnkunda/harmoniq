# Chord Model v2 — Licence Tracks and Data Tagging (WS2)

**Status:** complete for P0; ambiguities flagged for owner/counsel.
**Date:** 2026-12-02
**Owner decision (Q1):** Harmoniq has **no commercial intent** for these weights.
RESEARCH (NC/ND/SA/ToS) data is therefore allowed in the research model. CLEAN
is kept as a provenance-clean arm and as a future option; it is **not** a legal
opinion.

---

## 1. Definitions

| Track | Rule |
| --- | --- |
| **CLEAN** | Primary record permits commercial use and redistribution **and** the weights/feature provenance does not include NC/ND/SA or unknown-licence training data. Owned/consented user data is CLEAN only with a recorded consent version. |
| **RESEARCH** | NC, ND, SA, GPL-eval-only, YouTube ToS, request-only, user data without consent, or unresolved provenance. Allowed for this research program; never assume it may ship. |

A tag is **not** a legal conclusion. Ambiguous items are classified RESEARCH
(fail closed) and listed in §6.

Primary-source method: official Zenodo/GitHub/Hugging Face records. Zenodo
record pages block automated fetches (JavaScript); where noted, licence metadata
was read from the deposited DataCite record. Retrieval date is **2026-12-02**
for every row.

---

## 2. Dataset matrix

| Source | Type | Licence (primary) | CLEAN? | Notes / caveat | Primary URL | Status |
| --- | --- | --- | :---: | --- | --- | --- |
| GuitarSet | audio + JAMS | CC BY 4.0 | ✅ | Performed acoustic guitar; mic + hex. | https://zenodo.org/records/3371780 | VERIFIED (DataCite) |
| Guitar-TECHS | audio + MIDI | CC BY 4.0 | ✅ | 4 perspectives; current cache is direct-input only. | https://zenodo.org/records/14963133 ; https://guitar-techs.github.io/ | VERIFIED |
| EGSet12 | audio + JAMS | CC BY 4.0 | ✅ | 12 electric-guitar performances. | https://zenodo.org/records/11406378 | VERIFIED (DataCite) |
| IDMT-SMT-Guitar 1–4 | audio + XML | CC BY-NC-ND 4.0 (IDMT academic) | ❌ | NC **and** ND; derived training corpora need review. | https://zenodo.org/records/7544110 ; https://www.idmt.fraunhofer.de/en/business_units/m2d/smt/guitar.html | VERIFIED |
| RWC 2.0 / RWC-P | audio; annotations | CC BY-NC 4.0 (2.0); legacy research pledge | ❌ | NC; earlier pledge forbids redistribution. | https://zenodo.org/records/18656623 ; https://github.com/rwc-music/rwc-annotations | VERIFIED |
| Slakh2100 / redux | rendered audio + MIDI | CC BY 4.0 (official) | ✅* | *MIDI derives from Lakh; HF mirrors claim CC BY-NC-SA. Use CLEAN only with owner sign-off; otherwise RESEARCH. | https://zenodo.org/records/4599666 ; https://www.slakh.com/ | VERIFIED (DataCite) |
| EGDB-PG | rendered audio + MIDI/tab | CC BY 4.0 | ✅* | *Rendered with BiasFX2; plugin EULA is a separate layer. Original EGDB record has no clear licence. | https://zenodo.org/records/19789500 | VERIFIED for PG; original EGDB UNVERIFIED |
| EGFxSet | audio + effect params | CC BY 4.0 | ✅ | No chord labels; timbre augmentation only. | https://zenodo.org/records/7044411 | VERIFIED (DataCite) |
| GOAT | audio + tab/MIDI | CC BY-NC 4.0 (dataset); paper CC BY 4.0 | ❌ | Request-only, no commercial use. | https://zenodo.org/records/15690894 ; https://arxiv.org/abs/2509.22655 | VERIFIED (DataCite) |
| DadaGP | symbolic GuitarPro | code MIT; dataset request-only, no explicit data licence | ❌ | Copyrighted transcriptions; no explicit grant. | https://github.com/dada-bots/dadaGP ; https://zenodo.org/records/5624597 | VERIFIED (terms absent) |
| SynthTab | synthesized audio + labels | CC BY-NC 4.0 (dataset); code “Other” | ❌ | NC. | https://www.synthtab.dev ; https://github.com/yongyizang/SynthTab | VERIFIED |
| ChoCo core | symbolic annotations | CC BY 4.0 | ✅ | Core only. | https://github.com/smashub/choco/blob/main/LICENSE.md | VERIFIED |
| ChoCo JAAH / CASD / Mozart | symbolic annotations | CC BY-NC-SA 4.0 | ❌ | NC-SA; contaminates a combined bundle. | same | VERIFIED |
| Isophonics | annotations | not stated | ❌ | Audio is not distributed; annotations have no explicit licence. | https://isophonics.net/datasets | VERIFIED (terms absent) |
| Billboard | annotations | CC0 | ✅ | Annotations only; audio restricted. | https://ddmal.ca/…Billboard… | VERIFIED |
| UsPop / MARL | annotations | not stated | ❌ | Audio restricted. | https://github.com/tmc323/Chord-Annotations | VERIFIED (terms absent) |
| YouTube crawl | audio + weak labels | YouTube Terms of Service | ❌ | Not redistributable; keep local. | https://www.youtube.com/t/terms | VERIFIED |
| User recordings / jobs | audio + corrections | user-provided; consent version needed | ❌* | *CLEAN only with recorded consent/terms; otherwise RESEARCH. | local | n/a |

**CLEAN real-data windows (current fine cache):** GuitarSet 7,056 + EGSet12 235
+ Guitar-TECHS 6,056 = **13,347 / 31,281 = 42.7%** of the real fine windows.
RESEARCH is dominated by RWC (15,184) and IDMT (2,574 + 176). Slakh adds ~62,835
balanced / ~266,870 full windows that are CLEAN only under the caveat above.

---

## 3. Model / weight matrix

| Model | Code | Weights | CLEAN? | Notes | Primary URL | Status |
| --- | --- | --- | :---: | --- | --- | --- |
| BTC 170 | MIT | **conflict:** HF card says MIT; program report/licence note says CC-BY-NC-SA 4.0 (trained on Isophonics / Robbie Williams / UsPop) | ❌ | Treat as RESEARCH. Do not rely on the HF “MIT” tag without a maintainer clarification. | https://huggingface.co/puar-playground/btc-chord ; https://github.com/jayg996/BTC-ISMIR19 | VERIFIED (conflict flagged) |
| MuQ | MIT | CC BY-NC 4.0 | ❌ | NC weights. | https://github.com/tencent-ailab/MuQ ; https://huggingface.co/OpenMuQ/MuQ-large-msd-iter | VERIFIED |
| Demucs | MIT | **not MIT** (author: scientific purposes only) | ❌ | Code MIT, weights restricted. | https://github.com/facebookresearch/demucs ; issue #327 | VERIFIED |
| MT3 | Apache 2.0 | checkpoint licence not stated | ❌ | Checkpoint provenance unresolved. | https://github.com/magenta/mt3 ; issue #177 | VERIFIED (ckpt unresolved) |
| YourMT3+ | GPL-3.0 | Apache-2.0 declared | ❌ | Training data caveat (MAESTRO NC) not granted. | https://github.com/mimbres/YourMT3 ; https://huggingface.co/mimbres/YourMT3 | VERIFIED |
| MR-MT3 | MIT | MIT | ❌ | Weights MIT, but training-data provenance not stated; classify RESEARCH for strict CLEAN. | https://github.com/gudgud96/MR-MT3 ; https://huggingface.co/gudgud1014/MR-MT3 | VERIFIED |
| Basic Pitch | Apache 2.0 | Apache 2.0 | ✅* | *Weights are permissive; training-data provenance not audited here. | https://github.com/spotify/basic-pitch | VERIFIED |
| CREMA | BSD-2 / ISC (mismatch) | bundled, no separate licence | ❌ | Trained on Isophonics/Billboard/RWC annotations (RWC NC). | https://github.com/bmcfee/crema | VERIFIED |
| madmom chord CNN/CRF | BSD | CC BY-NC-SA 4.0 models | ❌ | Models NC-SA. | https://github.com/CPJKU/madmom ; https://github.com/CPJKU/madmom_models | VERIFIED |
| Chordino / NNLS Chroma | GPL-2.0-or-later | n/a (DSP) | ❌ | Eval-only; copyleft. | https://github.com/c4dm/nnls-chroma ; https://isophonics.net/nnls-chroma | VERIFIED |

## 4. Generative jam-bed models

| Model | Licence | CLEAN? | Notes | Primary URL |
| --- | --- | :---: | --- | --- |
| ACE-Step | Apache 2.0 | ✅ | Open weights; training data undisclosed. | https://github.com/ace-step/ACE-Step |
| Lyria | Gemini API terms; no open weights | ❌ | API-only; output ownership/watermark terms. | https://ai.google.dev/ |
| MRT2 / Magenta RealTime 2 | code Apache 2.0; weights CC BY 4.0 | ✅ | Cleanest open combination. | https://huggingface.co/google/magenta-realtime-2 |

---

## 5. Current-checkpoint classification

The eight checkpoints from program report §1.4 are on
`harmoniq-chord170-runs`. Their training data is inferred from the run names
and the program report; exact per-source window counts are not in the
checkpoints.

| Checkpoint | Training data (report) | CLEAN? | Reason |
| --- | --- | :---: | --- |
| `context-s96-b3-guitar-only` | GuitarSet + EGSet12 + Guitar-TECHS | ✅ | All CC BY; no Slakh/synthetic. |
| `context-s64-guitar-bal-ft` / `context-full-s64-guitarft` | guitar + balanced Slakh, guitar fine-tune | ✅* | *Depends on Slakh caveat. |
| `context-s96-b3-s2`, `s3`, `s128-b4-s1` | guitar + balanced Slakh | ✅* | *Same Slakh caveat. |
| `context-s96-b3-s2-ft` | guitar + balanced Slakh; guitar fine-tune | ✅* | *Same. |
| `context-s96-b3-s2-ft-synth`, `-synth2` | above + JAAH/Isophonics/Billboard synthetic | ❌ | JAAH is NC-SA; the synthetic corpus is RESEARCH. |

**Rule:** a checkpoint is CLEAN only if every training source is CLEAN and no
RESEARCH teacher/pseudo-label contributed. `-synth` finalists are therefore
**RESEARCH**; use the guitar-only checkpoint for the CLEAN control in Commit 28.

CLEAN window fraction of the current best `-synth` recipe (guitar + balanced
Slakh + 3,091 synthetic): ≈ (13,347 + 62,835) / (13,347 + 62,835 + 3,091) =
**96.1% by window count**, but the checkpoint is **not** CLEAN because the
fine-tune is JAAH-derived. Full-data recipes are ≈93% CLEAN by window count
(full Slakh, RWC, IDMT, synthetic).

---

## 6. Ambiguities to escalate (do not decide silently)

1. **BTC weights:** HF card says MIT; the program's licence note and training
   sources (Isophonics / Robbie Williams / UsPop) point to CC-BY-NC-SA 4.0.
   Keep RESEARCH; ask the maintainer for a definitive weight licence.
2. **Demucs weights:** code MIT, weights “scientific purposes only”. Every
   `demucs_bed` variant is RESEARCH until clarified.
3. **MT3 checkpoint:** Apache code, checkpoint licence unresolved (issue #177).
4. **YourMT3+:** Apache weights but MAESTRO (NC) training data is expressly not
   granted. RESEARCH.
5. **Slakh/Lakh provenance:** official CC BY 4.0 vs HF NC-SA mirrors; underlying
   compositions are third-party. CLEAN only with owner sign-off.
6. **EGDB-PG:** CC BY 4.0 but rendered with BiasFX2 (commercial plugin EULA) and
   the original EGDB record has no clear licence.
7. **IDMT ND:** the ND term may restrict derived training corpora/model
   artefacts, not just commercial use.
8. **ChoCo:** mixing core (CC BY) with JAAH/CASD/Mozart makes the bundle NC-SA.
9. **Isophonics / UsPop / MARL:** annotations have no explicit licence; audio is
   not distributed.
10. **CREMA:** BSD-2 vs ISC mismatch; weights trained on RWC (NC).
11. **User data:** CLEAN only with a recorded consent/terms version (Q8).

---

## 7. Tagging implementation (WS2 code)

New module: `backend/scripts/chord_v2_tags.py`.

Sidecar: `<dataset>/processed/chord170/<track>.npz.tags.json` (the CQT `.npz`
is not rewritten). Reader precedence:

1. conservative source default (`SOURCE_DEFAULTS`),
2. optional keys embedded in the `.npz`
   (`license_class`, `tag_source`, `performance_id`, `domain`, `sr`,
   `feature_version`),
3. JSON sidecar.

Fields: `license_class ∈ {clean, research}`, `source`, `track_id`,
`performance_id`, `domain ∈ {di, amp, mic, full_mix, demucs_bed, synthetic,
generated_bed}`, `sr`, `feature_version = cqt144-hop0.1-l1-v1`.

Unknown sources default to **research** (fail closed). `performance_id` strips
known Guitar-TECHS perspective suffixes (`_directinput`, `_micamp`, `_ego`,
`_exo`, …) so perspectives stay in the same split.

Loader integration: `scripts/chord_data_v2.load_track` and
`load_dataset_dir_170` accept `license_class="clean"|"research"|None`.
`None` preserves existing behaviour. Tracks are skipped when the tag does not
match. `read_tags`/`write_tags`/`backfill_tags`/`iter_tagged_tracks` are in the
new module.

Tests: `backend/tests/test_chord_v2_tags.py` (24 tests) verify the source
defaults, unknown-source fail-closed, perspective grouping, backward-compatible
reads, sidecar round-trip, invalid-value loud failures, backfill/dry-run, and a
clean-only loader that excludes RWC, IDMT, JAAH-derived synthetic, BTC
pseudo-labels, and YouTube. Run:

```bash
cd backend
.venv-wsl/bin/python -m pytest -q tests/test_chord_v2_tags.py
```

---

## 8. P0 conclusion

- The licence matrix is complete enough to train two arms; 11 ambiguities are
  explicitly escalated rather than decided.
- The current best `-synth` checkpoints are RESEARCH; the CLEAN control must be
  a guitar-only or guitar+Slakh checkpoint.
- Slakh is the only large borderline source; without owner sign-off, the CLEAN
  arm is **real-guitar-only** (~13.3k windows), which is a key input to WS3/WS5.
