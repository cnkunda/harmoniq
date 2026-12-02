# Complexity Budget

**Commit 22** — a review budget for function and file size, so the analysis
pipeline cannot regress into the 826-line `build_lesson_json_from_librosa`
monolith this commit split.

## Budget

| Scope | Warning | Hard fail |
|-------|---------|-----------|
| Function length | **> 120 lines** | **> 400 lines** |
| File length | > 800 lines | reviewed case-by-case |

Lengths are physical lines (as `wc -l` counts them), matching the way the
technical-debt report measures god functions. File length is a review signal,
not an automatic failure: several pre-existing files (e.g. `schemas.py`) are
above the warning line and are out of scope for this commit.

## Enforcement

Run from `backend/`:

```bash
python scripts/check_function_length.py app
```

- A function over **400 lines** exits `1`.
- Functions over **120 lines** and files over **800 lines** are printed as
  warnings only (the four new pipeline stages and the existing god functions
  sit in this band).
- CI wiring is intentionally out of scope for this commit; run the command
  during review or before merging a large backend change.

## Known entries in the warning band

The four stages extracted from the former 826-line builder:

| Function | Location | Approx. lines |
|----------|----------|---------------|
| `_assemble_stage` | `backend/app/analyze_audio.py` | ~330 |
| `_transcribe_stage` | `backend/app/analyze_audio.py` | ~280 |
| `_build_sections_stage` | `backend/app/analyze_audio.py` | ~210 |
| `_analyze_stage` | `backend/app/analyze_audio.py` | ~75 |

These are the bounded result of splitting one 826-line function; they are
tested independently by `backend/tests/test_lesson_pipeline_stages.py`.

The following god functions remain in the warning band and are tracked for
separate follow-up commits (out of scope for Commit 22):

- `analyze_job_task` — `backend/app/tasks.py`
- `_process_analyze_job` — `backend/app/jobs.py`
- `build_musicxml` — `backend/app/musicxml_builder.py`

## Review process

1. New or changed functions should stay at or below **120 lines**.
2. A function approaching **400 lines** must be split before merge.
3. A file above **800 lines** is a review signal; a file approaching
   **1500 lines** should be split (reviewed case-by-case, not auto-failed).
4. Exceptions require an explicit note in the PR description and a tracked
   tech-debt entry; the 400-line function ceiling is never waived.
