# UX Improvement Loop — Reference

Detailed reference for the `ux-improve-loop` skill. The concise, agent-facing workflow
lives in [`SKILL.md`](SKILL.md) in this folder; this file covers the vision backend,
report schema, per-slug fix guidance, and the Paper UX Triage board.

Automated Playwright + deterministic DOM checks + vision-tool feedback loop for UI/UX self-healing.

## Golden rule: cosmetic only, design system compliant

- **Never change functionality** — no logic changes, no data flow changes, no behavior changes.
- **Only visual/aesthetic fixes** — spacing, alignment, color, typography, layout, contrast, sizing.
- **Always follow the design system** — use colors from `src/constants/colors.ts` (wood/amber/cream tokens), typography from the font families (PlayfairDisplay, DM Sans, JetBrains Mono), component rules (AnimatedPressable, lucide-react-native icons, NativeWind className).
- **No new components or libraries** — use only what already exists in the codebase.

Before making any change, check:
1. Is the existing token usable? (`colors.ts` has wood.900 → cream, amber.accent, danger, success)
2. Is there already a component for this? (AnimatedPressable, NoiseOverlay, WoodGradient)
3. Does the fix match the "jazz club lighting" animation philosophy (slow, intentional)?

If a gap can't be fixed with purely cosmetic changes using existing design tokens and components, skip it and log it as "requires functional change — skipped".

The canonical visual reference is the **Harmoniq Design System** file in Paper (Design Reference page): swatch board with every token + hex + usage, type scale, and component patterns. Consult it when choosing a token for thematic gaps.

## How it works

```
1. Audit → npm run ux:improve
            Playwright capture + deterministic DOM checks (every route)
            + moondream defect inspection (viewport + state screenshots)
            → docs/audit/ui-feedback-report.json  (schema v2)
            → docs/audit/ux-improve-state.json

2. Read  → Open docs/audit/ui-feedback-report.json
            `allGapsByRoute[].gaps[]` — each gap has a stable id, severity,
            issue, source ("deterministic" | "vision" | merged), evidence,
            and suggestedFix (approach + allowed changes).
            Deterministic gaps are DOM-measured and authoritative.
            Vision gaps are advisory.

3. Fix   → For each gap with severity "error" or "warning":
            a. Use the actionable[] entry's sourceFiles
            b. Inspect the route's screen component
            c. Apply the suggestedFix using existing tokens/components
            d. If a gap is a false positive or accepted design decision,
               waive it (see Waivers) instead of re-triaging every run
            e. Commit per fix (one atomic commit per route)

4. Verify→ npm run ux:verify
            Fresh capture + full re-analysis — the only honest way to
            confirm a fix landed (the old no-recapture "verify" could
            never see code changes).

5. Loop  → Repeat until isComplete: true. Max 5 iterations.
```

## Two signal sources

| Source | What | Trust |
|--------|------|-------|
| `deterministic` | DOM-measured in `tests/ui/support/visualChecks.ts` during capture: horizontal overflow, clipped text, broken images, blank screens, off-palette colors, wrong font families, WCAG contrast, purple gradients, excessive padding, floating elements, small tap targets, tiny body text, keyboard overlap (no scrollable ancestor), empty screens, raw error copy, 1.5x text-scaling breakage | **Authoritative** — zero false positives from model prose |
| `probes` (also deterministic) | Playwright-level in `tests/ui/support/capture.ts`: real-press tap-feedback sampling, nested-interactive double-activation (click inner, watch outer state/URL), duplicate GET x3+ (`missing-caching`), IndexedDB persistence across reload (`preferences-wiped`) | **Authoritative** |
| `vision` | moondream (`ollama/moondream:latest` via vision-tool proxy) inspects each screenshot in a defect-hunting describe register; the parser extracts defect sentences with negation awareness | Advisory — subjective/theme-level signal |

Deterministic theme checks parse `src/constants/colors.ts` + `tailwind.config.js` live, so the allowed palette always matches the code (purple hue 250-320 is flagged only when it is NOT a palette token — e.g. `chromatic #9B7DB5` is allowed). Framework chrome (react-native-web `r-*`/`css-*` internals, Expo dev overlay), SVG subtrees (fill/glyph-font rendering, e.g. alphaTab scores), pure emoji/symbol text, and `font-mono` elements (compact technical chrome: keyboard legends, tabular numbers) are excluded — they are not design surface. Designed truncation (`text-overflow: ellipsis` / `-webkit-line-clamp`) is exempt from the text-scaling check.

## Waivers — persist adjudications once

False positives and accepted design decisions are waived **once** and suppressed forever after:

```bash
node scripts/audit/ux-improve-loop.mjs --waive "/progress/pulse::color-mismatch" --reason "heatmap uses interpolated data-viz colors by design"
```

