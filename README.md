# Cadence

A speech practice tool for people who stutter. You pick a passage, read it aloud, and afterwards
you get a plain account of what the microphone actually heard: where you paused, how you started
words, how your pace moved, how far you got on each breath.

It opens on a landing page that explains what it does, with one button into the app. There is no
sign-up, no email capture and no paywall anywhere in it; returning visitors go straight to practice
and can get back to the explanation from the wordmark.

It runs entirely in the browser. There is no backend, no account, and no audio is ever stored —
not on a server, not on your device. The recording exists in memory while you are reading and is
gone when the analysis finishes.

---

## Quick start

```bash
npm install
npm run dev      # http://localhost:5173
```

```bash
npm run build    # static bundle in dist/
npm run preview  # serve the built bundle
npm test         # 36 synthetic-signal DSP tests
npm run typecheck
```

The build output is a plain static site. Drop `dist/` on any static host. `vite.config.ts` sets
`base: './'` so it works from a subpath (GitHub Pages, a folder on an existing domain) without
changes. It needs HTTPS or localhost, because `getUserMedia` requires a secure context.

---

## How it works

```
MediaStreamSource ─▶ Gain(1.0) ─┬─▶ AudioWorklet ──▶ feature frames ──▶ analysis
                                └─▶ AnalyserNode ──▶ the live waveform
```

Two branches on purpose. The waveform is drawn from the `AnalyserNode` at whatever rate the display
manages; the worklet keeps producing measurements on the audio thread regardless. A slow paint can
never drop a measurement.

### The pipeline

| Stage | Where | What it does |
| --- | --- | --- |
| Framing + features | `public/worklets/feature-processor.js` | 2048-sample frames at a 512 hop. RMS/dBFS, zero-crossing rate, YIN pitch, spectral centroid. |
| Calibration | `src/audio/engine.ts` | 1.2 s of silence → 20th-percentile noise floor → `max(floor + 8, -50)` dBFS silence threshold. |
| Segmentation, pace, pauses, onsets, breath | `src/audio/analysis.ts` | Pure functions over the frame array. No DOM, no AudioContext — which is why they are testable. |
| Live tracking | `src/audio/live.ts` | Causal, lighter version for the pace needle and the passage highlight. Never stored. |
| Feedback | `src/feedback/rules.ts` | Deterministic rules, at most three observations. |

### Design decisions worth knowing about

**All three browser audio filters are off.** `echoCancellation`, `noiseSuppression` and
`autoGainControl` are set to `false`. This is a correctness requirement, not a preference. Automatic
gain control normalises exactly the amplitude dynamics that onset sharpness and breath-group energy
are measuring, and noise suppression gates quiet speech, which moves pause boundaries.

**The room is measured, never assumed.** A hardcoded silence threshold is the most reliable way to
build something that works on the developer's laptop and fails everywhere else — rooms and
microphones differ by more than 20 dB.

**Pitch runs on a decimated signal.** YIN's difference function at 48 kHz over the full 70–350 Hz lag
range is too expensive for the audio thread's budget. The frame is decimated to ~12 kHz with a box
filter (crude, but its nulls sit well above the band of interest), which cuts the cost about
sixteenfold, and parabolic interpolation on the minimum recovers sub-sample lag resolution.

**No ASR anywhere.** Pause classification works because the passage text is known in advance: expected
pause positions are precomputed at build time as syllable fractions, and a detected pause is compared
against them. This is the whole reason the app can classify pauses at all in a browser, and it is also
exactly why the feature is switched off for Level 6.

**Onset sharpness is attack time.** The 10%-to-90% crossing spans 20 dB by construction, so the rise is
fixed and all the information is in how long it took. An attack faster than one hop is reported as one
hop rather than as instantaneous.

**Passages are compiled, not parsed at runtime.** `scripts/precompute-passages.mjs` tokenises the
source text, counts syllables (vowel-group heuristic plus an exceptions map) and derives expected pause
positions. It fails the build on a duplicate id, an empty passage, a scripted passage with no expected
pauses, or a level with fewer than three passages.

### Testing

`src/audio/analysis.test.ts` builds frame streams whose properties are known by construction —
a specific number of energy peaks, a gap of a specific length, an attack of a specific duration — and
asserts the extractors recover them. It covers calibration, segmentation, syllable counting, pace
drift, onset banding, pause classification, breath grouping, pitch drift, and the degenerate cases
(empty recording, silence only, three seconds, stopping halfway).

Two things the tests cannot cover, and which are worth doing by hand on a real device: actual
microphone input, and iOS Safari, where the AudioContext must be resumed inside a user gesture.

---

## Product constraints

These are deliberate and they are load-bearing. Changing them changes what the app is for.

