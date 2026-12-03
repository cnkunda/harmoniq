# Chord/Solo Model v2 — Corrections Schema v2 (WS12, design only)

**Status:** design; implementation is Commit 32.
**Date:** 2026-12-02
**Current v1:** `backend/app/corrections_dataset.py` exports
`original_value → corrected_value` JSONL from job correction histories with
`schema_version, job_id, correction_type, index, original_value, corrected_value,
reason, applied_at`. It has no stable audio/time identity, no model/feature
provenance, no consent version, and no feature snapshot.

This document specifies an **additive, backward-compatible** v2. It does not
change the v1 file or any production code.

---

## 1. Goals

- Make a correction reproducible after the job directory is purged.
- Keep training data licence- and consent-safe.
- Support active-learning sampling (entropy, disagreement, rare classes,
  inversions) and a random control.
- Keep user recordings and YouTube-ingested data out of the CLEAN arm.
- Provide a deletion/opt-out path without accounts in v1.

## 2. Stable identity and provenance

Use stable ids, not list indices:

| Field | Type | Notes |
| --- | --- | --- |
| `schema_version` | int | `2` for new rows; v1 rows remain readable |
| `correction_id` | str (UUID) | stable id for the correction event |
| `audio_sha256` | str | hash of the source audio (not the file name) |
| `time_start_s`, `time_end_s` | float | seconds, not event index |
| `track_id` / `performance_id` | str | song/performance identity |
| `job_id` | str | pseudonymous job id (retained) |
| `user_key` | str | salted hash; no account required |
| `app_version` | str | client build |
| `created_at`, `applied_at` | ISO-8601 | event time |
| `pipeline_version` | str | analysis pipeline version |
| `model_version`, `model_sha256` | str | checkpoint identity |
| `feature_version` | str | e.g. `cqt144-hop0.1-l1-v1` |
| `label_space` | str | `170` / `solo_v1` / future |
| `predicted_topk` | list | top-k labels + confidences |
| `predicted_bass`, `predicted_inversion`, `predicted_confidence` | fields | chord branch |
| `corrected_chord` | str | 170 label (root-position; bass separate) |
| `corrected_bass` | str | pitch class or `X` |
| `corrected_inversion` | int/None | 0–3 / None |
| `corrected_notes` | list | solo branch: note events (pitch, start/end, string/fret) |
| `ambiguity_tag` | str/None | e.g. `maj6_vs_min7`, `sus2_vs_sus4`, `omitted_fifth` |
| `correction_type` | str | quality/root/bass/inversion/timing/note/technique |
| `reason` | str/None | user category |
| `consent_version`, `terms_version` | str | required for training use |
| `data_origin_class` | enum | `user_recording`, `user_upload_with_rights`, `youtube_ingested` (**exclude from training**), `generated_bed`, `study_chord_edit` |
| `retention_until` | ISO date/None | deletion date |
| `deleted_at` | ISO date/None | soft-delete marker |
| `feature_snapshot_ref` | str | path/hash of the stored feature vector |
| `feature_snapshot` | bytes/ref | CQT/feature window (not raw audio by default) |

**Storage:** write a feature snapshot under
`<DATA_DIR>/corrections/features/<feature_version>/<audio_sha256>/<start>_<end>.npz`
and keep it independent of `jobs/<job_id>` purges. Store raw audio only with
explicit consent and a retention policy.

## 3. Consent UX (no accounts in v1)

Requirements:

- At recording/upload, show a plain-language consent toggle covering
  training use, retention, and deletion. Store `consent_version` and
  `terms_version` with every correction.
- Attribute by a salted `user_key` generated on the device; no account required.
  A pseudonymous key supports withdrawal without identifying the user.
- Provide a withdrawal path: a settings action that marks all rows for that
  `user_key` `deleted_at` and removes feature snapshots; a later export excludes
  them.
- Do not train on `data_origin_class="youtube_ingested"`; keep it for evaluation
  only if the owner approves.
- If consent is absent or terms are older than the current version, keep the
  correction for local QA but exclude it from training exports.

## 4. Sampling policy (active learning)

Sample windows/segments by:

- high predictive entropy or low margin;
- ensemble/model disagreement (s96 vs s128, or teacher agreement);
- rare-class quota across the 14 qualities and 12 roots;
- inversion quota (bass ≠ root), all bass classes;
- user-reported corrections (highest value);
- random control sample (to detect selection bias);
- song/player/device diversity; avoid over-training one user/song.

Do not use the locked test for sampling. Store the sampling reason per row.

## 5. Gold-set QA

- 10–20% of corrections are double-annotated or expert-checked.
- Measure inter-annotator agreement and store soft labels for ambiguous cases
  (`maj6 ≡ min7`, `sus2`/`sus4`, omitted fifths).
- Separate annotation error from model error; re-audit a fixed sample each
  release.
- A correction is not automatically ground truth; it enters a review queue.

## 6. Other label sources

- **Generated/bundled Jam beds with known progressions:** the progression is
  known, but the rendered audio must be verified by the ensemble/teacher before
  use; tag `generated_bed` and licence class.
- **Study-screen chord edits:** capture the same schema as user corrections;
  `data_origin_class="study_chord_edit"`; consent applies.
- **Practice recordings:** feature snapshots only by default; raw audio only
  with consent and retention.

## 7. Migration and compatibility

- v1 rows remain readable; `build_correction_rows` gains a `schema_version=2`
  path without changing v1 output.
- New fields are optional; missing values are `None`, never a fabricated default.
- Readers must ignore unknown fields (forward compatibility).
- Deletion is a soft-delete plus feature-snapshot removal; exports must filter
  `deleted_at` and invalid consent.

## 8. Tests (implementation in Commit 32)

- v1 JSONL still exports unchanged.
- v2 round-trip preserves stable ids and feature snapshot refs.
- Deletion/withdrawal removes features and excludes rows from exports.
- `youtube_ingested` is excluded from training exports.
- Clean-only loader uses the shared licence tags.
- A job-directory purge does not break v2 rows.

## 9. Non-goals

- No production code changes in this commit.
- No raw-audio upload by default.
- No account system, no cross-device identity in v1.