Gap ids are `"<route>::<slug>"`; slugs are printed by `--help` (layout-overflow, contrast, color-mismatch, typography, alignment, broken-image, blank-screen, other). Waivers live in `docs/audit/ux-waivers.json` and are listed in each report under `waiversApplied`.

## Commands

| Step | Command | Output |
|------|---------|--------|
| Pre-commit guard | `npm run ux:guard` | Deterministic checks on changed routes only (`docs/audit/ux-guard-report.json`, exit 1 on gaps) |
| Initial audit | `npm run ux:improve` | Capture + deterministic + vision analysis |
| Post-fix verify | `npm run ux:verify` | Fresh capture + full re-analysis |
| Re-analyze only | `node scripts/audit/ux-improve-loop.mjs --analyze-only` | Re-run analysis on existing screenshots (no capture) |
| Waive a gap | `node scripts/audit/ux-improve-loop.mjs --waive "<route>::<slug>" --reason "..."` | Persists to `docs/audit/ux-waivers.json` |
| Read report | `docs/audit/ui-feedback-report.json` | Gap analysis |
| Check state | `docs/audit/ux-improve-state.json` | Iteration count, resolved/new/remaining gap ids |

`ux:improve` seeds the app state (`UX_AUDIT_SEED=1`): API mocked, IndexedDB seeded — no FastAPI backend needed, deterministic screens.

### Seeded session screenshots (song + stems)

The seed writes the **offline bundled demo lesson** (`getDemoLesson()` in `src/demo/demoLesson.ts`) into
IndexedDB (`lesson_cache` + `lessons`), so `hydrateWebLessonStore` restores it on every route reload.
Session screens therefore render the real UI: 6 `bundled://` stems (30s WAV), a GP5 tab per section,
chords, solo notes, and beat/bar grids — not the `"No song loaded"` empty state. The seed also writes
coherent sessions, skill nodes, a practice plan, and a review snapshot for `/review-archive/demo-session`.

- `route-capture` seeds by default; set `UX_AUDIT_SEED=0` only when deliberately auditing empty states.
- For `requiresLesson` / `requiresStems` routes the capture **fails loudly** if the page shows
  `"No song loaded"` or has no stem mixer, so moondream never audits blank session pages.
- Session routes get a second screenshot, `content.png`, scrolled to the stem mixer (the internal
  `ScrollView` keeps the core cards below the fold). `viewport.png` is the top view; both are analyzed.
- The requested reference song (`Never — Nonso Amadi`, the YouTube link) is seeded as the tracked
  in-progress analysis job; the session audio itself stays the deterministic bundled demo.

## Pre-commit autonomy (guard + hook)

The full loop (~60-90 min) is too slow to gate commits. Two faster mechanisms exist:

1. **Guard mode** — `npm run ux:guard` maps `git diff` files → routes (app screens map directly; shared components map via app/ screens referencing them; db/config/token-level changes fall back to all routes), captures only those routes, skips vision entirely, writes `docs/audit/ux-guard-report.json`, and exits 1 when any non-waived error/warning gap remains. It restores the shared capture manifest afterwards, so a later full run still sees all 30 routes. ~1-2 min for 1-3 routes; ~10-15 min for all routes.
2. **Pre-commit hook** — `.githooks/pre-commit` (enable once per clone: `git config core.hooksPath .githooks`) runs the guard automatically when the commit touches `app/`, `components/`, `modules/`, or `src/` code. It skips itself when no Expo server is running, so commits never block on infra. Bypass: `git commit --no-verify`.
3. **Agent skill** — `.opencode/skills/ux-improve-loop/SKILL.md` (opencode skill format) instructs any agent to run the loop autonomously: guard before commits, full loop + fixes + waivers on demand.

## Vision backend: local Ollama fallback

When cloud vision backends are unavailable (expired quotas / invalid keys), the vision-tool proxy
falls back to a local Ollama model. Verified working setup (Commit 158):

```bash
# 1. Ollama in WSL — userspace install, no sudo required
curl -fL -o ~/ollama.tar.zst https://github.com/ollama/ollama/releases/latest/download/ollama-linux-amd64.tar.zst
pip3 install --user zstandard
python3 - <<'EOF'
import os, tarfile, zstandard
d = zstandard.ZstdDecompressor()
f = open(os.path.expanduser("~/ollama.tar.zst"), "rb")
tarfile.open(fileobj=d.stream_reader(f), mode="r|").extractall(os.path.expanduser("~/ollama"))
EOF
(setsid nohup ~/ollama/bin/ollama serve > ~/ollama-serve.log 2>&1 < /dev/null &)

# 2. Pull the vision model (1.7 GB) — ~25-35 s per screenshot on CPU, fits the loop's 60 s per-call timeout
~/ollama/bin/ollama pull moondream:latest

# 3. Point the proxy at it (~/vision-tool/config.json)
#    "DEFAULT_MODEL": "ollama/moondream:latest"

# 4. Sanity check — expect: ★ Ollama: ollama/moondream:latest: OK
wsl.exe python3 /home/kunda/vision-tool/vision_proxy.py /mnt/c/workspace/harmoniq/artifacts/playwright/screenshots/root/viewport.png
```

