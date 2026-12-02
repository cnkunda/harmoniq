# Chord Model v2 — Downstream Contract (WS1)

**Status:** analysis complete; this is a **hard blocker for WS3** (vocabulary).
**Date:** 2026-12-02
**Question:** if Branch A emits the 170 qualities, slash bass, `X`, or a new
quality, which consumers break?

Method: read the production chord path (`backend/app/chord_inference.py`,
`backend/app/mt3/fallback.py`), the schema, every `chord`-string parser found
by grep, and the frontend chord/voicing paths. No runtime changes were made.

---

## 1. Production-path facts that constrain the new model

### Feature extraction

- `TARGET_SR = 44100`; hop = `int(sr * 0.1) = 4410`; `n_bins = 144`;
  `bins_per_octave = 24`; librosa default `fmin` (C1); magnitude CQT;
  per-frame **L1 normalisation** (`cqt / cqt.sum(axis=1).clip(1e-8)`).
- Production CRNN window: **128 frames (12.8 s)**, stride **64 frames (50%)**,
  zero-padded at both ends (`_build_windows`).
- Fine 170 path: window = hop = **16 frames (1.6 s)**; training uses
  `WINDOW=128` only for the legacy path. `cqt_constants.WINDOW` is **128**, not
  the fine model's 16 — a config trap.

### Inference and vote accumulation

- Keras/TFLite emit one 25-class vector per window; each window vote is added
  to every frame it covers and normalised by vote count
  (`_run_keras_raw`, `_run_tflite_raw`).
- Before beat pooling, a **boundary penalty** multiplies frames within 2
  frames of each 128-frame internal boundary by ≥0.7 and renormalises
  (`_apply_boundary_penalty`).
- Neural quality gates: fall through to the next tier if **>80% N**
  (`_neural_model_too_noisy`) or **mean top confidence < 0.20**
  (`_neural_model_too_uncertain`).
- Forced eval tiers: `force_tier="chroma"` and `"crnn"`.

### Beat pooling, half-beat, N gating

- RMS gate: a beat whose segment is more than **30 dB below the track peak**
  is forced to `N` with probability 1.0 (`_get_segment_db`,
  `relative_threshold_db = track_peak_db - 30`). N is gated **outside** the
  model; the model's own N probability is not the whole story.
- Beat pooling sums frame probabilities inside `[beat_i, beat_i+1)`,
  normalises, and also keeps first/second-half distributions.
- Half-beat split triggers when `confidence_gap < 0.15` (`TIE_THRESHOLD`),
  `frame_count >= 2`, first-half top ≠ second-half top, and the beat is
  ≥0.3 s (`MIN_HALF_BEAT_DURATION`).
- "Half-beat grid" mode is detected when median inter-beat spacing < 0.65 ×
  quarter-note (`SUBDIVISION_RATIO`).

### Viterbi / transitions / key

- Transition matrix is **25×25**, synthetic music-theory weights, with a
  persistence prior (`_SELF_TRANSITION_FLOOR_FACTOR=1.25`), and a sub-beat
  **duration-change penalty** weight **1.5**.
- Key constraint applies only when the Krumhansl-Schmuckler correlation is
  **≥0.60**; otherwise the unconstrained matrix is used.
- `_reject_spurious_n` replaces a Viterbi `N` when normalised emission entropy
  >0.4 and the top-2 gap <0.15, using the top non-N class.
- `ChordEvent.confidence` is the **emission probability of the decoded class**
  (not duration-weighted, not calibrated). The Viterbi path chooses the class,
  but confidence comes from the emission row.

### Schema

`backend/app/schemas.py::ChordEvent`:
`timestamp: float`, `chord: str`, `confidence: float[0,1]`, `bass: str|None`,
`inversion: int|None`, `voicing_shape: str|None`, `voicing_position: int|None`,
`roman_numeral: str|None`, `llm_corrected_chord: str|None`,
`correction_applied: bool`, `correction_delta: float|None`.
The chord string is open text — no enum — so **new labels are accepted by the
schema** but not necessarily by consumers.

Current production grammar: `root:quality` with `root ∈ {C,C#,D,D#,E,F,F#,G,G#,A,A#,B}`,
`quality ∈ {maj,min}` (MIREX-25) plus `N`. The 170 model adds the 14
qualities, and its `compose_label` can produce `root:quality/bass`, but
`label_to_indices` keeps the chord head root-position and treats bass as a
separate 13-class head.