**Nothing is judged while you are reading.** No live block indication, no error colours, no alerts,
no toasts, no modals, no visible score. The interface during recording shows position, level and
pace, and nothing else. Being told in real time that you are stuttering is not useful information —
you already know — and it makes the next word harder.

**There is no red in this codebase.** Not a token, not a hex value. Attention is carried by ochre and
by weight. Marking a person's speech with the colour of an error is a statement about the person.

**Levels unlock on effort.** Three completed attempts at a level opens the next one, regardless of how
those attempts went. Every level is also reachable immediately through "Skip ahead to any level" —
someone who has been in therapy for fifteen years should not have to read single words first.

**Progress counts effort only.** Sessions, minutes, days, levels reached. No fluency score, no
leaderboard, no personal best on pause counts, no streak that can break. Fluency varies day to day for
reasons that have nothing to do with how hard you tried, and a metric you cannot control is a metric
that punishes you at random.

---

## Limitations, stated plainly

- **Pace and syllable counts are estimates.** Syllables are counted by picking peaks out of the energy
  envelope. It is good enough for trends and comparisons across sessions on the same passage. It is
  not a transcript.
- **Pause classification needs a known script.** It works by comparing where a pause landed against the
  punctuation of a passage the app already knows. Level 6 is unscripted, so pauses there are measured
  and reported but explicitly not classified.
- **"Unexpected pause" is not "block".** The app measures acoustics. A long gap with corroborating
  signals — elevated pre-pause energy, a pitch rise, a hard start afterwards — is a good candidate, and
  the report says candidate.
- **Comparisons across very different rooms are refused.** If two sessions' noise floors differ by more
  than 10 dB, the report says so and does not compare them.
- **This is not diagnostic.** It does not recognise speech, does not rate severity, and is not a
  substitute for a speech and language therapist.

---

## The optional written summary

Off by default. When switched on with your own Anthropic API key, the report includes a short written
note. What leaves the device: pace, pause counts, onset percentages, breath figures and pitch change,
for the current session and the last five on the same passage. No audio, because none exists. No
transcript, because none is made.

The key lives in `localStorage` and the request goes from the browser straight to Anthropic. Every
failure path returns `null` and the report renders exactly as it would have anyway — the rules engine
in `src/feedback/rules.ts` is the primary path, not a fallback.

The model is a constant at the top of `src/feedback/llm.ts`:

```ts
const MODEL = 'claude-haiku-4-5-20251001';
```

---

## Storage

One `localStorage` key, `speechapp.v1`, holding sessions, derived progress and settings. Progress is
derived from the session list rather than incremented in place, so it cannot drift out of sync and an
import from another device recomputes correctly with no merge logic. Import merges rather than
replaces and deduplicates on session id, so moving between a phone and a laptop is safe in both
directions.

---

## Project layout

```
public/worklets/feature-processor.js   audio-thread DSP (plain JS, no imports)
scripts/precompute-passages.mjs        build-time passage compiler
src/audio/         engine, analysis, live tracking, tests
src/components/    landing page, views, the waveform, the instruments, SVG charts
src/data/          passage source content (generated file is gitignored)
src/feedback/      rules engine, optional LLM layer
src/state/         localStorage, progress derivation, the state hook
src/index.css      the whole design system
```

Runtime dependencies: `react`, `react-dom`, `lucide-react` for icons, and three self-hosted variable
fonts from `@fontsource-variable` (Inter for UI, Plus Jakarta Sans for display, JetBrains Mono for
numbers). Fonts are bundled rather than fetched from a CDN so the app keeps working offline and no
request leaks to a third party. Styling is Tailwind v4 with a CSS-first `@theme`. The charts are
hand-rolled SVG, because a charting library brings its own visual language and the report needs to
read calmly.

---

## A note on the design

Application-shell layout: a dark rail on the left, content on the right, the pattern people already
know from every tool they use for work. Practice puts the level list beside the reading stage; the
report puts the measurements in a sticky rail beside the passage. Umber carries the whole product —
one brand colour against warm neutrals, quiet chrome, 1px borders, typography doing the hierarchy.

While you are actually reading, the rail and every other affordance disappear and the whole viewport
goes dark. The passage, the line and one pace dial are all that is left. No score, no warnings, no
colour flipping. You already know when a word is hard.

Two rules underneath all of it, and they are load-bearing:

**No red anywhere.** Not a token, not a hex value. Attention is amber; the hard-onset band is clay.
Marking a person's own speech in the colour of an error is a statement about the person.

**Nothing celebratory fires for fluency.** Points, ranks, medals and confetti all come from
`src/lib/gamify.ts`, which can only see sessions finished, minutes spoken and days shown up — it has
no access to pace, pauses or onsets, and there is a test asserting a bumpy session scores exactly the
same as a smooth one. A reward you cannot control punishes you at random.