**Windows Ollama + WSL proxy bridge (this workstation):** if Ollama runs on Windows (port 11434) but the
WSL proxy cannot reach the host (firewall / no mirrored networking), start a WSL Ollama that reads the
Windows model cache instead of re-downloading ~1.7 GB:

```bash
# WSL — verify the model is visible, then serve on the loopback the proxy expects
OLLAMA_MODELS=/mnt/c/Users/<WindowsUser>/.ollama/models \
  setsid nohup ~/ollama/bin/ollama serve > ~/ollama-serve.log 2>&1 < /dev/null &
curl -s http://127.0.0.1:11434/api/tags | head -c 200   # expect moondream:latest
wsl.exe bash -lc '~/ollama/bin/ollama list'
```

The proxy reports backend health per run (`★ Ollama ... OK`); if Gemini/HF fallbacks appear in the log,
Ollama is still the authoritative judge for the loop. In one clean seeded run every screenshot reported
`★ Ollama: ollama/moondream:latest: OK`.

Proxy timeouts already raised for CPU inference (backups: `~/vision-tool/*.bak-ux158`):
`FAST_TIMEOUT = 330`, `call_ollama` `urlopen timeout=360`, `options.num_predict = 220` — the stock
4 s fast-path timeout kills local inference.

**Moondream prompt constraints (verified empirically):**
- Moondream emits an immediate EOS (empty response) when given **meta-instructions about output
  format** ("Reply in this exact format", "VERDICT:/DEFECT: line protocol", "write exactly: ...").
  The loop's prompt therefore stays in a pure **describe register** ("Describe any visual problems
  you see... If there are no problems, say everything looks fine.") and the parser
  (`parseVisionVerdict`) derives the verdict with negation-aware keyword matching.
- When moondream returns empty content, the proxy falls back to the raw Ollama dict repr as the
  description — the parser detects `{'model': ...}` and counts it as a parse failure, never a pass.
- The full 30-route vision pass takes ~15-25 min on CPU. Run it detached if your tooling has
  command timeouts. 30 images × ~30 s + 2 s rate limit each.

**Do not use `gemma3:4b` with the loop** — richer descriptions, but ~120 s/image exceeds the loop's
60 s per-call `execSync` timeout in `ux-improve-loop.mjs`.

Notes:
- WSL GPU is unusable for Ollama here (bundled CUDA kernels target sm_100/120; GTX 1050 is sm_61) — CPU only.
- Wait for `ollama pull` to finish before running the loop; registry downloads can throttle.
- The loop is viewport-authoritative. The app scrolls inside internal containers, so full-page
  captures are archival only and can race to blank; `ux-improve-loop.mjs` analyzes viewport +
  state screenshots only. Deterministic checks scan the whole DOM (style issues exist regardless
  of scroll position).
- Stop the server with `pkill -f 'ollama serve'`.

## Report structure (schema v2)

```json
{
  "schemaVersion": 2,
  "generatedAt": "ISO timestamp",
  "routesAnalyzed": 30,
  "totalUiGapsFound": 18,
  "summary": { "error": 0, "warning": 18, "info": 0 },
  "waiversApplied": [{ "id": "/route::slug", "reason": "..." }],
  "vision": { "parseFailures": 0, "errors": 0 },
  "allGapsByRoute": [
    {
      "route": "/session/play",
      "gaps": [
        {
          "id": "/session/play::contrast",
          "severity": "warning",
          "issue": "Contrast / readability",
          "source": "deterministic+vision",
          "evidence": ["Text rgb(243,231,214) on rgb(245,240,232) — ratio 1.08:1, needs 4.5:1 — e.g. <div.mb-2.font-sans.text-[11px]> \"Loading instrument sound\""],
          "suggestedFix": { "approach": "Swap to a higher-contrast token...", "allowed": "color tokens from src/constants/colors.ts only" }
        }
      ]
    }
  ],
  "routes": [ { "route": "...", "viewport": { "description": "...", "verdict": "pass", "defects": [] }, "deterministicFindings": [...] } ],
  "designSystem": { "colors": "...", "typography": "...", "components": "...", "animation": "..." },
  "isComplete": false
}
```

`routes[].content` is the vision result for the scrolled primary-content screenshot on session routes
(`null` on other routes). `ux-improve-state.json` additionally tracks `resolvedGapIds`, `newGapIds`, and
`remainingGapIds` (diffed against the previous report) so iteration progress is visible.

