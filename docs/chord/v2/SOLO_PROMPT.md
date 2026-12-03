You are joining the Harmoniq project to EXECUTE the PRETRAINING phase of the
Solo Model v2 program (Commit 33). Branch B (solo, guitar stem) is the target.
Pretraining = everything required before a real training run: evidence,
licence audit, product-level metric definition, locked eval, baselines, error
taxonomy, data acquisition, domain simulation, technique/tab/tuning prototypes,
teacher feasibility, confidence design, scoring-robustness study, and
infrastructure readiness. Output: READY_FOR_TRAINING_SOLO.md plus measured
numbers that replace placeholders in the Commit 34 (Modal training) spec.

## HARD RULES (same as Commit 27; restated)
1. COMPUTE: everything local (WSL, GTX 1050-class GPU; profile, don't assume).
   Modal only for downloading existing artifacts (modal volume get). No Modal
   prepare/eval/train. If infeasible locally, stop and ask with a time estimate.
2. NO REAL TRAINING. Allowed: overfit-one-batch sanity checks, <=10 min
   smoke tests, loader profiling, small non-parametric fits (e.g. calibration
   curves, Viterbi parameter estimation).
3. NO PRODUCTION CHANGES. Do not modify anything under backend/app/ or the
   frontend. New code goes under backend/scripts/, backend/research/solo_v2/,
   backend/tests/, docs/solo/v2/. Bugs you find: write a failing/xfail repro
   test and a report; Commit 31 (separate, owner-approved) fixes the fallback.
4. DATA HYGIENE: commercial audio never leaves this machine (not to Modal,
   git, or third parties). Features/labels only, with licence flags. No
   YouTube-crawled audio in the CLEAN track. Evaluation-only use of commercial
   audio needs owner approval.
5. NO TEST-SET SELECTION: any locked test is touched only through the access
   ledger (reuse Commit 27's ledger and licence-tag schema; do not fork them).
6. ASK, DON'T GUESS: licences, checkpoints, metric definitions, destructive
   actions. One commit per logical change; stage only files you created;
   npm run lint and backend tests green before each commit; follow
   docs/CODER.md; every script gets a co-located pytest. Long jobs run in the
   background, resumable, logged to disk.
7. HONESTY: say where evidence is thin; design the experiment that resolves
   it; never claim a gate is reachable without measurement.

## READ FIRST
1. docs/chord/v2/* (Commit 27 outputs: LICENCE_TRACKS, ledger, snapshot
   format, loader profiling, LOCAL_COMPUTE_PLAN). REUSE them.
2. AGENTS.md, PRIORITIES.md, docs/COMMIT_TEMPLATE.md, docs/CODER.md,
   docs/EVALUATION.md (W2, W3, W4), docs/KNOWN_FAILURES.md, docs/RESEARCH.md,
   docs/MODEL_PROVENANCE.md, docs/eval/REPRODUCIBILITY.md
3. backend/app/: solo_inference.py, schemas.py (SoloNote/SoloNotes), the MT3
   solo decode path and guitar-program filter (find via grep: GM programs
   24-31, part_role, leakage_risk), tab_assignment.py, anything producing
   technique tags, tablature/GP5/MusicXML builders, routers/score.py and the
   scoring modules, beat/bar_timestamps logic, structure/section detection,
   pipeline_proof.basic_pitch_predict_events, fallback.py, confidence modules
6. backend/scripts/: W2 teacher comparison scripts, W3 student, W4 tab eval,
   train_chord_170.py (shared backbone opportunities), extract_*_cqt.py
7. docs/audit/amt/w2_*, w3_*, w4_*  (check which per-track outputs are committed)

## FIRST ACTION (then STOP for approval)
Write docs/solo/v2/PRETRAIN_KICKOFF.md (<=2 pages): understanding, the 5
highest-risk assumptions, local-vs-Modal split with time/disk estimates, and
ordered plan. Draft the Commit 33 spec per docs/COMMIT_TEMPLATE.md (do not add
to PRIORITIES.md until approved). Wait for my go-ahead.

## WORKSTREAMS

### WS0 — Inventory and local feasibility
Record hardware (GPU VRAM, RAM, disk) and measure locally: Demucs htdemucs_6s
xRT (GPU/CPU), MT3 per-minute decode (CPU; JAX), YourMT3+ inference feasibility
and speed (it is PyTorch; GPU fp32 on 4 GB may not fit: measure, try chunking),
Basic Pitch, CREPE/pYIN/RMVPE speed. Inventory local vs Modal-only artifacts
(W2/W3 outputs, checkpoints, stems). Download plan for committed/Modal-only
stored teacher outputs (ask before >20 GB). Output docs/solo/v2/LOCAL_COMPUTE_PLAN.md
and add solo artifacts to the shared ARTIFACT_LEDGER.

### WS1 — Code and evidence audit (docs + repro tests only)
a) Write repro tests (xfail with explanation) confirming or refuting:
   - snapping of onsets AND offsets to quarter-beat grid; one note kept per beat
     slot; max-notes-per-beat after solo_inference on a synthetic 16th-note run
   - _merge_boundary_notes drops notes that span a 12.8 s boundary (unused
     `resolved`), and the chord-window origin of window_sec
   - tie/legato handling (LEGATO_OVERLAP_S, q_duration<=0 fallback)
   - velocity renormalisation per track
   - whether tab generation (build_gp5_from_note_events / tab_assignment) shares
     the same loss through Basic Pitch cache events
   - how the MT3 solo path post-processes (is it quantised/slotted too?)
b) Map every consumer of SoloNotes/tab output and what each needs (raw vs
   quantised time, pitch, velocity, technique tags, string/fret, confidence,
   part_role, bar_timestamps): MusicXML, GP5, skeleton filter, hardest-bar
   selection, SmartScroll, /score and the phrasing visualizer, coach prompts,
   lick library, jam. Output docs/solo/v2/DOWNSTREAM_CONTRACT_SOLO.md including
   whether a dual (raw + display-quantised) representation is required, and
   which consumers break if confidence/technique/time fields change.
c) Doc drift list (e.g., MT3 ">80% GuitarSet" claim; MT3 note confidence 0.9).
Output: docs/solo/v2/SOLO_CODE_AUDIT.md.

### WS2 — Licence audit and tagging (reuse Commit 27 matrix)
Add solo-specific items from PRIMARY sources (URL + retrieval date; "unverified"
if unreachable): YourMT3/YourMT3+ code and weights, MR-MT3, MT3 checkpoints,
Basic Pitch, CREPE, RMVPE, pYIN, GuitarSet (incl. pitch contours), Guitar-TECHS,
EGDB/EGDB-PG, IDMT-SMT-Guitar datasets 2/3, EGFxSet, SynthTab, DadaGP, GOAT,
MedleyDB, GAPS, Slakh, Neural Amp Modeler and any amp-sim/IR sets, guitar
sample libraries/soundfonts used for rendering, Demucs alternatives for guitar
separation. Classify CLEAN vs RESEARCH; flag ambiguity (weights trained on NC
data, teacher outputs on commercial audio) for counsel; do not decide. Tag all
solo data with the shared schema (license_class, performance_id, domain {di,
amp,mic,reamp,full_mix,demucs_stem,synthetic}, source, feature_version).
Output docs/solo/v2/LICENCE_TRACKS_SOLO.md.

### WS3 — What "good" means for the product  (STOP: owner decision)
Define and pre-register metrics. Propose, then wait for approval:
 - Note-level (mir_eval): onset F1 at +-50 ms and +-100 ms; onset+pitch;
   onset+pitch+offset; pitch-class (octave-tolerant) variant to separate
   octave/leakage errors from genuine errors.
 - Lead-line melody metrics (mir_eval.melody): raw pitch / chroma accuracy,
   overall accuracy, voicing recall/false-alarm, on the lead stream. Define
   "lead stream" for polyphonic ground truth (annotated role if any, else a
   documented skyline rule); validate on a few tracks by ear.
 - Product metrics: BAR-LEVEL USABILITY (fraction of bars with >=X% correct
   notes at +-100 ms and spurious-note density <= Y x truth; pick X, Y with me),
   skeleton-tab note F1 (after the production ornament filter), position
   accuracy (correct neck position within +-2 frets) and exact string/fret
   accuracy from AUDIO (end-to-end, not symbolic), hardest-bar selection
   agreement with ground truth.
 - Technique: bend event P/R and magnitude error in cents; vibrato P/R, rate
   and extent error; slide/hammer/pull P/R if labels exist.
 - Robustness: blue-note recall (out-of-key notes) so harmony filtering cannot
   hide idiomatic playing; fast-passage recall by note density bucket.
 - Confidence: note-level ECE, risk-coverage/AURC.
 - Separation: SI-SDR and leakage-attributable false-note rate on Slakh.
 - Runtime per 4-min song.
Specify cluster bootstrap by track/performance, paired bootstrap for model
comparison, minimum detectable effect for each headline given eval sizes.
Output docs/solo/v2/V2_SOLO_METRICS.md.

### WS4 — Eval sets and locked test  (STOP: owner decision)
 - DEV-TEST: define from material not yet used to select anything solo-related
   (list what W2/W3/W4 used so nothing leaks).
 - LOCKED TEST: held-out PERFORMANCES (group by performance_id across all
   perspectives/renders); GuitarSet held-out players; Guitar-TECHS held-out
   performances; EGDB(-PG) held-out tracks; owner recordings; Slakh tracks with
   GT stems (Demucs-stem domain; needs Q5 approval); and the GOLD SOLO SET
   (below). No corpus >~35%. Stratify by domain (DI/amp/mic/demucs-stem),
   clean vs distorted, acoustic vs electric, tuning/capo, note density, stem
   SDR bucket.
 - GOLD SOLO SET: 10-20 solo sections (8-32 bars) from target repertoire with
   verified note-level annotation (owner transcribes or checks), >=20% double
   checked; audio stays local (hashes + labels only). Reuse the chord gold-set
   song list if one exists. Provide annotation tooling/format.
 - Access ledger and dirty-tree refusal: reuse Commit 27's.
Output docs/solo/v2/V2_SOLO_EVAL_PROTOCOL.md + harness under backend/scripts/
(+ tests) + frozen split manifests.

### WS5 — Baselines on identical clips (local)
Score all on the same clips and metrics, input = BOTH clean source and the
Demucs-separated stem:
 a) Production path as shipped (stock MT3 + guitar-program filter + production
    post-processing + tab DP) — run locally on a stratified subset only if W2
    outputs lack coverage; report time.
 b) Raw MT3 (before production post-processing) -> quantifies post-processing loss
 c) YourMT3+ (guitar-filtered), and MR-MT3 only if cheap
 d) Basic Pitch raw, and via production solo_inference (shows the fallback loss)
 e) Monophonic f0+onset baselines: pYIN, CREPE (and RMVPE if licence permits)
    with a simple onset/segmenter
 f) A TabCNN-style GuitarSet reference number from literature (cite; do not
    reimplement) for context
Deliver: one table with CIs (windows and bar-level), per-domain, plus an ERROR
TAXONOMY on a random 200-note sample per system: octave error, leakage note,
missed fast note, merged/split notes, timing offset, bend mis-segmentation,
wrong string/fret, hallucination. DECISION OUTPUTS: (i) best engine per domain
(MT3 vs YourMT3+ vs f0-based); (ii) how much does production post-processing
cost; (iii) is the guitar stem better than the mix as input for solo; (iv) which
failure modes dominate, to focus training.
Output docs/solo/v2/V2_SOLO_BASELINES.md + audit JSON in docs/audit/amt/.

### WS6 — Separation quality and leakage benchmark
With Slakh ground-truth stems (ask Q5 for the download; subset acceptable):
SI-SDR and leakage notes for htdemucs_6s guitar stems; compare alternatives
that exist locally (htdemucs_ft, other guitar-capable separators; check
licences); measure how stem quality predicts transcription F1 (so confidence
can use it). Replace the leakage_risk proxy with a measured, calibratable
signal; design only, no app changes. Also quantify two-guitar (rhythm+lead)
mixes: does the stem contain both, and what does the lead extractor pick?
Output docs/solo/v2/V2_SOLO_SEPARATION.md.

### WS7 — Data acquisition and curation
Priority: (1) owner recording protocol (below), (2) Guitar-TECHS all
perspectives (align offsets <=100 ms; shared with chord), (3) EGDB-PG subset
(shared with chord), (4) IDMT datasets 2/3 (technique/monophonic; usable for
SOLO, they were excluded for chord), (5) EGFxSet (timbre augmentation),
(6) MedleyDB (melody f0 + guitar multitracks; eval/research track), (7) GAPS
only if relevant. SynthTab/DadaGP: licence check + render feasibility only, no
download. GOAT: access-request text for the owner. Check disk and licences
before downloads; resumable; sha256.
- OWNER RECORDING PROTOCOL: write a script sheet (single notes across the neck;
  bends 1/2 and 1 step with pre-bend, release, unison bend; vibrato wide/narrow;
  slides; hammer-on/pull-off; double stops; licks in Mayer/Emmanuel/White
  styles; clean/crunch/high-gain; standard, Drop D, half-step down, capo 2/3/5),
  simultaneous DI + amp + room mic, sample rate/format, naming, metadata JSON,
  and a labelling workflow (pYIN/CREPE on DI + onset segmentation + review UI or
  script). Estimate hours and what labels it yields (note, string/fret if
  recorded with a hex pickup else position-level, f0 contour, technique).
- REAMP PIPELINE: process DI audio through amp sims/IR (licences!) to create
  distorted variants with identical labels; verify the variants lower a
  baseline's F1 the way real distorted guitars do (domain validity check).
- Label audit: GuitarSet/Guitar-TECHS/EGDB labels vs f0 tracker and
  YourMT3+ agreement; ranked review queue; do not silently relabel.
Output docs/solo/v2/V2_SOLO_DATA.md + dataset cards.

### WS8 — Technique detection prototype (f0-contour)
Build a deterministic detector on f0 contours (CREPE/pYIN/RMVPE on the stem and
on DI): bend (peak cents over note, pre-bend, release, shape), vibrato (rate
4-8 Hz, extent in cents), slide (continuous glide between note centres).
Evaluate on GuitarSet contours (per-string), IDMT d2 labels, owner recordings;
evaluate again on Demucs stems and room mic to find where it breaks. Report P/R
and magnitude errors; define a minimal taxonomy to match what coaching and
/score actually use (bend_pitch_error_cents, vibrato). Output
docs/solo/v2/V2_SOLO_TECHNIQUE.md + backend/research/solo_v2/technique/.

### WS9 — Tuning, capo, string/fret
- Per-song tuning estimation: global cents offset (librosa.estimate_tuning and
  an alternative), detect half-step-down/Drop D/other from audio (open-string
  energy, bass-note statistics, key-vs-chord-shape consistency); capo
  estimation feasibility. Evaluate on owner recordings (known tuning) and any
  tuned datasets; report accuracy and failure cases.
- Audio->tab end-to-end evaluation: compare production DP (W4) vs DP plus
  position priors (key/position from chord branch, previous-phrase position,
  bend/slide-aware costs) on GuitarSet (hex ground truth) and Guitar-TECHS.
  Report exact string/fret and +-2-fret position accuracy from audio-derived
  notes (not MIDI), plus playability. Decide whether the learned
  Fretting-Transformer (DadaGP) is justified; cost it, don't train it.
Output docs/solo/v2/V2_SOLO_TAB.md.

### WS10 — Lead-line tracking and harmony-aware filtering
- Lead extraction: replace "max amplitude per beat slot" with a melody tracker
  (salience + Viterbi over pitch, voicing, double-stop handling); compare on
  GuitarSet solo and MedleyDB; separate lead from rhythm guitar where the stem
  has both.
- Harmony prior: use the chord timeline and key as a SOFT prior to suppress
  low-confidence hallucinated notes. First test with GROUND-TRUTH chords to
  upper-bound the gain, then with predicted chords. HARD CONSTRAINT: report
  blue-note and chromatic-note recall; reject any filter that drops idiomatic
  out-of-key notes with confidence above a floor.
Output docs/solo/v2/V2_SOLO_LEAD_HARMONY.md.

### WS11 — Timing representation
Study raw vs quantised representation: store raw onset/offset (sec) and
display-quantised ticks separately; triplet/swing-aware grid selection
(shuffle/blues); effect of tempo-map drift on bar_timestamps; effect on /score
timing deltas (rushing_score, note_duration_deltas). Quantify what the current
snap does to scoring accuracy using GuitarSet ground-truth timings. Output a
representation proposal in V2_SOLO_TIMING.md (schema changes are Commit 35).

### WS12 — Note-level confidence
Design and fit (non-parametric/logistic only) a per-note confidence from:
YourMT3+ token/frame probabilities, MT3 agreement, Basic Pitch amplitude,
f0-tracker agreement, onset strength, stem SI-SDR proxy, note density,
harmony-fit (soft). Use a CALIBRATION split. Report note-level ECE, risk-
coverage, AURC; propose "approximate bar" flags and gating thresholds for tab
fidelity and coaching hedges. Replace the 0.9 placeholder in the plan.
Output docs/solo/v2/V2_SOLO_CONFIDENCE.md + script/tests.

### WS13 — Scoring robustness study (offline, no app changes)
Document exactly how /score uses the tab and bar_timestamps. Simulate
transcription errors at measured rates (from WS5) by perturbing reference tabs,
and measure the effect on pitch_accuracy, phrasing_score, rushing_score,
note_duration_deltas, bend error. Prototype STEM-REFERENCED scoring
(DTW on f0/chroma between user take and the guitar stem) and compare error
sensitivity. Recommend which scores should use tab, stem, or both, and when
to abstain (confidence). Output docs/solo/v2/V2_SOLO_SCORING.md.

### WS14 — Teacher, student and shared backbone
- Teacher pilot (50-100 stems, mixed domains): YourMT3+ (and MT3) guitar-filtered
  outputs, filtered by agreement with Basic Pitch and an f0 tracker; measure
  PRECISION of retained notes against clips with ground truth and YIELD.
- Student design candidates (cost, don't train): (A) fine-tune YourMT3+ on
  guitar-only data with guitar-program decoding; (B) non-autoregressive
  framewise guitar model on CQT with heads: onset, frame, offset, string
  activity (6 x fret classes), and f0-contour/bend head, optionally sharing the
  chord model's backbone (check Commit 27 outputs; define how a shared CQT/
  backbone would be trained multi-task); (C) distill A into B on filtered
  pseudo-labels. Define target tensors and loss weights; list framework
  implications (YourMT3+ is PyTorch, chord stack is TensorFlow; never install
  torch into the TF Modal image).
- Unlabeled-audio sources: licence-clean candidates, estimated hours.
Output docs/solo/v2/V2_SOLO_TEACHER_STUDENT.md.

### WS15 — Training infrastructure readiness
Measure local examples/s and memory for candidate architectures; extrapolate
GPU-hours; profiling procedure to choose Modal GPU class; checkpointing,
determinism, experiment registry (shared with chord); smoke test of any new
training entrypoint (overfit-one-batch only). Cost table replacing the
placeholder S in the Commit 34 spec. List (do not delete) obsolete Modal
artifacts. Output docs/solo/v2/V2_SOLO_TRAIN_INFRA_READINESS.md.

### WS16 — READY_FOR_TRAINING_SOLO gate
Checklist with PASS/FAIL + evidence:
 [ ] repro tests for fallback bugs written; findings accepted (Commit 31 input)
 [ ] licence matrix + tags + clean-only loader tested
 [ ] metrics, locked test, gold set, ledger approved and frozen
 [ ] baselines + error taxonomy complete with CIs (incl. post-processing loss)
 [ ] separation/leakage benchmark done (or explicitly waived)
 [ ] data additions ingested and audited; owner recording protocol executed
     (or a dated plan) and reamp variants validated
 [ ] technique detector and tuning estimator prototypes measured
 [ ] tab, lead-line and harmony-prior studies measured (blue-note recall safe)
 [ ] timing representation proposal; scoring robustness study done
 [ ] note confidence procedure defined and fitted on calibration split
 [ ] teacher pilot precision/yield measured; student candidates costed
 [ ] cost model measured; Modal budget proposed
 [ ] Commit 34 spec updated with measured numbers and submitted for approval

## ORDER AND STOP POINTS
P0: WS0, WS1, WS2 -> kickoff doc -> STOP
P1: WS3, WS4 -> STOP (owner approves metrics, locked test, gold set)
P2: WS5, WS6, WS7 (long local jobs in background)
P3: WS8, WS9, WS10, WS11, WS12
P4: WS13, WS14, WS15, WS16
Report at each phase end: what ran, wall-clock, disk, surprises.

## QUESTIONS (prioritised)
S1 Do coaching and scoring matter more on lead lines or rhythm parts, and is
   the "solo" section a priority over the whole song?
S2 Hours available for owner recordings and gold-solo annotation? Gear: audio
   interface, hex pickup, amp, mic? Tunings/capo to cover?
S3 Commercial intent for weights (shared with chord Q1); is YourMT3+ licence
   acceptable once verified?
S4 What bar-level usability thresholds feel right (how many wrong notes in a
   bar before the tab is not worth practising)?
S5 Approve Slakh/EGDB-PG/MedleyDB downloads (sizes) and GOAT access request?
S6 Local specs and whether overnight jobs are OK.
S7 Should the displayed tab prefer completeness (show everything) or precision
   (show only confident notes) when confidence is low?
S8 Amp sim/IR choice for reamping (licence-clean options only)?