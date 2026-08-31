import { useMemo } from 'react';
import {
  ArrowRight,
  AudioLines,
  BookOpen,
  Check,
  Gauge,
  Music2,
  Pause,
  ShieldCheck,
  Sparkles,
  Timer,
  TrendingUp,
  WifiOff,
  Wind,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { LEVELS } from '../lib/levels';

type Props = {
  onStart: () => void;
  hasHistory: boolean;
};

/**
 * Landing page.
 *
 * No sign-up, no email capture, no pricing, no testimonials. Somebody deciding
 * whether to trust this needs three things: what it measures, what it does
 * while they are speaking, and where their voice goes. One button, straight
 * into practice.
 */
export function LandingView({ onStart, hasHistory }: Props) {
  const bars = useMemo(buildEnvelope, []);
  const cta = hasHistory ? 'Back to practice' : 'Start practising';

  return (
    <div className="flex-1">
      {/* ============================= Hero ============================= */}
      <section className="relative overflow-hidden">
        <div className="pointer-events-none absolute inset-0 grid-noise opacity-60" />

        <div className="relative mx-auto w-full max-w-[1100px] px-5 pb-16 pt-16 sm:pt-24">
          <div className="mx-auto max-w-3xl text-center">
            <span className="inline-flex items-center gap-2 rounded-full border border-sand-200 bg-white px-3.5 py-1.5 text-[12px] font-semibold text-sand-600 shadow-xs animate-fade">
              <Sparkles size={13} className="text-umber-500" />
              No account · Nothing uploaded · Free
            </span>

            <h1 className="mt-6 text-[40px] leading-[1.04] tracking-[-0.035em] sm:text-[58px] animate-rise">
              Read out loud.
              <br />
              <span className="text-umber-600">See what really happened.</span>
            </h1>

            <p className="mx-auto mt-5 max-w-xl text-[16px] leading-relaxed text-sand-500 sm:text-[17.5px] animate-rise">
              Cadence listens while you read a passage, then shows you where you paused, how you
              started each word, how your pace moved and how far you got on one breath. While you
              are actually reading, it says nothing at all.
            </p>

            <div className="mt-8 flex flex-wrap items-center justify-center gap-3 animate-rise">
              <button type="button" className="btn btn-primary btn-lg" onClick={onStart}>
                {cta}
                <ArrowRight size={17} />
              </button>
              <a className="btn btn-secondary btn-lg" href="#how">
                How it works
              </a>
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-[12.5px] font-medium text-sand-500">
              <Badge Icon={ShieldCheck} label="Audio never stored" />
              <Badge Icon={WifiOff} label="Works offline" />
              <Badge Icon={Timer} label="Two minutes a go" />
            </div>
          </div>

          {/* The product, shown rather than described. */}
          <figure className="relative mx-auto mt-14 max-w-3xl overflow-hidden rounded-[22px] bg-sand-950 p-5 shadow-pop sm:p-7">
            <div
              className="pointer-events-none absolute -right-24 -top-28 size-72 rounded-full opacity-35 blur-3xl"
              style={{ background: 'var(--color-umber-500)' }}
            />

            <div className="relative flex items-center gap-2.5">
              <span className="grid size-8 place-items-center rounded-lg bg-white/8 text-umber-300">
                <BookOpen size={15} />
              </span>
              <div className="min-w-0">
                <p className="font-display text-[13.5px] font-bold text-white">The window seat</p>
                <p className="text-[11.5px] text-white/40">Level 3 · Simple sentences</p>
              </div>
              <span className="ml-auto inline-flex items-center gap-2 rounded-full bg-white/8 px-3 py-1 font-mono text-[11.5px] tabular-nums text-white/70">
                <span className="size-1.5 animate-breathe rounded-full bg-clay-500" />
                0:48
              </span>
            </div>

            <p className="relative mt-6 font-display text-[19px] font-medium leading-[1.7] tracking-[-0.015em] text-white/35 sm:text-[24px]">
              <span className="text-white/85">The window was open all morning.</span>{' '}
              <span className="rounded-[3px] bg-amber-500 px-1 text-sand-950 shadow-[0_0_24px_rgba(223,162,58,0.45)]">
                A slow wind
              </span>{' '}
              moved the yellow curtain. Rain arrived around noon.
            </p>

            <div className="relative mt-7 h-20">
              <svg viewBox="0 0 800 80" preserveAspectRatio="none" className="block h-full w-full overflow-visible">
                <defs>
                  <linearGradient id="hero-wave" x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0%" stopColor="#d9b596" />
                    <stop offset="55%" stopColor="#c48e66" />
                    <stop offset="100%" stopColor="#dfa23a" />
                  </linearGradient>
                </defs>
                <line x1="0" y1="40" x2="800" y2="40" stroke="rgba(255,255,255,.12)" strokeWidth="1" />
                {bars.map((amplitude, i) => {
                  const w = 800 / bars.length;
                  const h = Math.max(2, amplitude * 68);
                  return (
                    <rect
                      key={i}
                      x={i * w + w * 0.2}
                      y={40 - h / 2}
                      width={w * 0.6}
                      height={h}
                      rx={w * 0.3}
                      fill="url(#hero-wave)"
                      className="origin-center animate-pop-in"
                      style={{ animationDelay: `${140 + i * 8}ms` }}
                    />
                  );
                })}
              </svg>
            </div>

            <div className="relative mt-5 flex flex-wrap gap-x-7 gap-y-2 border-t border-white/10 pt-4 font-mono text-[11px] uppercase tracking-[0.09em] text-white/35">
              <span>
                Pace <b className="ml-1.5 font-sans text-[13px] tracking-normal text-white">3.6/s</b>
              </span>
              <span>
                Breath <b className="ml-1.5 font-sans text-[13px] tracking-normal text-white">12 syll</b>
              </span>
              <span>
                Hard starts <b className="ml-1.5 font-sans text-[13px] tracking-normal text-white">18%</b>
              </span>
            </div>
          </figure>
        </div>
      </section>

      {/* ========================= While reading ========================= */}
      <section id="how" className="mx-auto w-full max-w-[1100px] px-5 py-16 sm:py-20">
        <div className="mx-auto max-w-2xl text-center">
          <p className="eyebrow">While you read</p>
          <h2 className="mt-2 text-[27px] leading-tight sm:text-[34px]">
            Three things move. None of them are grading you.
          </h2>
        </div>

        <div className="mt-10 grid gap-4 stagger sm:grid-cols-3">
          <Feature
            Icon={AudioLines}
            title="The line follows your voice"
            body="A live trace under the passage. Amplitude only — no thresholds drawn on it, no marks appearing mid-sentence."
          />
          <Feature
            Icon={BookOpen}
            title="The words keep your place"
            body="The passage lights up as you go. If it drifts, tap the word you are really on and it snaps back."
          />
          <Feature
            Icon={Gauge}
            title="One pace dial, and that is it"
            body="Where your speed sits against the passage target. Outside the band looks exactly like inside it."
          />
        </div>

        <blockquote className="mx-auto mt-8 max-w-3xl rounded-panel bg-sand-950 p-7 text-center font-display text-[18px] font-semibold leading-relaxed tracking-[-0.02em] text-white sm:p-9 sm:text-[22px]">
          No score on screen. No warnings. No colour flipping when something goes wrong. You already
          know when a word is hard — being told about it mid-sentence only makes the next one harder.
        </blockquote>
      </section>

      {/* =========================== Measures =========================== */}
      <section className="border-y border-sand-200 bg-white">
        <div className="mx-auto w-full max-w-[1100px] px-5 py-16 sm:py-20">
          <div className="mx-auto max-w-2xl text-center">
            <p className="eyebrow">Afterwards</p>
            <h2 className="mt-2 text-[27px] leading-tight sm:text-[34px]">
              Six things, measured from the sound itself.
            </h2>
            <p className="mt-4 text-[15px] leading-relaxed text-sand-500">
              No speech recognition anywhere. Cadence already knows the passage, which is how it can
              tell a pause that belongs to the punctuation from one that does not.
            </p>
          </div>

          <div className="mt-10 grid gap-4 stagger sm:grid-cols-2 lg:grid-cols-3">
            <Feature
              Icon={Gauge}
              title="Pace"
              body="Syllables per second across the reading, and whether you sped up as you went. Most people do."
            />
            <Feature
              Icon={Pause}
              title="Pauses"
              body="Every gap over a quarter second, and whether it landed where the punctuation suggested."
            />
            <Feature
              Icon={AudioLines}
              title="Word beginnings"
              body="How fast the volume climbs at the start of each word. Easing in is the skill therapists call easy onset."
            />
            <Feature
              Icon={Wind}
              title="Breathing"
              body="How many syllables you got from one breath, and which breaths faded before the end."
            />
            <Feature
              Icon={Music2}
              title="Pitch"
              body="Whether your voice climbed across the passage. Tension often shows up here before anywhere else."
            />
            <Feature
              Icon={TrendingUp}
              title="Last time"
              body="The same passage beside your previous go — and a refusal to compare if the two rooms were too different."
            />
          </div>
        </div>
      </section>

      {/* ============================ Levels ============================ */}
      <section className="mx-auto w-full max-w-[1100px] px-5 py-16 sm:py-20">
        <div className="mx-auto max-w-2xl text-center">
          <p className="eyebrow">Six levels</p>
          <h2 className="mt-2 text-[27px] leading-tight sm:text-[34px]">
            Unlocked by turning up, not by performing.
          </h2>
          <p className="mt-4 text-[15px] leading-relaxed text-sand-500">
            Three sessions opens the next one, however those sessions went. And if you would rather
            not start at the beginning, everything unlocks on request.
          </p>
        </div>

        <div className="mt-10 grid gap-3 stagger sm:grid-cols-2 lg:grid-cols-3">
          {LEVELS.map((level) => (
            <div key={level.n} className="card flex items-center gap-3.5 p-4">
              <span
                className="grid size-11 shrink-0 place-items-center rounded-[13px]"
                style={{ background: level.tint, color: level.accent }}
              >
                <level.Icon size={19} />
              </span>
              <div className="min-w-0">
                <p className="font-display text-[14px] font-bold tracking-tight">
                  <span className="mr-1.5 font-mono text-[11.5px] font-semibold text-sand-400">
                    {String(level.n).padStart(2, '0')}
                  </span>
                  {level.name}
                </p>
                <p className="mt-0.5 text-[12.5px] leading-snug text-sand-500">{level.tagline}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ============================ Trust ============================= */}
      <section className="border-t border-sand-200 bg-white">
        <div className="mx-auto grid w-full max-w-[1100px] gap-6 px-5 py-16 sm:py-20 lg:grid-cols-2">
          <div className="relative overflow-hidden rounded-panel bg-sand-950 p-7 sm:p-9">
            <div
              className="pointer-events-none absolute -left-20 -top-24 size-64 rounded-full opacity-30 blur-3xl"
              style={{ background: 'var(--color-umber-500)' }}
            />
            <div className="relative">
              <span className="grid size-10 place-items-center rounded-xl bg-white/8 text-umber-300">
                <ShieldCheck size={19} />
              </span>
              <h2 className="mt-4 text-[24px] text-white sm:text-[27px]">Your voice goes nowhere.</h2>
              <p className="mt-3 text-[14px] leading-relaxed text-sand-400">
                The analysis runs in your browser, on your device. There is no server to send
                anything to, and the recording lives in memory while you read and is gone by the
                time the report appears.
              </p>
              <ul className="mt-5 flex flex-col gap-2.5">
                {[
                  'No account, no email, no sign-in',
                  'No audio stored, ever, anywhere',
                  'Works offline once the page has loaded',
                  'Export your history and take it with you',
                ].map((item) => (
                  <li key={item} className="flex items-start gap-2.5 text-[13.5px] text-sand-300">
                    <span className="mt-0.5 grid size-4 shrink-0 place-items-center rounded-full bg-umber-500/25 text-umber-300">
                      <Check size={10} strokeWidth={3} />
                    </span>
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="rounded-panel border border-sand-200 p-7 sm:p-9">
            <span className="grid size-10 place-items-center rounded-xl bg-sand-100 text-sand-500">
              <Sparkles size={19} />
            </span>
            <h2 className="mt-4 text-[24px] sm:text-[27px]">What this is not.</h2>
            <p className="mt-3 text-[14px] leading-relaxed text-sand-500">
              Cadence measures acoustics. It counts syllables by picking peaks out of the energy
              envelope and finds pauses by watching the level fall.
            </p>
            <ul className="mt-5 flex flex-col gap-2.5">
              {[
                'Pace and syllable counts are estimates, good for trends',
                'A long gap is a candidate, and the report says candidate',
                'Pause classification is off for unscripted speaking',
                'It does not diagnose anything or rate severity',
                'It is not a substitute for a speech and language therapist',
              ].map((item) => (
                <li key={item} className="flex items-start gap-2.5 text-[13.5px] text-sand-600">
                  <span className="mt-0.5 grid size-4 shrink-0 place-items-center rounded-full bg-sand-100 text-sand-400">
                    <Check size={10} strokeWidth={3} />
                  </span>
                  {item}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* ============================ Close ============================= */}
      <section className="mx-auto w-full max-w-[1100px] px-5 py-20 text-center">
        <h2 className="mx-auto max-w-xl text-[30px] leading-tight sm:text-[38px]">
          Pick a passage and read it out loud.
        </h2>
        <p className="mx-auto mt-4 max-w-md text-[15px] leading-relaxed text-sand-500">
          Two minutes a session. The first one measures your room before it measures anything else.
        </p>
        <button type="button" className="btn btn-primary btn-lg mt-7" onClick={onStart}>
          {cta}
          <ArrowRight size={17} />
        </button>
      </section>
    </div>
  );
}

/* -------------------------------------------------------------------- */

function Badge({ Icon, label }: { Icon: LucideIcon; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <Icon size={14} className="text-sand-400" />
      {label}
    </span>
  );
}

function Feature({ Icon, title, body }: { Icon: LucideIcon; title: string; body: string }) {
  return (
    <article className="card p-5 transition-all duration-300 hover:-translate-y-1 hover:shadow-lift">
      <span className="grid size-11 place-items-center rounded-[13px] bg-umber-100 text-umber-600">
        <Icon size={19} />
      </span>
      <h3 className="mt-4 text-[15.5px] font-bold tracking-tight">{title}</h3>
      <p className="mt-1.5 text-[13.5px] leading-relaxed text-sand-500">{body}</p>
    </article>
  );
}

/**
 * A speech-shaped envelope rather than a decorative squiggle: raised-cosine
 * bumps grouped into words, with real gaps between them and one longer gap
 * where a breath would go.
 */
function buildEnvelope(): number[] {
  const words = [2, 1, 3, 1, 2, 2, 1, 3, 2, 1, 2];
  const bars: number[] = [];

  bars.push(...Array(2).fill(0.04));

  words.forEach((syllables, wordIndex) => {
    for (let s = 0; s < syllables; s += 1) {
      const width = 6;
      const strength = 0.58 + 0.38 * Math.sin(wordIndex * 1.7 + s * 0.9);
      for (let i = 0; i < width; i += 1) {
        const bump = 0.5 - 0.5 * Math.cos((i / (width - 1)) * Math.PI * 2);
        bars.push(Math.max(0.07, bump * strength));
      }
    }
    bars.push(...Array(wordIndex === 5 ? 7 : 2).fill(0.04));
  });

  return bars;
}