A manifest entry with `seeded: false` is rejected by the loop — recapture with `UX_AUDIT_SEED=1`
before analyzing.

## Fix guidance per gap type (cosmetic only — no functional changes)

The `suggestedFix` field in each gap carries this guidance; the table is the source of reference.

| Gap | Typical fix | Functional change? |
|-----|-------------|--------------------|
| Layout overflow / clipping | Add `flex-shrink`, fix container sizing, check `overflow: hidden` | ❌ Never — container props only |
| Broken / blank screen | Check for runtime errors, missing imports, null renders | ⚠️ Only if caused by styling (missing className, wrong color token) |
| Broken image | Verify asset import/path — wrong path is functional, skip and log | ⚠️ Asset path fixes are functional |
| Contrast / readability | Swap to a higher-contrast token (e.g. muted.cream/ivory over muted2 on wood.900) | ❌ Color tokens only |
| Alignment issue | Review flexbox gaps, margins, centering | ❌ Layout props only |
| Color mismatch | Replace hardcoded hex with colors.ts token | ❌ Token swap only |
| Typography | Use font-serif / font-sans / font-mono classes | ❌ Class swap only |
| Missing element | Check conditional renders for styling issues only | ❌ Never add/remove logic; only style what renders |
| Empty state | Style placeholder with existing illustration components | ❌ No new copy/content; only styling |
| Modal / dialog | Verify modal uses AnimatedPressable + design system tokens | ❌ Styling only |
| Loading state | Style skeleton/ActivityIndicator with correct colors | ❌ Colors/sizing only |
| Spacing inconsistency | Use consistent spacing from design tokens | ❌ Margin/padding only |
| Responsive layout | Use `flex-row flex-wrap`, viewport-relative sizing | ❌ Layout only |
| Accessibility | Add aria-labels, roles, focus styles | ❌ Attribute/style additions only |
| Purple gradient | The palette is wood/amber/cream — replace off-palette purple (hue 250-320) with amber/wood tokens | ❌ Token swap only |
| Excessive padding | Cap container padding at the largest spacing tokens (48px); context over spaciousness | ❌ Margin/padding only |
| Floating element | Anchor fixed overlays to viewport edges or attach to a card | ❌ Layout props only |
| Keyboard overlap | Wrap input in `ScrollView`/`KeyboardAvoidingView` so it can scroll above the keyboard | ⚠️ Wrapping containers only |
| Small tap target | Grow the control with padding/minSize to >=28x28 real px (44px preferred) | ❌ Padding/size only |
| Missing caching | Functional gap — report/ log it; dedupe cascading fetches | ⚠️ Log, do not silently waive |
| Tiny text | Bump 10-11px sans body text to `text-xs` (12px); mono legends are exempt | ❌ Class swap only |
| Double activation | Inner nested buttons/links must `e.stopPropagation()` in `onPress` | ⚠️ Event arg addition only |
| Empty screen | Placeholder copy/illustration below 20 chars of text reads blank to users | ⚠️ Cosmetic copy only |
| Text scaling breakage | Stop sizing containers by fixed px height; let text wrap | ❌ Layout props only |
| Raw error text | Show friendly copy; `console.warn('[Module]', raw)` for developers | ⚠️ Copy + logging only |
| Tap feedback | Use `AnimatedPressable` (spring scale) for all taps; tab bars excluded | ❌ Component swap |
| Preferences not persisted | Functional gap — persist in the platform DB; never waive silently | ⚠️ Log, do not silently waive |

**If you can't fix it with purely cosmetic changes — skip it or waive it. Do not touch business logic.**

## Paper UX Triage board (agent step)

After each `ux:improve` run that finds actionable gaps, build/refresh a **UX Triage** page in the
Paper "Harmoniq Design System" file so gaps are reviewed visually instead of from raw JSON:

1. Open the Paper file, go to (or create) the **UX Triage** page.
2. Clear the previous triage artboards (they are per-run snapshots).
3. For each route with error/warning gaps, create one artboard:
   - The route's `viewport.png` screenshot placed as the artboard background/reference image
     (import the file from `artifacts/playwright/screenshots/<route>/viewport.png`).
   - A gap list styled with the design tokens: route name (font-serif), each gap as
     `[severity] issue — one-line evidence` (font-sans, danger color for errors, muted for
     warnings).
4. Consult the **Design Reference** page when picking fix tokens.

The triage board is for human review and agent reference — the JSON report remains the
machine-readable source of truth.

## Termination

The loop writes `docs/audit/.ux-loop-complete` when zero actionable gaps remain.
Stop iterating when `isComplete: true` or after 5 iterations.
