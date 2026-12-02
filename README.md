# Harmoniq — AMT Research & Demo App

> **Automatic Music Transcription (AMT)** pipeline with a working demo app.
> MT3-primary transcription with confidence-gated CRNN + chroma fallback.
> Two-branch architecture: chords from full-mix, solo from guitar stem.

---

## Screenshots

<p align="center">
  <img src="docs/screenshots/home.png" alt="Harmoniq home screen with today's practice suggestion" width="820" />
</p>

| Study | Play |
|:---:|:---:|
| <img src="docs/screenshots/study.png" alt="Study screen with fretboard, chord diagram, and chords" width="410" /> | <img src="docs/screenshots/play.png" alt="Play screen with microphone capture and pitch scoring" width="410" /> |

| Scale Explorer | Progress |
|:---:|:---:|
| <img src="docs/screenshots/scale-explorer.png" alt="Scale Explorer with a CAGED fretboard position" width="410" /> | <img src="docs/screenshots/progress.png" alt="Progress screen with mentor guidance and coach summary" width="410" /> |

*Captured from the Expo web build using the offline demo lesson. See [`docs/screenshots/README.md`](docs/screenshots/README.md) for the regeneration command.*

---

## Research Abstract

Harmoniq is an open-source reference implementation of a four-tier AMT pipeline
for guitar transcription. It uses **MT3** (Music Transcription Transformer, ICLR 2022)
as the primary transcriber, with a **CRNN** fallback (quality-gated at >80% no-chord
predictions) and **chroma template matching** as the last resort.

**Architecture:** two-branch routing — chord extraction from the full mix
(instrument-agnostic) and solo transcription from the isolated guitar stem
(instrument-specific). Each branch reports per-note and per-chord confidence,
enabling honest uncertainty display rather than silent failure.

