# Harmoniq — AMT Research Roadmap

Harmoniq is a research project and demo app for **Automatic Music Transcription (AMT)**, focused on guitar. This file is the active work plan. Completed work lives in [`priorities-archive.md`](priorities-archive.md); every new spec follows [`docs/COMMIT_TEMPLATE.md`](docs/COMMIT_TEMPLATE.md).

The immediate research question is no longer “can the pipeline transcribe a song?” — it can, with documented failure modes. The question is whether the pipeline can become a **measured, reproducible guitar-AMT system** whose teacher/student choices, evaluation protocol, and tablature output are defensible against the current research landscape.

---

## At a glance

| | |
| --- | --- |
| **Active research** | **CRNN chord-model improvement** — training, evaluation, and TFLite export run on Modal. Commit 1 (Harmoniq AMT Research Program) is complete and archived 2026-11-11; see [`priorities-archive.md`](priorities-archive.md). |
| **Tech debt** | **Commits 2–25 complete and archived** — audit in [`techdebt/REPORT.md`](techdebt/REPORT.md); prioritized backlog in [`techdebt/backlog.json`](techdebt/backlog.json) |
| **Publication** | **Commit 26 — Part 3 Blog Post — The Meta-Layer** (deferred; Commit 1 results are now available) |
| **Archive** | [`priorities-archive.md`](priorities-archive.md) (completed and superseded work) |
| **Spec template** | [`docs/COMMIT_TEMPLATE.md`](docs/COMMIT_TEMPLATE.md) |
| **Research framework** | [`docs/RESEARCH.md`](docs/RESEARCH.md) |
| **Evaluation results** | [`docs/EVALUATION.md`](docs/EVALUATION.md) |
| **Known failures** | [`docs/KNOWN_FAILURES.md`](docs/KNOWN_FAILURES.md) |
| **Implementation workflow** | [`docs/CODER.md`](docs/CODER.md) |

---

## Research context

The current pipeline is a four-tier fallback chain:

```
Audio → Demucs 6-stem → two-branch transcription
                          ├── Branch A (chords): full mix / harmonic bed → MT3 → CRNN → chroma
                          └── Branch B (solo):   guitar stem + full mix → MT3 (program-filtered)
                          ↓
                    MusicXML → LessonJSON → practice UI
```

What is already true:

- MT3 is the primary transcriber; the CRNN and chroma paths are confidence-gated fallbacks.
- Two-branch routing is implemented: chords from the full mix, solo from the guitar stem.
- Evaluation exists but is small: 5 songs, 3 pass / 1 warn / 1 fail, chord-focused.
- CRNN real-world accuracy is **34.7%**; MT3 is the teacher at >80% MIREX-25 on GuitarSet.
- CPU latency is roughly **5 minutes per song**.
- Confidence is a hand-tuned heuristic; the Commit 184 measurement found **ECE 0.7441** on 3 GuitarSet tracks — severe overconfidence. Raw percentages are deliberately not shown in the UI.
- The research community has moved past vanilla MT3: the 2025 AI4Musicians challenge was won by YourMT3+/MusicFM-based systems (F1 ≈ 0.60 vs MT3 ≈ 0.39), and guitar-specific tablature work now treats string/fret assignment as a separate learned task.

This program exists to close the gap between “working demo” and “credible, measured AMT research.”

---

## How this roadmap works

- **One commit = one spec.** Do not combine unrelated work.
- Every spec follows [`docs/COMMIT_TEMPLATE.md`](docs/COMMIT_TEMPLATE.md): status, evidence, goal, research questions, current state, prior art, scope, workstreams, acceptance criteria, verification, risks, references.
- **Acceptance criteria are gates.** A criterion that cannot be verified by a command, artifact, or documented decision is not a criterion.
- **Archive on completion.** Move the full spec to [`priorities-archive.md`](priorities-archive.md) with a completion date and verification summary.
- **Renumbering is allowed.** Active-roadmap numbers are local; archived commits keep their original numbers for traceability.
- **Superseded work stays traceable.** The original spec is preserved in the archive with a pointer to its replacement.

---

## Technical Debt Paydown Program (Commits 2–25) — Complete