---

## 2. Consumer matrix

Legend: **OK** = works without change; **DEGRADE** = no crash but wrong/empty
output; **BREAK** = label lost or malformed output; **N/A** = not on this path.

| Consumer | File | Parses | 170 qualities beyond maj/min | Slash (`chord` carries `/bass`) | Slash via `bass` field | `X` | New quality (`5`, `add9`, …) |
|---|---|---|---|---|---|---|---|
| MusicXML `<harmony>` | `backend/app/musicxml_builder.py:1443` | `root:quality`, optional `bass` | **DEGRADE** for `minmaj7`, `hdim7`, `maj6` (map missing → raw suffix; music21 may warn/text-fallback) | **BREAK** (`quality="maj/E"`; not in map) | **OK** (`root/suffix/bass` emitted) | **DEGRADE** (`X` → text expression) | **DEGRADE** (raw suffix → text fallback) |
| Chord diagrams / rhythm pitches | `musicxml_builder.py:53`, `:313`, `:973` | `root:quality` | **DEGRADE** (missing `minmaj7`, `hdim7`, `maj6`, `5` → falls back to major triad `[0,4,7]`) | **DEGRADE/BREAK** (quality contains `/bass`) | **DEGRADE** (bass ignored for pitch computation) | **DEGRADE** (empty pitches) | **DEGRADE** (major-triad fallback) |
| Solo harmony/coach analysis | `backend/app/solo_harmony_analyzer.py:130` | `root:quality`, 277 `CHORD_INTERVALS` | **DEGRADE** for `minmaj7`, `hdim7`, `maj6` (falls back to major triad); `min6`/`sus`/`aug`/`dim7` are in the 277 dict and OK | **DEGRADE** (uses root/quality only; bass field ignored) | **OK** (bass not needed for chord-tone classification) | **OK/no analysis** (`X` has no colon → `None`, treated as no chord context) | **DEGRADE** (major-triad fallback) |
| Roman numeral enrichment | `backend/app/chord_enrichment.py:146` | `root:quality` exactly two parts | **DEGRADE** (`minmaj7`/`hdim7`/`maj6` missing from families/suffix → empty suffix, case may be wrong); `min6`, `sus`, `aug`, `dim7` OK | **DEGRADE** (`quality="maj/E"` → no suffix; root still correct) | **OK** for root; suffix unaffected | **OK/no label** (`X` → `(-1,"N")`) | **DEGRADE** (no suffix; case may be wrong) |
| Bass/inversion attach | `backend/app/chord_inference.py:134`, `:1350` | 277 `CHORD_INTERVALS` | **DEGRADE** for `minmaj7`, `hdim7` (inversion → `None`) | `bass` is a separate field here; embedded slash not expected | **OK** (uses `event.bass`) | **DEGRADE** (`X` not `N`; tries to parse) | **DEGRADE** (no intervals → inversion `None`) |
| Viterbi/transitions | `backend/app/chord_transitions.py`, `viterbi_decoder.py` | 25-class MIREX matrix | **BREAK** for a 170 production model (matrix is 25×25; quality collapses to maj/min) | N/A (index-based) | N/A | N/A | **BREAK** (no index) |
| MT3 chord decoder (Branch A fallback) | `backend/app/mt3/chord_decoder.py` | 277 `CHORD_INTERVALS` | **OK** for 277 qualities; cannot emit `minmaj7`/`hdim7` (not in 277) | Emits separate `bass`/inversion | **OK** | Emits `N` only | **DEGRADE** (new qualities not in 277 templates) |
| Playing-style detection | `backend/app/playing_style_detect.py:397` | `root:quality`, 277 intervals | **DEGRADE** (missing qualities → major intervals) | **DEGRADE** (`quality="maj/E"` → major fallback) | **DEGRADE** (bass field not used) | **OK** (falls back) | **DEGRADE** (major fallback) |
| Coach prompts | `backend/app/coach.py` via `solo_harmony_analyzer` | derived chord analysis | **DEGRADE** for new qualities (major-triad classification); no crash | **DEGRADE** (bass ignored) | **OK** (text only) | **OK** (no chord context) | **DEGRADE** |
| Lead sheet | `backend/app/lead_sheet.py` → `build_musicxml` | same as MusicXML | **DEGRADE** (same map gaps) | **BREAK** (same) | **OK** | **DEGRADE** | **DEGRADE** |
| Tab assignment | `backend/app/tab_assignment.py` | pitches only | **OK** (does not consume chord strings) | **OK** | **OK** | **OK** | **OK** |
| Jam prefill (lesson → bed) | `src/jam/lessonBed.ts:32` | `root:quality`, fixed suffix map | **BREAK** for `minmaj7`, `hdim7`, `maj6`; `5`/`add9` also absent → `lessonChordToSymbol` returns `null` and **drops the chord** | **BREAK** (quality becomes `maj/E`, not in map → dropped) | **BREAK** (function never reads `event.bass`) | **BREAK** (root regex fails → dropped) | **BREAK** (not in map → dropped) |
| Active-chord display | `src/context/MusicContext.tsx:178` | `root:quality`, optional `bass` | **OK** (string passthrough; root split works) | **OK** for root, but display includes `C:maj/E`; downstream voicing may not | **OK** (builds `${chord}/${bass}`) | **OK** (string) | **OK** (string) |
| Chord display names/extensions | `src/music/fretboardChordDisplay.ts` | `parseChordSymbol` | **DEGRADE** for `minmaj7`, `hdim7`, `maj6`: name falls back to raw quality, extensions `[]`; `min6`, `sus` OK | **OK** (parseChordSymbol strips slash; bass not shown in extension list) | **OK** (bass not used) | **OK** (null) | **DEGRADE** (raw name, no extensions) |
| Voicing / chord DB | `src/music/chordVoicing.ts`, `chordDbAdapter.ts` | `parseChordSymbol` + interval map | **DEGRADE** for `minmaj7`, `hdim7`, `maj6`, `5`, `add9`: no interval map / DB suffix → algorithmic fallback may be empty; `mmaj7`/`m7b5` are mapped but not the 170 spellings | **DEGRADE** (slash parsed but bass ignored by DB lookup) | **DEGRADE** (bass field not used) | **DEGRADE** (null parse) | **DEGRADE** (no diagram) |
| Correction dropdown | `components/ChordCorrectionDropdown.tsx:16` | fixed 12-quality list | **BREAK**: cannot select `minmaj7`, `hdim7`, `maj6`, `sus2`, `5`, `add9`; only 12 of 14 170 qualities | **BREAK** (no slash entry) | **BREAK** (no bass selector in this dropdown) | **OK** (`N` is offered; `X` is not) | **BREAK** (not offered) |
| Correction modal / position selector | `components/ChordCorrectionModal.tsx`, `ChordPositionSelector.tsx` | chord string + position | **DEGRADE** (depends on dropdown/voicing) | **DEGRADE** | **DEGRADE** | **DEGRADE** | **DEGRADE** |
| Live mic detector | `src/chord/chordVocab.ts` | MIREX-25 | **BREAK** if Live Mic is expected to match the server vocabulary: live detector can only emit maj/min/N | N/A | N/A | N/A | **BREAK** |
| Frontend/backend types | `src/types/index.ts:264`, `backend/app/schemas.py:956` | open string + optional bass/inversion | **OK** (no enum) | **OK** (string) but consumers vary | **OK** | **OK** (string) | **OK** (string) |
| Structural segmentation / chord metrics | `backend/app/structural_segmentation.py`, `chord_metrics.py` | root:quality tuple / string | **OK** (treats labels opaquely) | **DEGRADE** (quality tuple contains `/bass`) | **OK** | **OK** (opaque) | **OK** (opaque) |
| Jam backing / generation | `backend/app/jam_backing.py`, `music_generation/*` | `chord_progression` strings | **OK/DEGRADE** (passed as text; provider may ignore unknown qualities) | **DEGRADE** (provider prompt may not parse slash) | **N/A** (frontend builds string) | **DEGRADE** (provider may reject `X`) | **OK/DEGRADE** (text) |

