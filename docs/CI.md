# CI test strategy

This document records how the backend test suite is split between pull
requests, main-branch pushes, and the nightly full run, plus the measured
baseline and the slowest tests. The goal is fast PR feedback without losing
full coverage.

## Triggers

| Workflow | Trigger | Backend tests |
| --- | --- | --- |
| `ci.yml` | `pull_request` | Curated PR subset (36 files) |
| `ci.yml` | `push` to `main` / `master` | Full suite |
| `ci.yml` | `workflow_dispatch` | Full suite |
| `nightly.yml` | `schedule` (`0 7 * * *` UTC) | Full suite |
| `nightly.yml` | `workflow_dispatch` | Full suite |

`ci.yml` is the required PR check. `nightly.yml` is a scheduled job, not a
required check. It runs the full backend suite and the Playwright `@visual`
regression suite, and never publishes a container image.

Scheduled workflows run from the default branch only, and GitHub disables them
after 60 days of repository inactivity; re-enable from the Actions tab if the
nightly run stops.

The PR subset and the full suite are separate steps guarded by
`github.event_name`, so a test file is never executed twice on the same
trigger. The PR file list lives in `.github/workflows/ci.yml`; it is 36 unique
files and every entry must exist under `backend/tests/`.

## Documentation link checks

The `lint` job runs `npm run check:docs`, which verifies every relative
Markdown link and GitHub-style heading anchor across `README.md`, `AGENTS.md`,
`PRIORITIES.md`, and `docs/**/*.md`. `priorities-archive.md` is excluded
because it records completed work and is not maintained as a live index.
Adding a new doc means adding it to `docs/README.md`; a renamed heading requires
updating every `#anchor` that points at it.

## Visual regression (nightly)

`nightly.yml` runs `npm run test:visual` on `windows-latest` so it matches the
committed baselines (Playwright screenshots are OS-dependent). The suite hides
Expo's dev-only overlay via `tests/ui/support/hideDevOverlay.ts` before capture,
so Fast Refresh state cannot drift the snapshots.

Regenerate baselines on Windows with:

```bash
npm run test:visual:update
```

Commit the resulting `tests/ui/__snapshots__/**` changes. Do not regenerate on a
different OS unless the nightly job moves to that OS too.

## iOS verification (manual)

iOS builds, Detox, and device microphone/pitch checks cannot run on the Windows
development host, so they are not a required PR check. `.github/workflows/ios-verify.yml`
is a `workflow_dispatch`-only macOS job that:

1. runs `npm ci`;
2. installs `applesimutils`;
3. builds the simulator app with `npm run detox:build:ios` (prebuild → pods →
   `xcodebuild`);
4. runs `npm run test:mobile:ios`.

Trigger it from the Actions tab before a release, or after native/audio/pitch
changes. The physical-device checklist (microphone, latency, haptics, background
behaviour) lives in [`MANUAL_QA.md`](MANUAL_QA.md#ios-verification-pre-release).

## PR feedback target

**Target: under 20 minutes wall-clock for the required PR workflow.**

Measured locally on 2026-11-26 (WSL, Python 3.12 / pytest 9.1.1; CI runs Python
3.11, so treat these as approximate):

| Job | Result |
| --- | --- |
| Vitest (`npm run test -- --coverage`) | ~1 min |
| Playwright `@smoke` | ~1 min with a warm Expo server (cold start adds ~2-4 min) |
| Pytest PR subset (no coverage) | 531 passed / 2 skipped in 7m41s |
| Pytest PR subset (with coverage) | ~11 min |

Jobs run in parallel; the backend subset is the long pole. The subset is well
inside the target. `--durations=20` is enabled on both pytest runs (PR subset
and full suite) so slow tests are visible in every CI log.

To reproduce the slowest-test report locally:

```bash
cd backend
python -m pytest -q --durations=20
```

## Slowest tests

Measured locally on 2026-11-26 with `--durations=30`. WSL I/O and one-time
JIT/import costs distort absolute numbers; use these to find outliers, not to
compare runners.

PR subset:

| Test | Time | Note |
| --- | --- | --- |
| `test_cqt_features.py::TestCQTFeatureExtraction::test_cqt_extraction_shape` | ~108s | Cold numba/JIT compile; the same call is ~0.13s warm. Not test logic. |
| `test_jam_summary.py` endpoint tests (4) | ~7.6-11.7s each | Repeated agent/endpoint setup. |
| `test_cqt_features.py` CRNN/Attention model builds | ~3.9-8.8s each | TensorFlow model construction/conversion. |

Full-suite-only (main/nightly):

| Test | Time | Note |
| --- | --- | --- |
| `test_e2e_integration.py::TestFullPipelineIntegration::test_e2e_pipeline_produces_lesson_json_with_both_chord_and_solo` | ~121s | End-to-end pipeline. |
| `test_mt3_pipeline.py::TestModelServer::test_warm_start_returns_bool` | ~62s | Local-only: imports `t5x`; skipped in CI because the `mt3` extra is not installed. |
| `test_training_infrastructure.py::TestPreGenerationLabelSync::test_generate_dataset_has_correct_label_count` | ~50s | Dataset generation. |
| `test_training_infrastructure.py::TestSyntheticWeightCapping::test_synthetic_capped_at_2x_real_volume` | ~16s | Dataset generation. |
| `test_commit_115.py` chunking tests | ~7-10s each | Audio chunking with ffmpeg. |

## Skipped tests

The full suite currently reports a small set of skips (9 on the 2026-12-02
baseline), all for optional ML/audio/model dependencies or gitignored fixtures.
That set is not allowed to grow silently: both `ci.yml` and `nightly.yml` write
`pytest-junit.xml` and run `python scripts/check_skips.py pytest-junit.xml`.
Every accepted reason is listed in `backend/scripts/allowed_skips.json`; an
unmatched skip fails the job and prints the test id and reason.

| Category | Examples | Why it is accepted |
| --- | --- | --- |
| Optional model deps | MT3/JAX/t5x, TensorFlow Flex ops | The `mt3` extra and Flex runtime are not installed in CI; Android covers Flex. |
| Optional audio deps | `librosa`, `ffmpeg` | Installed only where needed; the ffmpeg-guard step separately fails on `ffmpeg not available`. |
| Optional queue/metrics deps | `celery`, `prometheus_client` | Not part of the CI install set. |
| Gitignored datasets | GuitarSet audio/CQT | `backend/data/*` is gitignored and not downloaded in CI. |
| Optional fixtures | MusicXML XSD, tab artifacts, AlphaTab bridge/corpus script | Missing fixtures gate the corresponding tests. |
| Optional notation deps | `guitarpro` | GP5/MusicXML bridge tests gate on the optional extra. |

To accept a new skip, add a `pattern` (matched with `re.search`) and a
`reason` to `backend/scripts/allowed_skips.json`. Prefer a narrow pattern that
matches only the intended gate.

## Fixture caching

No heavy model or dataset fixtures are downloaded in CI: the backend job
installs only the `dev` and `training` extras, and `backend/data/*` is
gitignored, so dataset/model-dependent tests skip. The only cache in use is the
`setup-python` pip cache (`ci.yml` and `nightly.yml`). Caching the numba/JIT
directory could remove the cold `librosa.cqt` cost, but the cache is fragile
across library upgrades, so it is intentionally not used.