All 24 technical-debt commits are complete and archived in [`priorities-archive.md`](priorities-archive.md). The audit lives in [`techdebt/REPORT.md`](techdebt/REPORT.md) and the scored backlog in [`techdebt/backlog.json`](techdebt/backlog.json).

- **Commits 2–12:** CI gates, coverage, Docker drift, configuration docs, npm triage, Python lock/audit, exception narrowing, repo bloat, API centralization, marker hygiene, deployment automation.
- **Commits 13 & 15:** closed as accepted risk (intentional single-maintainer project).
- **Commit 14:** shipped stub flows replaced or gated.
- **Commits 16–25:** job runtime, DB unification, critical-path tests, console-log cleanup, suite runtime, Expo SDK 58 upgrade, backend split, frontend split, dead dependency removal, and the docs refresh.

**Accepted without a commit:** bundled soundfonts/WASM (required for offline playback) and local Compose credentials (development-only). The rationale is recorded in [`techdebt/REPORT.md`](techdebt/REPORT.md); neither item is in [`techdebt/backlog.json`](techdebt/backlog.json).

---

## Commit 26: Part 3 Blog Post — The Meta-Layer

**Status:** deferred — after Commit 1 produces results
**Priority:** P1
**Depends on:** Part 2 published; Commit 1 results for concrete metrics
**Evidence:** [`docs/blog/why-harmoniq-part-2.md`](docs/blog/why-harmoniq-part-2.md) closing paragraph.

### Goal

Write and publish Part 3 of the Harmoniq blog series: building an AI product with AI assistance — the recursive loop of planning, implementing, reviewing, and deciding when to push through a plateau versus change approach.

### Current state

Part 2 is published at harmoniq.ai/blog (owner-confirmed live October 20, 2026) and lives in-repo at [`docs/blog/why-harmoniq-part-2.md`](docs/blog/why-harmoniq-part-2.md). It promises Part 3 at its conclusion:

> “Part 3 will be about the meta-layer of this project: building an AI product with AI assistance, and what that recursive loop taught me about learning, building, and when to push through a plateau versus when to find a different path.”

No Part 3 draft exists. Moving it after Commit 1 means the post can cite measured AMT research results rather than only process anecdotes.

### Scope

- Draft `docs/blog/why-harmoniq-part-3.md` covering the agent-driven workflow (roadmap → spec → commit → review), what the merge/code-review passes surfaced (dead code, stale roadmaps), and honest lessons on process vs. velocity.
- Include concrete examples from this repo: evaluation results, fallback-architecture honesty, and the AMT research programme.
- Publish to harmoniq.ai/blog.
- Link Part 3 from Part 2’s closing paragraph, README, and the [`docs/blog/`](docs/blog/) index.

### Acceptance criteria

- [ ] Part 3 published to harmoniq.ai/blog.
- [ ] Part 2, README, and docs cross-link to Part 3.
- [ ] Post includes real metrics/results from the repo (no placeholder claims).

---

## Post-program follow-ups (not blocking Commit 26)

Gaps found during the 2026-12-02 whole-site review. None block Commit 26 or the research pivot.

| ID | Area | Gap | Suggested action |
| --- | --- | --- | --- |
| FU-1 | CI / visual | `npm run test:visual` is not in CI, and the Expo dev-tools overlay is captured in web screenshots, so snapshots can drift with dev-server state. | Mask the dev overlay (or screenshot a production web export) and add `test:visual` to the nightly workflow. |
| FU-2 | Tooling | Vitest prints an ESM/CommonJS `configLoader` warning for `vitest.config.ts`. | Rename to `vitest.config.mts` (or set `"type": "module"` after checking Expo/Metro) and update script references. |
| FU-3 | Native | iOS build, Detox, and device audio/pitch remain unverified on this host (no macOS/Xcode). | Verify on a macOS runner or physical iOS device before a release. |
| FU-4 | Logging | Raw `console.*` remains in modules below the Commit 19 cut line (<5 calls per module). Production bundles strip it, but dev consoles are noisy. | Migrate the remaining modules to `createLogger` opportunistically. |
| FU-5 | Backend tests | The full suite reports 9 skips (optional ML/audio/model dependencies). | Audit the skip reasons, document them in `docs/CI.md`, and fail on a new unexplained skip. |
| FU-6 | Docs | Doc anchors can rot when sections are renamed (e.g. MANUAL_QA expo-audio section). | Add a markdown link/anchor check to CI alongside the docs index. |