---

## 3. Verdict by proposed vocabulary change

### A. Keep the current 14 qualities (170 classes) — **mostly safe, with fixes**

The 170 set is already representable by the schema and by the main display
path, but these gaps must be closed before a production swap (Commit 29), not
before Commit 28 training:

1. `musicxml_builder._HARMONIQ_TO_MUSIC21_QUALITY_MAP` lacks `minmaj7`,
   `hdim7`, `maj6`; add `minmaj7 → mM7`, `hdim7 → m7b5`, `maj6 → 6`.
2. `musicxml_builder._CHORD_INTERVALS` and `solo_harmony_analyzer` fall back to
   a major triad for `minmaj7`/`hdim7`/`maj6`; add the intervals (or import
   `app.chord_vocab_170.QUALITY_INTERVALS_170` after a deliberate refactor).
3. `src/music/chordDbAdapter.QUALITY_MAP` should map `minmaj7 → mmaj7`,
   `hdim7 → m7b5`, `maj6 → 6`; `chordVoicing.CHORD_QUALITY_INTERVALS` should
   add the same spellings.
4. `src/jam/lessonBed.ts` must map `minmaj7`, `hdim7`, `maj6` and must strip
   `/bass` or read `event.bass`; otherwise jam prefill silently drops chords.
5. `ChordCorrectionDropdown` must expose the 14 qualities (and a bass
   selector) or corrections will be unable to represent the new model.