**Status:** Feature-complete demo (iOS, Android, Web) with a measured AMT research baseline. The product surface through the technical-debt paydown is implemented; the production transcription pipeline is MT3-primary with confidence-gated CRNN + chroma fallbacks. **Current focus: improving the CRNN chord model** — training, evaluation, and on-device distillation run on [Modal](https://modal.com) cloud GPUs (`backend/scripts/*_modal.py`) so the CRNN can replace the MT3 fallback path and power real-time Live Mic Mode. **Commit 1 — Harmoniq AMT Research Program** is complete (W0–W6; W5 chord-confidence ECE 0.7281 on 526 tracks, calibrated gate not release-ready). **Commit 26 — Part 3 blog post** remains deferred. See [`PRIORITIES.md`](PRIORITIES.md) for the roadmap, [`docs/EVALUATION.md`](docs/EVALUATION.md) for measured results, and [`docs/KNOWN_FAILURES.md`](docs/KNOWN_FAILURES.md) for limitations.

**Quick start:**

```bash
# Backend (requires Python 3.11+, ffmpeg)
cd backend
pip install -e ".[mt3]"
python scripts/download_mt3_checkpoint.py   # downloads ~600MB checkpoint
uvicorn app.main:app --reload --port 8000

# Analyze a song (upload WAV or YouTube URL)
curl -X POST http://localhost:8000/analyze -F "file=@song.wav"
# Poll for result:
curl http://localhost:8000/analyze/{job_id}
# Returns LessonJSON with chord_timeline + solo_notes + per-section confidence

# Frontend (separate terminal)
npm install && npx expo start --web
```

_Last verified: 2026-12-02 — `npm run lint` (0 errors) and `npm run test` on the current tree; the backend suite was last verified in Commit 22 (2026-12-01). The pipeline requires Python 3.11+ and ffmpeg._

**Docker Compose (API + Celery worker + Postgres + Redis):**

```bash
docker compose build
docker compose up -d
curl http://localhost:8000/health
docker compose down        # add -v to also remove the Postgres volume
```

The stack builds the single `backend/Dockerfile`. A one-shot `migrate` service runs `alembic upgrade head` before the `api` and `worker` start; the API container no longer migrates on startup. The Celery `worker` is required for staging/production; `HARMONIQ_SKIP_CELERY=1` thread mode is local/dev/test only and makes `/health` report `job_runtime=thread` with a degraded status. Set `HARMONIQ_IMAGE` to pull a published image. See [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) for image publishing, promotion, health gates, job runtime, and rollback.

**Related docs:** [`docs/RESEARCH.md`](docs/RESEARCH.md) |
[`docs/KNOWN_FAILURES.md`](docs/KNOWN_FAILURES.md) |
[`docs/EVALUATION.md`](docs/EVALUATION.md) |
[`docs/eval/REPRODUCIBILITY.md`](docs/eval/REPRODUCIBILITY.md) |
[`PRIORITIES.md`](PRIORITIES.md) |
[`docs/COMMIT_TEMPLATE.md`](docs/COMMIT_TEMPLATE.md) |
[`priorities-archive.md`](priorities-archive.md)

---

## Product Vision: What You Are Building

Build **Harmoniq**, a React Native **+ Web** app (iOS + Android + browser) for a specific type of guitar player: someone who can already play lead lines and rhythm but cannot yet solo expressively. The app's core promise is: *pick up your guitar, open the app, and play something that sounds musical within 20 minutes — no schedule required, no levels to grind.*

Harmoniq is not a Yousician clone. It does not reward grinding or streaks. It does not have a rigid lesson curriculum. It is an **AI-powered practice companion** that listens to you, understands where you actually are today, and hands you one high-value thing to work on — built around a real song you care about.

The target player: intermediate guitarist drawn to John Mayer, Tommy Emmanuel, and Jack White. Not a speed player. Wants to play expressively with few, well-chosen notes. Has tried apps like Yousician and felt no improvement because the feedback is robotic ("wrong note") rather than musical ("you're rushing the end of every phrase").

---

## Visual Direction

**Warm, analog, handcrafted.** The app should feel like a well-worn guitar workshop — wood grain textures, amber and cream tones, slightly imperfect edges, warm lighting. Think: a beautifully aged Les Paul in a room with good lamps. Nothing sterile. Nothing neon. Nothing that looks like a SaaS dashboard.

**Color palette** (single source of truth: [`src/constants/colors.ts`](src/constants/colors.ts)):
- Background: deepest walnut `#1b120e` to surface `#2a1c15`
- Surface cards: `#3a271b`
- Primary accent: brass `#dba25e`
- Secondary accent: warm amber `#E8B86D`
- Text primary: cream `#f3e7d6`
- Text secondary: muted brown `#b39a86`
- Danger/miss: terracotta `#C17B5F`
- Success/hit: sage `#7A9B6D`

**Typography:**
- Display / headings: `Playfair Display` (serif, evocative of music notation and vintage print)
- Body / UI labels: `DM Sans` (clean but warm, not cold like Inter)
- Monospace / note names / tab display: `JetBrains Mono`

**Texture:** Apply a subtle paper/grain overlay across all backgrounds using a low-opacity noise SVG or PNG. Cards should have slight inner shadows and soft borders, not sharp drop shadows.

**Animations:** Slow, intentional. Waveforms pulse gently. Transitions use `react-native-reanimated` with shared spring/timing presets. Nothing bouncy or gamified. The feel is "jazz club lighting," not "mobile game."

**Icons:** `lucide-react-native` (warm, slightly rounded, consistent across native and web). Custom SVG illustrations for key moments (placement session complete, lick saved, etc.).

---

## Tech Stack

### Engineering roadmap

Implementation order, phase groupings, and acceptance criteria live in **`PRIORITIES.md`**. All planned product and technical-debt commits are complete; the active work is **CRNN chord-model improvement** (training and evaluation on Modal), followed by shipping the improved model as the on-device/Mic-Mode path. **Commit 26 — Part 3 blog post** stays deferred. Completed phases and superseded specs live in [`priorities-archive.md`](priorities-archive.md); new specs follow [`docs/COMMIT_TEMPLATE.md`](docs/COMMIT_TEMPLATE.md).

**Cold start / release:** [docs/E2E_DEMO.md](docs/E2E_DEMO.md) walks a new machine from backend + app env through a full session and includes a v1 go/no-go checklist.

### Frontend
- **Framework:**
  - React Native (Expo SDK 58, React Native 0.88) for iOS + Android; a development/release build is required for native modules (mic, pitch detector), not Expo Go
  - **React Native Web (Expo Web)** for browser support (v1)
- **State management:** Zustand (shared across platforms)
- **Navigation:** Expo Router (file-based routing, works on web and native)
- **Tab rendering:**
  - **Mobile:** AlphaTab via `<WebView>` harness — local HTML at `assets/alphatab-harness/index.html`, tab data as JSON via `window.postMessage`. Palette: background `#2B1D0E`, note heads `#F0DEB4`. Do not build a custom renderer.
  - **Web:** AlphaTab rendered directly in the DOM (no WebView). Shared `types/tabMessage.ts` contract for both.
- **Waveform / pitch display:** Custom animated bars component (`WaveformVisualizer`) using React Native `View` + `react-native-reanimated`; `PitchIndicator` using `react-native-reanimated` shared values. `react-native-svg` for the skill graph radar chart.
- **Gradients:** `expo-linear-gradient` (`WoodGradient` wrapper component). All screen backgrounds use this — not CSS gradients.
- **Icons:** `lucide-react-native` (native + web). Lucide is used in lieu of Phosphor — official RN package, consistent with DESIGN_SYSTEM component specs.
- **Animations:** `react-native-reanimated` v4 in place of `framer-motion` (web-only). Reanimated works across iOS, Android, and Expo Web.
- **Interaction feedback:** `expo-haptics` for impact / selection haptics on every `AnimatedPressable`. Calls are silent no-ops on web and simulator — no platform guards needed. `react-native-gesture-handler` required as a peer dependency of Reanimated and Expo Router.
- **Toast / notifications:** `react-native-toast-message` with a wood-themed config (`ToastConfig.tsx`). Use `toast.success()` / `toast.error()` helpers throughout.
- **Audio playback:** `expo-audio` for stem playback, loop, and rate control. **Web:** Web Audio API via Expo Web. Support: rate 50–100%, pitch correction (degrade gracefully on web), looping, per-stem mute via parallel `AudioPlayer` instances (native) or `GainNode` graph (web).
- **Mic / real-time pitch:**
  - **Mobile:** [`react-native-audio-api`](https://docs.swmansion.com/react-native-audio-api/) with `AudioRecorder.onAudioReady` (PCM float buffers over JSI). The default path runs the same autocorrelation estimator as web on small chunks on the JS thread — not a generic `AudioWorklet` worker and not the `pitchy` package. Set `EXPO_PUBLIC_HARMONIQ_PITCH_JSI=1` to route native pitch through the bundled C++/JSI YIN detector (`modules/pitch-detector`) instead. Both require a **development build** or release build with native modules (not Expo Go). The Expo config plugin in `app.config.ts` adds iOS microphone usage text and Android `RECORD_AUDIO`.
  - **Web:** `getUserMedia` + `AudioWorklet`. Shared `usePitchStream()` hook; Metro resolves `usePitchStream.native` / `usePitchStream.web`, with a `usePitchStream.ts` stub for TypeScript only.
  - On-device only — no network calls during play.
  - **Web testing note:** browser mic capture requires **HTTPS** (or `http://localhost`). On non-localhost HTTP origins, `getUserMedia` is blocked.
  - **Permissions:** iOS prompts once for mic access (copy from plugin string). Android requests `RECORD_AUDIO` at runtime via the audio API. If the user denies, the design-preview dev surface surfaces `MIC_PERMISSION_DENIED` with retry (web: unblock in site settings; native: enable in system settings).
  - **Background:** Continuous capture while the app is backgrounded is **not** configured in this repo (would need iOS `audio` background mode, Android foreground service + extra manifest entries per the audio-api docs). The practice flow targets foreground use.
- **File handling (web):** Drag-and-drop via `AudioDropzone.web.tsx`, file picker, IndexedDB storage.

### Backend (Python FastAPI)
Runs locally during development and in Docker/Compose for the full stack. Heavy research jobs — CRNN chord-model training/evaluation, teacher comparison, calibration, and jam backing generation — run on **[Modal](https://modal.com)** (`backend/scripts/*_modal.py`). Modal is the default cloud GPU path.

**Endpoints:**
- `POST /analyze` — accepts `{ url: string }` (YouTube) or multipart audio file. Returns `{ job_id }` immediately. Processing is async.
- `GET /analyze/{job_id}` — polling endpoint. Returns `{ status: "processing" | "complete" | "failed", result: LessonJSON | null, error: string | null }`
- `GET /tabs/search?q=` — stub tab catalog for UI integration (`HARMONIQ_TAB_CATALOG`: `stub` default, or `none` for empty results). `GET /tabs/{id}/gp5` returns **501** until a licensed catalog API is wired.
- `POST /score` — accepts recorded PCM buffer + target section metadata. Returns `ScoreResult`
- `POST /jam-score` — accepts a jam session recording buffer. Returns `JamResult`
- `POST /jam/backing` — synchronous jam-bed generation (provider chain: ACE-Step → Lyria → MRT2 → bundled).
- `POST /jam/backing/jobs` / `GET /jam/backing/jobs/{job_id}` — async generation used by Jam's instant-loop hot-swap.

**Audio ML pipeline (Python, executed in sequence per analysis job):**
1. `yt-dlp --extract-audio --audio-format wav --audio-quality 0` → `song.wav` (44.1kHz mono). For uploaded files, accept WAV/MP3/M4A and normalize via `ffmpeg -ar 44100 -ac 1`.
2. `demucs --model htdemucs_6s --out ./stems song.wav` → 6 dedicated WAV stems: guitar, bass, drums, vocals, piano, other. The `htdemucs_6s` checkpoint is critical — it separates guitar as its own stem rather than burying it in "other." Do not use the default 4-stem model.
3. `librosa.load(guitar_stem)` → key string (e.g., "G major"), tempo float (BPM), beat grid (array of timestamps in seconds), structure segments array (intro / verse / chorus / solo / bridge / outro, detected via onset strength + RMS energy segmentation).
4. `whisper.transcribe(vocals_stem, word_timestamps=True)` (base model, runs locally) → lyrics with word-level timestamps. Map each word timestamp to the nearest beat in the beat grid.
5. **Branch A — Chord extraction (instrument-agnostic).** Input = full mix or harmonic-bed submix (bass + piano + other + guitar, drums removed) — never the guitar stem alone. MT3 (or an instrument-agnostic pitch model like Basic Pitch at "Flat" granularity) collapses all pitched, non-drum content into an aggregate pitch/chroma representation. The model does not care which instrument is sounding a note, only that it is sounding. Chroma/pitch-class aggregation → template matching against `CHORD_INTERVALS` (Jaccard score, >0.66 coverage threshold) → 25-class MIREX or 277-class chord labels. Per-chord confidence reflects chroma clarity + template match quality, decoupled from guitar-stem separation quality. (Two-branch chord/solo split; see § Lead sheet roadmap for rationale.)
6. **Branch B — Guitar solo extraction (guitar-only).** A **separate MT3 pass runs on the Demucs guitar stem** (chords use the chord mix). Solo decoding keeps only GM guitar programs (24–31); piano and vocal programs are filtered, and the vocals stem is never used as a solo fallback. Output: monophonic melodic line with beat-grid quantization, tie detection → `SoloNotes` with per-note confidence, technique tags (bends, vibrato, grace notes), string/fret positions, and per-note `part_role`. MR-MT3 memory retention / prior-token sampling / token shuffling are research track items (W2/W3), **not** in the production path; per-section `leakage_risk` is currently an instrument-confusion proxy, not a measured note-level leakage signal.
7. **Aggregation** — chord timeline from Branch A and solo notes from Branch B are assembled into a single `LessonJSON` with `chord_source: "full_mix" | "harmonic_bed"` at the top level, per-note positions/roles, and per-section `transcription_confidence` (plus the instrument-confusion proxy currently exposed as `leakage_risk`).
8. **Fallback chain**: if Branch A (MT3) is unavailable or confidence < 0.7 (or below the opt-in `HARMONIQ_CONFIDENCE_GATE` chord-confidence floor), fall back to CRNN TFLite model (`chord_inference.py`) for chords running on the full mix, and if Branch B (MT3) is unavailable, fall back to Basic Pitch (`solo_inference.py`) on the guitar stem. Two quality gates bypass the CRNN result: `_neural_model_too_noisy()` when >80% of frames predict N (no-chord), and `_neural_model_too_uncertain()` when mean top-class confidence is below 0.20 (near-uniform output). Both fall through to chroma template matching. Key estimation uses normalized Krumhansl-Schmuckler correlation (`app/key_detection.py`); the Viterbi matrix applies a self-transition persistence prior and sub-beat penalties on chord changes. Basic Pitch results are cached by audio path and canonicalized model key to avoid duplicate inference between solo extraction and tab generation.
9. Skeleton tab generation: from solo notes, filter ornaments — grace notes, bends shorter than 50ms, and hammer-ons/pull-offs faster than a 16th note at the song's BPM. Remaining events → `.gp5` file.
10. Alternate position generation *(only if confidence is high)*: given key and detected primary position, compute alternate fingering map (e.g., position 2 → position 4) → second `.gp5` file.
11. `bar_timestamps` array: use beat grid and time signature to compute one timestamp per bar (e.g., 4/4 at 72 BPM → one bar every 3.33 seconds). This drives SmartScroll.
12. Claude API call: generate `coach_note` and `coach_explanation` strings for each solo/lead section.
13. Return `LessonJSON` with `transcription_source` indicating which pipeline tier produced the result for each branch (`chord_tier` + `solo_tier`).

**Pipeline reliability:** Every derived output includes confidence: `key_confidence`, `tempo_confidence`, `transcription_confidence`, `section_confidence` (per section where applicable). If transcription confidence is low: mark tab as approximate, disable alternate positions, default to skeleton tab. Users can ignore or override incorrect analysis.

**Caching:** Cache analysis results by audio hash and pipeline version.

**Source handling:** YouTube is convenience input only. Always support audio upload and a fallback path if extraction fails. **Metadata:** before download, the worker uses `yt-dlp`’s Python API (`extract_info` / `skip_download`) to populate `song_title` and `artist` when available; uploads default to **Uploaded track** / **Unknown artist** until the client edits on the Add Song screen.

**Tab catalog:** The bundled implementation is a **stub** for development. Do not scrape third-party tab sites without a proper license; swap `app/tab_catalog/provider.py` for a partner API when available.

**AI Coach:** Anthropic Claude API (`claude-sonnet-4-20250514`). Used for lesson copy generation, session review feedback, study step explanations, and jam session summaries. System prompt design is specified in the AI Coach section below.

### Database
- **Mobile:** SQLite (`expo-sqlite`) — local-first, no account required for v1.
- **Web:** IndexedDB (wrapped to match the SQLite interface where practical for shared app code).

```sql
CREATE TABLE skill_nodes (
  id TEXT PRIMARY KEY,                -- e.g. "bend_accuracy"
  label TEXT,
  score REAL DEFAULT 0.0,             -- 0.0–1.0, moves slowly via weighted average
  sessions_count INTEGER DEFAULT 0,
  last_session_date TEXT,
  easiness_factor REAL DEFAULT 2.5,   -- SM-2
  interval_days INTEGER DEFAULT 1,    -- SM-2
  next_review_date TEXT               -- ISO date string; home screen suggestion uses this
);

CREATE TABLE sessions (
  id TEXT PRIMARY KEY,
  song_title TEXT,
  artist TEXT,
  section_label TEXT,
  date TEXT,
  coach_review TEXT,
  pitch_accuracy REAL,
  phrasing_score REAL,
  nodes_targeted TEXT                 -- JSON array of skill node IDs
);

CREATE TABLE licks (
  id TEXT PRIMARY KEY,
  song_title TEXT,
  artist TEXT,
  key TEXT,
  scale TEXT,
  position TEXT,
  tab_gp5_base64 TEXT,
  audio_segment_path TEXT,            -- local file path to isolated guitar clip
  coach_oneliner TEXT,
  technique_tags TEXT,                -- JSON array
  user_annotations TEXT,              -- JSON array of { bar, text }
  date_saved TEXT
);

CREATE TABLE jam_snapshots (
  id TEXT PRIMARY KEY,
  date TEXT,
  duration_seconds INTEGER,
  scale_position_map TEXT,            -- JSON: { "Am pent pos1": 0.6, ... }
  recurring_gestures TEXT,            -- JSON array of gesture description strings
  coach_summary TEXT
);
```

**Spaced repetition (SM-2 in TypeScript, ~80 lines):** After each session, update targeted skill node fields: `easiness_factor`, `interval_days`, `next_review_date`. The home screen suggestion is always the node whose `next_review_date` is earliest (or today). Skill node scores update via weighted moving average: `new_score = (old_score × 0.8) + (session_score × 0.2)`. Nodes move slowly by design — a single great session adds ~4% to a node.

---

## App Structure & Screens

### 1. Onboarding — Placement Session

*Runs once on first launch. ~5 minutes. Cannot be skipped — the app needs a baseline to give useful suggestions. Make it feel like tuning up, not a test.*

**Welcome screen:** App name + tagline — *"Practice less. Sound more like yourself."* Single CTA: "Let's hear you play." No feature list, no screenshots.

**Mic permission:** Requested before the first phrase. If denied: a warm explanation screen ("Harmoniq needs to hear you play — here's how to enable mic access in Settings") with a deep-link button to iOS/Android Settings. Do not proceed until granted.

**3 placement phrases:** Each displayed as a mini AlphaTab snippet + audio playback of the target phrase. Tap "Play along" to activate mic. The phrase loops twice; the user plays both times; the better take is scored.
- Phrase 1: A 4-note pentatonic run in A minor position 1, no ornaments. Tests pitch accuracy and basic position comfort.
- Phrase 2: A single bent note on the B string, held for 2 full beats, then released. Tests bend accuracy, hold duration, and release control.
- Phrase 3: A 4-bar lead phrase with deliberate space — two notes, rest, two more notes. Tests phrasing: does the user rush the rests? Cut notes short?

**Processing screen:** Warm pulsing animation. Text: *"Listening to how you play..."*

**Results screen:** 5 skill nodes as a simple radial diagram. Each node gets one plain-English sentence from Claude. Not scores. Not percentages. Examples:
- *"Your bends are close — you're landing the pitch but releasing too early."*
- *"You've got the notes. Your phrasing just needs to breathe more."*
- *"Solid position comfort. Let's start building vocabulary beyond position 1."*

**Cold start song prompt:** "What's a song you've always wanted to solo over?" → YouTube URL input. This becomes Session 1. If skipped, the app currently shows empty-library states with an "Add a song" CTA (a built-in "Gravity" starter song is product-spec intent, not yet implemented).

---

### 2. Home Screen

*The screen you see every time you open the app. No streak counter. No guilt.*

**Top greeting:** One quiet, contextual line — not "Welcome back!" Examples:
- "Been a few days. No pressure — let's just play something." (last session > 5 days ago)
- "You've been working on bends. There's one more thing worth trying." (last session was yesterday)
- "First time here. Let's find out what you sound like." (right after onboarding)

**Suggested session card** (amber-accented, prominent): Driven by SM-2 — surfaces the skill node with the earliest `next_review_date`, tied to a song already in the library.
> *"Your bends are the thing to work on today. Let's use the solo from Gravity — 32 bars, G major pentatonic, position 2. Should take about 15 minutes."*
> `[Start Session]`

**Cold start (no session history yet):** Card reads: *"You haven't practiced a specific song yet. Add one below and we'll build your first session around it."* Start Session replaced by Add Song.

**Secondary options:**
- Work on a song → song picker
- Drill a technique → technique menu
- Add a new song → URL/upload input
- Jam Mode → passive listening screen

**Bottom nav:** Home | Library | Progress | Jam | Discover | Settings

---

### 3. Session Screen — The Core Loop

*A horizontal 5-dot step indicator at the top. Current dot filled amber.*

---

**Step 1 — Listen**

Isolated guitar stem plays at full speed. Gently pulsing waveform. Key, scale, and one coach note below.

**Section chips:** Intro / Verse / Solo / etc. — quick navigation by detected structure.

**Controls:** Play/Pause · Loop toggle · Speed slider (50%–100%) · Section jump markers

**Optional smart metronome:** Synced to the beat grid; follows tempo dynamically when the track’s tempo is known.

**Track mixer strip:** Pill-shaped toggles: `Guitar` `Bass` `Drums` `Vocals`. Independently mutable. Default: Guitar only. User can customize.

**Coach note:** One sentence auto-generated by Claude during analysis. Example: *"Mayer sits on the root note for a full beat before moving — that pause builds tension before the phrase resolves."*

---

**Step 2 — Study**

AlphaTab tab for the section rendered via WebView, styled to app palette.

**Full / Skeleton toggle:** Default to Skeleton on first view. Skeleton strips ornaments to the melodic core. Teaches the phrase's skeleton before adding expression.

**Scale overlay diagram:** 6-string fretboard (5 frets), root in amber, scale tones in cream, current position shown. "Alt position" link redraws both diagram and tab for the alternate position.

**Capo suggestion:** Based on key and position, suggest a capo placement when it keeps the phrase in a comfortable open or familiar shape.

**Lyrics timeline overlay:** A beat-aligned word strip above the tab for songs with vocals. Shows why guitar phrases land where they do — guitar phrasing in Mayer's playing mirrors the vocal. Toggle on/off.

**Personal annotations:** Long-press any bar → text input → saves as sticky note above that bar. User notes in cream. Claude auto-annotations in amber. Persist in SQLite with the lick record.

**Coach explanation:** 2–3 sentences from Claude on *why* this phrase sounds good musically — not technique instructions, musical reasoning.

---

**Step 3 — Slow & Loop**

Same playback controls, defaulting to 65% speed with pitch correction (`shouldCorrectPitch: true`).

**SmartScroll (timestamp-based):** The AlphaTab WebView scrolls to match the current playback position. Implementation: map the player's current time from `expo-audio`'s status updates to the current bar index via binary search on the `bar_timestamps` array from the LessonJSON. Send `postMessage({ type: 'scrollToBar', barIndex: N })` to the WebView. AlphaTab scrolls smoothly. This is timestamp sync — reliable and straightforward to implement for v1. If measured drift exceeds 100ms, resync to the nearest bar.

The hardest bar (highest note density + ornament count from analysis) is pre-highlighted in amber and auto-looped on entry. User can change it.

---

**Step 4 — Play**

Mic activates. Track mixer defaults to Bass + Drums (guitar muted). Tab visible with SmartScroll active.

**Web:** Clear copy for the browser mic permission prompt; recommend headphones to reduce bleed and feedback.

**Real-time pitch indicator:** A small floating amber dot on a simplified pitch ladder (one octave, note names labeled). Tracks user's detected pitch in real time against target.
- Amber: within 50 cents of target
- Sage: within 15 cents (locked in)
- Terracotta: more than 50 cents off

SmartScroll advances from session start timestamp. Pauses if user stops for 2+ seconds.

**Session ends** when user taps "Done" or 5 seconds of silence is detected after the section's expected end. Recording buffer → `POST /score`.

---

**Step 5 — Review**

Not a score. A 3–4 sentence Claude coach paragraph: one observation, one actionable suggestion, one specific encouragement (or none if the session was rough — never generic praise).

**Phrasing visualizer:** User's recording waveform (terracotta) overlaid on the original guitar stem (cream), both anchored to vertical beat-grid lines. Visible at a glance: where you rushed, where you cut a note short. This is the single most powerful teaching tool in the app. Show it on every review.

**MIDI export:** Small "Export MIDI" link below the comparison. The banked GP5 tab for the practiced section is converted server-side to MIDI (`POST /export` → `gp5_bytes_to_midi`), so the piano roll mirrors the displayed tab rather than a separate Basic Pitch pass. Drop into GarageBand, slow to 40%, see every note as a piano roll. Zero extra build cost.

**Bottom actions:** `Save a Lick` · `Do it again` · `Next session →`

---

### 4. Lick Library

Scrollable personal library of saved phrases. Each lick card:
- Song title + artist
- Mini AlphaTab snippet (WebView, same approach)
- Playback button → isolated guitar audio clip
- Key, scale, position label
- Technique tags as pill badges
- Claude-generated one-liner
- Personal annotations
- `Drill this` → mini-session on just this lick
- `Transpose` key selector → tab redraws in new position (retranscoded from MIDI data)

Filter bar: by technique, by scale type, by song.

---

### 5. Progress Screen

No gamification. No XP. No level badges.

**Skill graph:** Radial diagram, 5–7 nodes. Tap any node for a plain-English status and one suggestion. Nodes move via weighted moving average from real session performance only.

**Session journal:** Past sessions listed reverse-chronologically — song, date, one-line coach takeaway. Tap any session to open the full phrasing visualizer for that recording.

**Jam generation:** provider chain, deployable ACE-Step Modal app, and async hot-swap are documented in [`docs/JAM_GENERATION.md`](docs/JAM_GENERATION.md).

**Jam vocabulary panel:** Horizontal bar chart of scale/position usage frequencies across all jam sessions. Shows natural tendencies — what the user reaches for when not thinking. Used by the coach to inform session suggestions.

---

### 6. Jam Mode — Passive Listening

*No task. No session. No score. Just play.*

Mic listens passively while the user noodles freely — over a backing track, a record in the room, or silence. Lightweight scale/position inference using pitch-class distribution (approximate) builds a timestamped map of scales and positions the user gravitates toward naturally — not full chord detection.

**Web:** Requires HTTPS and mic permission.

**Backing tracks** (bundled MP3 loops in `/assets/backing-tracks/`, looped via `expo-audio`) plus optional generated beds. Generation uses an ordered provider chain (`HARMONIQ_BACKING_PROVIDERS`, default `ace_step_modal,lyria,mrt2,bundled`): warm ACE-Step/Lyria endpoints when configured, local **MRT2** when installed (`pip install "harmoniq-backend[mrt2]"`), then bundled loops. Every response reports `provider`/`used_fallback`, generated beds are key/BPM-verified and trimmed to bars, and Jam starts on the bundled loop then hot-swaps the generated bed in when the async job completes. Jam settings expose key, BPM, style, length, and an optional chord progression; lessons can prefill them via “Jam this section.”
- A minor, slow blues shuffle — 70 BPM
- A minor, open drone — ambient, no tempo
- G major, fingerpicking groove — 80 BPM (Tommy Emmanuel / acoustic)
- E minor, raw two-chord vamp — 90 BPM (Jack White style)
- G major, slow ballad — 65 BPM (Mayer ballad style)

**UI during jam:** Minimal. A gently pulsing ring animation. A real-time scale/position label in the center that updates as the user plays. No scoring. No waveform. Feels like a lit candle, not a dashboard.

**Ends** when user taps Stop or after 20 consecutive seconds of silence.

**After jam:** 2–3 sentence Claude summary. Vocabulary snapshot (scale/position frequencies) saved to SQLite. Example summaries:
- *"You kept coming back to position 1 of the A minor pentatonic. You've clearly got that shape. Let's start building vocabulary in position 2 next session."*
- *"You played a b5 passing tone three times. That blues note is already in you — next session, let's make it intentional."*

---

### 7. Settings Screen

**My guitar:**
- Guitar type: Acoustic | Electric | Acoustic-electric (affects technique suggestions — fingerpicking for acoustic, hybrid picking for electric)
- Tuning: Standard | Drop D | Open G | Custom (text input) — passed to analysis pipeline for accurate tab generation

**Practice style:**
- Style focus: Blues/Soul | Rock/Indie | Acoustic/Fingerpicking | All (multi-select) — weights SM-2 scheduler toward relevant skill nodes
- "Prefer simpler tabs when analysis is uncertain" toggle (favors skeleton / approximate labeling when confidences are low)

**Audio:**
- Mic input level (slider with live level meter)
- Playback output level
- Metronome toggle — adds a click track during the Play step, independent of stems
- Metronome BPM — auto-fills from song's detected tempo; editable

**Coach voice:**
- Feedback style: Encouraging | Direct | Mixed (adjusts Claude system prompt tone — see AI Coach section)

**Data:**
- Export practice journal (plain text file of all session coach takeaways)
- Clear all data (confirmation dialog — destructive, irreversible)

---

## Lead sheet roadmap (Chord-style)

Target experience: **beat-aligned chord symbols**, a **clean monophonic solo line**, and **fretboard sync** to the current chord and note — matching the modular pattern (stems → beat grid → MT3 transcription → chord timeline + solo notes → MusicXML) described in the product PRD.

* **Canonical score format:** MusicXML (partwise) with `<harmony>` for chords and `<note>` for the solo line; `<frame>` for chord diagrams; `<dynamics>`, `<articulations>`, `<beam>`, `<slur>`, and `<technical>` (string/fret) for full notation. **alphaTab** loads the file via its **MusicXML importer** for notation + diagrams. (Commit 108: MusicXML is the primary render format; GP5 is retained for MIDI export and as the legacy/demo render fallback. Removal gates are in [`docs/MIGRATIONS.md`](docs/MIGRATIONS.md#gp5-contract-deprecation-non-db).)
* **Primary transcription engine — two-branch architecture:**
  - **Chord branch (instrument-agnostic):** full mix or harmonic-bed submix → aggregate pitch/chroma representation → template matching against `CHORD_INTERVALS`. The model does not care which instrument is sounding a given pitch — only that pitch is present. Decouples chord accuracy from guitar-stem separation quality.
  - **Solo branch (guitar-only):** a separate MT3 pass over the Demucs guitar stem; solo decoding is restricted to GM guitar programs (24–31) so piano/vocal bleed cannot become tab. MR-MT3 memory retention, prior-token sampling, and token shuffling remain research workstreams (W2/W3), not production behavior.
* **Fallback chain:** Branch A (chords): MT3 → CRNN TFLite (full mix) → Chroma template matching. Branch B (solo): MT3 → Basic Pitch (guitar stem). Each tier is confidence-gated; `transcription_source` indicates which tier produced each branch's result.
* **On-device real-time inference:** The CRNN TFLite model powers Live Mic Mode (<120ms latency) for chord detection during practice. Long-term, a framewise piano-roll student model (non-autoregressive, distilled from Branch A's output) will replace the CRNN for chords, and a guitar-only-vocabulary token student model (autoregressive, distilled from Branch B's output) will handle on-device solo transcription.
* **Custom model future:** The CRNN training pipeline is preserved as a distillation target. Two student models, not one: (1) a **framewise chord student** — non-autoregressive piano-roll model distilled from Branch A's Flat-granularity pitch output, fast and real-time-capable; (2) a **guitar-vocabulary token solo student** — autoregressive token model distilled from Branch B's program-conditioned output, smaller than MT3 because its vocabulary is limited to guitar programs only and structurally incapable of leaking non-guitar notes. Both are fine-tuned on real guitar audio (GuitarSet, isolated stems from catalog), not only Slakh2100.
* **Machine-readable analysis:** `BeatGrid`, `ChordTimeline`, and `SoloNotes` JSON alongside the score for edits and recomputation.
* **Engineering roadmap:** [PRIORITIES.md](PRIORITIES.md) (active commits) — MT3-primary pipeline shipped per archived [Milestone A](priorities-archive.md) (Demucs → MT3 → chord+solo decoders → MusicXML → alphaTab + fretboard).

---

## Song Analysis Pipeline — Full Spec

**`POST /analyze` request:**
```json
{ "youtube_url": "https://youtube.com/watch?v=..." }
```
or multipart form with audio file (WAV/MP3/M4A, max 50MB).

**Processing sequence:**
1. `yt-dlp --extract-audio --audio-format wav --audio-quality 0` → `song.wav`. For uploads: `ffmpeg -i input -ar 44100 -ac 1 song.wav`
2. `demucs --model htdemucs_6s --out ./stems song.wav` → guitar / bass / drums / vocals / piano / other
3. Librosa analysis on guitar stem → key, tempo, beat grid, structure segments, bar_timestamps
4. Whisper on vocals stem → word-timestamped lyrics → mapped to beat grid
5. **Branch A — Chord extraction (instrument-agnostic):** full mix or harmonic-bed submix → aggregate pitch/chroma representation (model-agnostic — MT3, Basic Pitch Flat granularity, or dedicated chroma extractor) → pitch-class set → template matching against `CHORD_INTERVALS` → chord timeline with per-chord confidence. Input is never the guitar stem alone.
6. **Branch B — Guitar solo extraction (guitar-only):** separate MT3 pass on the Demucs guitar stem → guitar-program filter (GM 24–31) → melodic line → beat-grid quantization → tie detection → SoloNotes with per-note confidence, technique tags, string/fret positions, and per-note part role. No vocals fallback.
7. **Aggregation:** chord timeline from Branch A and solo notes from Branch B assembled into single LessonJSON. Top-level `chord_source: "full_mix" | "harmonic_bed"`, per-note positions/roles, and per-section `transcription_confidence`.
8. Fallback chain: Branch A (chords) — MT3 → CRNN TFLite on full mix → chroma template matching. Branch B (solo) — MT3 → Basic Pitch on guitar stem.
9. Skeleton `.gp5` (ornaments filtered out from solo notes)
10. Alternate position `.gp5` *(generate only if confidence is high; otherwise omit)*
11. Claude API call for coach_note + coach_explanation per section
12. Return LessonJSON with `transcription_source` field indicating which pipeline tier produced the result

Cache results by **audio hash** and **pipeline version**. YouTube remains convenience input — always support direct audio upload and handle extraction failures gracefully.

**LessonJSON schema:**

Confidence fields (top-level and per section):

```json
{
  "key_confidence": 0.85,
  "tempo_confidence": 0.92,
  "transcription_confidence": 0.78,
  "chord_source": "full_mix",
  "sections": [
    {
      "confidence": 0.81,
      "leakage_risk": 0.12
    }
  ]
}
```

Full example shape:

```json
{
  "job_id": "abc123",
  "song_title": "Gravity",
  "artist": "John Mayer",
  "key": "G major",
  "key_confidence": 0.85,
  "tempo": 72,
  "tempo_confidence": 0.92,
  "transcription_confidence": 0.78,
  "chord_source": "full_mix",
  "beat_grid": [0.0, 0.833, 1.667, 2.5],
  "bar_timestamps": [0.0, 3.33, 6.67, 10.0],
  "stems": {
    "guitar": "/stems/guitar.wav",
    "bass": "/stems/bass.wav",
    "drums": "/stems/drums.wav",
    "vocals": "/stems/vocals.wav",
    "piano": "/stems/piano.wav",
    "other": "/stems/other.wav"
  },
  "lyrics_aligned": [
    { "word": "Gravity", "time_seconds": 4.2, "bar": 2, "beat": 1 }
  ],
  "sections": [
    {
      "label": "Solo",
      "confidence": 0.81,
      "leakage_risk": 0.12,
      "start_bar": 24,
      "end_bar": 32,
      "start_time_seconds": 79.2,
      "end_time_seconds": 105.6,
      "technique_tags": ["pre-bend", "vibrato", "phrasing"],
      "tab_full_gp5_base64": "...",
      "tab_skeleton_gp5_base64": "...",
      "tab_alt_position_gp5_base64": "...",
      "midi_base64": "...",
      "primary_position": "pentatonic position 2",
      "alt_position": "pentatonic position 4",
      "coach_note": "...",
      "coach_explanation": "..."
    }
  ]
}
```

**`POST /score` request:**
```json
{
  "recording_wav_base64": "...",
  "section": {
    "tab_full_gp5_base64": "...",
    "bar_timestamps": [...],
    "key": "G major"
  },
  "skill_nodes": ["bend_accuracy", "phrasing", "vibrato"]
}
```

**`ScoreResult` response:**
```json
{
  "pitch_accuracy": 0.78,
  "note_duration_deltas": [0.12, -0.34, 0.05, -0.8],
  "phrasing_score": 0.55,
  "bend_pitch_error_cents": 22,
  "rushing_score": 0.6,
  "node_scores": {
    "bend_accuracy": 0.72,
    "phrasing": 0.51,
    "vibrato": 0.0
  },
  "waveform_comparison": {
    "user_wav_base64": "...",
    "reference_wav_base64": "..."
  }
}
```

`note_duration_deltas`: array of (actual_duration − target_duration) in beats per note. Positive = held too long. Negative = cut short. Drives the phrasing visualizer bars.
`rushing_score`: 0.0–1.0 where 1.0 means consistently ahead of the beat. Computed by averaging note onset time offsets from the beat grid.

---

## AI Coach — Prompt Design

**Base system prompt (all calls):**
```
You are a warm, musical guitar coach — somewhere between a patient session musician
and a good friend who plays really well. You speak in plain English, never in music
theory jargon unless you explain it immediately. You never say "wrong note."
You talk about feel, space, tension, and where the music wants to go.
You give one specific, actionable observation per response — never a list.
You sound like a person, not an app.
Keep responses under 4 sentences. Never start with "Great job," "Nice work,"
or any generic praise opener. Lead with the observation.
The encouragement, if any, comes last and must be specific — never generic.
```

**Session review append:**
```
The player just practiced: [section.label] from [song_title] by [artist].
Key: [key]. Scale: [scale]. Position: [primary_position].
Pitch accuracy: [pitch_accuracy]. Phrasing score: [phrasing_score].
Rushing score: [rushing_score] (0 = behind the beat, 1 = rushing).
Note duration deltas: [note_duration_deltas] — negative = cut short, positive = held long.
Bend pitch error average: [bend_pitch_error_cents] cents.
Weakest skill nodes: [top 2 from SQLite]. Natural vocabulary from jams: [top 2 tendencies].
Generate a 3–4 sentence review. One observation. One actionable thing.
One specific encouragement — or none if the session was genuinely rough.
```

**Study step explanation append:**
```
Generate 2–3 sentences explaining why the following guitar phrase sounds good musically.
Section metadata: [section]. Technique tags: [tags].
Focus on musical reasoning (tension, resolution, phrasing, space) — not technique instructions.
Sound like a musician thinking out loud, not a teacher explaining a lesson.
```

**Jam session summary append:**
```
The player just jammed for [duration] minutes.
Scale/position usage: [scale_position_map].
Recurring gestures: [recurring_gestures].
Current skill graph gaps: [weak nodes].
Generate a 2–3 sentence summary. Note one natural tendency. 
Suggest one specific thing to make intentional in the next formal session.
```

**Coach voice variants** (driven by Settings preference):
- Encouraging: end every response with a warm, specific observation about what's working
- Direct: skip encouragement entirely if performance was weak — just the observation and the fix
- Mixed: default behavior above

---

## Error States

Every error should be warm, specific, and tell the user exactly what to do next. Never show a raw error code or stack trace.

| Situation | Message | Action |
|---|---|---|
| Mic permission denied | "Harmoniq needs to hear you play. Here's how to turn on mic access." | Deep-link to device Settings |
| YouTube URL invalid | "That URL didn't work — make sure it's a full YouTube link and try again." | Retry input |
| Analysis job failed | "Something went wrong processing that song. Try a studio recording — live versions sometimes have unusual audio." | Retry button |
| Analysis job timeout (>5 min) | "This one's taking longer than usual. We'll notify you when it's ready." | Opens Library tracking; toast on completion |
| No internet during analysis | "You need a connection to analyze a new song. Your existing library works offline." | Dismiss |
| Audio too short (<30 sec) | "That clip is too short to analyze. Try a full song or a longer section." | Dismiss |
| Audio quality too low | "That recording is too noisy or distorted to transcribe reliably. Try a cleaner take or a studio recording." | Try another file |
| Score endpoint failure | "Couldn't score that take — tap 'Do it again' to try once more." | Retry |
| No guitar stem detected | "Couldn't isolate a clear guitar track from this recording. Try a different version of the song." | Retry or pick different song |
| Low transcription confidence | "This part is a rough approximation — use it as a guide, not a rule." | Continue |
| Browser mic blocked | "Your browser is blocking mic access — click the lock icon to enable it." | Retry |

---

## V1 Scope Summary

**In v1:**
- Onboarding placement session (3 phrases, skill graph generation, cold start song, mic permission handling)
- Home screen with SM-2-driven session suggestion and cold start handling
- Full 5-step session loop (Listen → Study → Slow → Play → Review)
- Web support (React Native Web / Expo Web) alongside iOS and Android
- Song analysis via YouTube URL or upload (yt-dlp + htdemucs_6s + librosa + Whisper + two-branch architecture: full-mix chord branch + separate guitar-stem solo branch with guitar-only program filtering); upload + fallback when extraction fails
- Drag-and-drop audio upload on web (plus file picker)
- 6-stem track mixer (Guitar / Bass / Drums / Vocals — independently mutable)
- AlphaTab: WebView on mobile, direct DOM on web; shared JSON interface (Full + Skeleton toggle)
- SmartScroll via bar timestamp sync (timestamp-based, not note-sequence-based — upgrade later); resync if drift >100ms
- Smart metronome (beat-synced, tempo-aware)
- Section navigation chips on Listen
- Capo suggestions on Study (key + position)
- Lyrics timeline overlay on Study step (Whisper-aligned)
- Scale overlay diagram + alternate position viewer (when confidence allows)
- Personal tab annotations (long-press any bar)
- Real-time on-device pitch detection: native-safe path on mobile (not JS worker threads); Web Audio on web — never hits network during play
- Beat-grid-anchored phrasing visualizer on Review step
- MIDI export per section
- Lick Library with transposition tool and Drill mode
- Progress screen: skill graph, session journal, full phrasing visualizer, jam vocabulary panel
- Jam Mode with 5 bundled backing tracks, lightweight scale/position inference (pitch-class distribution, approximate), Claude summary, vocabulary snapshot
- Settings screen (guitar type, tuning, style focus, metronome, coach voice, prefer simpler tabs when uncertain)
- Optional Spotify connect: taste-profile sync and playback bridge
- Claude-powered coach (session review, study explanation, jam summary)
- Full error state handling for all failure modes
- Local storage: SQLite on mobile; IndexedDB on web — no account required
- Pipeline caching by audio hash + pipeline version; confidence-aware tabs and alternate positions

**Not in v1:**
- User accounts / cloud sync
- Social / sharing features
- Chord dictionary / rhythm playing curriculum
- Multi-instrument support
- Subscription / payments
- Offline song analysis (pipeline requires backend)
- Note-sequence-based SmartScroll (use timestamp sync for v1)

---

## Current Focus: CRNN Chord Model

Everything the demo needs is implemented. The remaining research work is the **CRNN chord
model** that serves as the confidence-gated fallback behind MT3 and as the engine for
on-device Live Mic Mode.

**Goal:** raise real-world chord accuracy above the current baseline and produce a
calibration curve honest enough to surface confidence in the UI.

**Approach:**
- Train on the combined dataset pipeline (GuitarSet, IDMT-SMT-Guitar, VST synthetic,
  YouTube crawl, Guitar-TECHS, EGSet12, RWC-P, pseudo-labels) with CQT features.
- Evaluate on GuitarSet and held-out tracks; report exact-chord and MIREX-25 metrics
  alongside calibration (ECE).
- Run training/evaluation/export on Modal (`backend/scripts/modal_chord_170.py`,
  `scripts/train_chord_170.py`) and export INT8 TFLite for on-device inference.
- Promote only a model that beats the active baseline through `scripts/promote_model.py`.

See [`docs/CHORD_MODEL_REFACTOR_PLAN.md`](docs/CHORD_MODEL_REFACTOR_PLAN.md),
[`docs/chord/CHORD_170_PROGRAM_REPORT.md`](docs/chord/CHORD_170_PROGRAM_REPORT.md), and the
dataset/training commands in [`AGENTS.md`](AGENTS.md).

---

## Guiding Principles for Every Build Decision

1. **Feel over score.** The app teaches musicality, not accuracy. Feedback is always framed musically.

2. **Song-first.** Every session anchors to a real song the user chose. No abstract exercises. No "play a C major scale." Always in context.

3. **No guilt, no schedule.** Zero streak mechanics. The app meets you where you are today, not where you were last week.

4. **One thing at a time.** Every session surfaces one insight. The coach never gives lists. The enemy of improvement is being overwhelmed.

5. **The app disappears.** The best session is one where the user forgets they're using an app and just plays. Fewer taps, fewer decisions, more music.

6. **Real-time is sacred.** Anything running while the user is playing must live on-device. Latency during live play breaks everything. Everything else can be async.

7. **Nodes move slowly.** A single great session adds ~4% to a node. Three consistent sessions add ~11%. Players should feel like they're genuinely improving, not collecting points.