---

## Code review findings (2026-12-02) — schedule before release

Found reviewing the Commit 22/23 changes and the new modules during the whole-site pass. CR-1 is pre-existing (present in the archived `main.py`); the rest were found in the refactored code. None block Commit 26, but CR-1 should be fixed before any public deployment.

| ID | Severity | Location | Issue | Suggested fix |
| --- | --- | --- | --- | --- |
| CR-1 | **High (security)** | `backend/app/routers/system.py:91` | `GET /lesson-file` serves any file under the backend root with no allowlist or extension check — `rel=.env` (present on disk) and `rel=app/main.py` are readable. Containment uses `str.startswith`, which a sibling-prefix path can bypass. | Restrict `rel` to `data/jobs/**` (and any intended asset roots), require an audio suffix, use `Path.is_relative_to`, and/or gate with a token. Add a regression test asserting `rel=.env` is rejected. |
| CR-2 | Medium (race) | `src/session/useTheoryAnnotation.ts:27` | Debounce clears the timer but not an in-flight request; a slower older fetch can overwrite the annotation for the current chord. | Add a monotonic request id or `AbortController`; ignore results whose chord/position no longer matches. |
| CR-3 | Medium (race) | `components/home/useHomeDashboard.ts:150` | `refresh()` has no in-flight token; focus refresh plus regenerate/demo/Spotify callbacks can interleave, letting an older result overwrite newer lessons/plan/error state. | Guard with a request-sequence ref and apply results only when the token is current. |
| CR-4 | Low (bug) | `src/home/homeDerivations.ts:21` | `relativeDateLabel` divides midnight deltas by 24h and floors; on the spring-forward DST day yesterday is 23h → labelled "Today". | Compare calendar dates (UTC-normalised date parts) instead of raw millisecond division. |
| CR-5 | Low (resource) | `components/jam/useJamSession.ts:359` | `hotSwapJamBacking` creates and plays `next` through a ~600ms fade before storing it in `soundRef`; unmount or a seek/fade throw leaves `next` playing (leak). | Track `next` in a ref immediately and clean it up on error/unmount. |
| CR-6 | Low (bug) | `src/home/homeDerivations.ts:32` | `computeValidPlanSlotIndex` compares only `slots[0]`; plans sharing the first slot but differing later keep a stale slot index. | Compare the full slot signature (array of `lesson_ref`/`title`). |
| CR-7 | Low (convention) | `components/fretboard/FretboardToolbar.tsx`, `components/fretboard/FretboardSvg.tsx` | New components use bare `Pressable` (10 + 1 uses), violating the design-system rule to use `AnimatedPressable`. | Migrate to `AnimatedPressable`, preserving behaviour and accessibility labels. |
| CR-8 | Low (convention) | `components/jam/useJamSession.ts`, `src/jam/jamSummaryRunner.ts`, `components/study/StudyCorrectionModals.tsx`, `src/session/useTheoryAnnotation.ts` | Raw `console.*` in new modules instead of `createLogger`. | Migrate to `createLogger`; keep `log.warn` / `log.error`. |
| CR-9 | Low | `backend/app/routers/score.py:24` | `POST /score` returns `str(exc)` for every exception as a 400, leaking internals and misclassifying server errors as client errors. | Catch known score errors; map unexpected exceptions to 500 with a generic message and a server-side log. |

---

## Completed foundation

Completed work is archived; do not re-open it unless a regression is found, in which case create a new commit rather than editing history.

| Track | Commits | Status |
| --- | --- | --- |
| Phase 0 / Phase 1 foundation | 0.1–97 | Archived |
| Phase 2 chord pipeline + MT3-primary migration | 98–155 | Archived |
| Engagement and product features | 159–168 | Archived |
| Infrastructure (tempo, queues, fingerprinting, stem export) | 169–173 | Archived |
| Agents and pitch detection | 177–179 | Archived |
| Verification, calibration, and native environment | 181–184 | Archived |
| Technical debt paydown | 2–25 | Archived |

See [`priorities-archive.md`](priorities-archive.md) for the full specs, implementation notes, and verification records.