6. The production transition matrix (25×25) and `chord_transitions` must be
   rebuilt for 170 if the new model replaces the 25-class path.

### B. Slash bass — **safe only via the separate `bass` field**

`ChordEvent.bass` is supported end-to-end by MusicXML (`/bass`) and the frontend
display. But much of the pipeline (jam prefill, chord DB, bass/inversion,
residual parsers) ignores it. **Contract decision:** the model/API must emit
`chord="C:maj"` + `bass="E"` + `inversion=1`, **not** `chord="C:maj/E"`.
Embedding slash in `chord` breaks MusicXML, jam prefill, and voicing.

### C. `X` (unknown/ambiguous) — **needs an explicit mapping policy**

`X` is a legal 170 class but not a production concept. Today it becomes a text
expression in MusicXML, is dropped from jam prefill, and is treated as “no
analysis” by the harmony analyzer. **Contract decision:** at the API boundary,
map `X → N` for display/consumption, or expose an explicit `unknown` state;
never let raw `X` reach MusicXML/jam consumers.

### D. New qualities (power `5`, `add9`, `6/9`, `sus7`, altered) — **hard blocker**

Every consumer that matters needs a new mapping: MusicXML suffix/interval,
harmony analysis, Roman numerals, chord DB/voicing, jam suffix map, correction
UI, and the transition matrix. **Recommendation:** treat these as a separate
vocabulary extension with its own (a) minimum data-support check in WS3 and
(b) downstream mapping PR before training. Do not add them silently to the 170
set.

---

## 4. What this means for WS3 (vocabulary decision)

1. The 170 set is usable **now** if the six fixes in §3A are scheduled for
   Commit 29 (production integration), not Commit 28 training.
2. A slash-bass decision must specify “separate `bass` field” in the snapshot
   and eval label schema; the eval harness can still compare slash chords using
   `(root, quality, bass)`.
3. `X` should be retained as a training/eval class but mapped to `N` (or an
   explicit unknown UI state) at the production boundary.
4. Any new quality requires a consumer-mapping commit **and** evidence that
   enough tracks exist to learn it. Classes with fewer than the WS3 minimum
   should be display aliases, not new heads.
5. Live Mic remains a 25-class path unless a separate student is trained; do
   not claim vocabulary parity between Live Mic and the server model.

---

## 5. Verification requested for the eventual consumer fix

- `backend/tests/test_musicxml_builder.py` / `test_musicxml_slash.py`: add
  `minmaj7`, `hdim7`, `maj6`, `X`, and separate-`bass` cases; assert `<harmony>`
  or the documented text fallback.
- `src/jam/lessonBed.test.ts`: add all 14 qualities + slash + `X`; assert
  either the correct symbol or an explicit documented drop.
- `src/music/chordDbAdapter.test.ts`: add `minmaj7`, `hdim7`, `maj6`; assert a
  non-null position or a documented fallback.
- `components/ChordCorrectionDropdown` test: assert the 14 qualities and bass
  are selectable.
- A script-level consumer matrix test that every label emitted by
  `chord_vocab_170.compose_label` either round-trips or has an explicit
  documented mapping.
