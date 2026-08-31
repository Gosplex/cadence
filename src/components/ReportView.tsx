import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  AudioLines,
  Gauge,
  Headphones,
  Lightbulb,
  Music2,
  Pause,
  PenLine,
  RotateCw,
  Sparkles,
  TrendingUp,
  Wind,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { AppState, Passage, SessionRecord } from '../types';
import { PASSAGES } from '../data/passages.generated';
import { ANALYSIS } from '../audio/analysis';
import {
  NOTHING_STOOD_OUT,
  hardOnsetRatio,
  observationsFor,
  summaryLine,
  unexpectedPauses,
} from '../feedback/rules';
import { buildPayload, requestSummary } from '../feedback/llm';
import { environmentsComparable, localDateKey, previousSessionFor } from '../state/storage';
import { pointsForSession, standingFor } from '../lib/gamify';
import { levelTheme } from '../lib/levels';
import { useCountUp } from '../lib/useCountUp';
import { PassageText } from './PassageText';
import { BreathChart, OnsetHistogram, PaceChart } from './Charts';
import { Confetti } from './Confetti';
import { formatDuration, formatRelativeDay, formatSignedPct } from '../lib/format';

type Props = {
  session: SessionRecord;
  state: AppState;
  onPracticeAgain: () => void;
  onDone: () => void;
};

export function ReportView({ session, state, onPracticeAgain, onDone }: Props) {
  const passage = useMemo<Passage>(
    () => PASSAGES.find((p) => p.id === session.passageId) ?? PASSAGES[0],
    [session.passageId],
  );

  const metrics = session.metrics;
  const theme = levelTheme(passage.level);
  const previous = useMemo(
    () => previousSessionFor(state, session.passageId, session.id),
    [state, session],
  );

  const observations = useMemo(() => observationsFor(metrics, passage), [metrics, passage]);
  const summary = useMemo(() => summaryLine(metrics, passage), [metrics, passage]);

  const blocks = unexpectedPauses(metrics);
  const highConfidence = blocks.filter((p) => p.confidence === 'high').length;
  const medianBreath = medianOf(metrics.breathGroups.map((g) => g.syllables));
  const shortOfAir = metrics.breathGroups.filter(
    (g) => g.terminalDecayDb > ANALYSIS.terminalDecayFlagDb,
  ).length;
  const comparable = previous ? environmentsComparable(session, previous) : true;

  // Points come from effort alone — see lib/gamify.ts.
  const today = localDateKey(session.timestamp);
  const firstOfDay =
    state.sessions.filter((s) => localDateKey(s.timestamp) === today && s.id !== session.id)
      .length === 0;
  const earned = pointsForSession(session, firstOfDay);
  const standing = standingFor(state.sessions);
  const shownPoints = useCountUp(earned, 800);

  return (
    <div className="mx-auto w-full max-w-[1180px] flex-1 px-4 py-7 sm:px-7 lg:py-10">
      <Confetti />

      <header className="mb-6 flex flex-wrap items-start gap-4 animate-rise">
        <button type="button" className="btn btn-secondary btn-sm" onClick={onDone}>
          <ArrowLeft size={15} />
          Levels
        </button>
        <div className="min-w-0">
          <p className="eyebrow">Session report</p>
          <h1 className="mt-1 text-[24px] leading-tight sm:text-[28px]">{passage.title}</h1>
          <p className="mt-1 text-[13.5px] text-sand-500">
            {formatRelativeDay(session.timestamp)} · {formatDuration(session.durationMs)} · level{' '}
            {passage.level} · {theme.name}
          </p>
        </div>
        <button type="button" className="btn btn-primary ml-auto" onClick={onPracticeAgain}>
          <RotateCw size={16} />
          Read it again
        </button>
      </header>

      <div className="grid items-start gap-6 lg:grid-cols-[1fr_336px]">
        {/* ============================ Main ============================ */}
        <div className="flex flex-col gap-5">
          {/* --- What happened --- */}
          <section className="panel animate-rise">
            <div className="card-head">
              <Sparkles size={15} className="text-umber-500" />
              <span className="card-title">What happened</span>
            </div>
            <div className="p-5">
              <p className="font-display text-[16.5px] font-semibold leading-snug tracking-[-0.015em] text-sand-900">
                {summary}
              </p>

              <div className="mt-4 flex flex-col gap-2.5">
                {observations.length > 0 ? (
                  observations.map((observation) => (
                    <div
                      key={observation.id}
                      className="flex gap-3 rounded-card border border-sand-200 bg-sand-50 p-3.5"
                    >
                      <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-umber-100 text-umber-600">
                        <Lightbulb size={14} />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-[14px] font-semibold text-sand-900">
                          {observation.finding}
                        </span>
                        <span className="mt-0.5 block text-[13.5px] leading-relaxed text-sand-500">
                          {observation.suggestion}
                        </span>
                      </span>
                    </div>
                  ))
                ) : (
                  <p className="rounded-card border border-sand-200 bg-sand-50 p-3.5 text-[13.5px] leading-relaxed text-sand-500">
                    {NOTHING_STOOD_OUT}
                  </p>
                )}
              </div>
            </div>
          </section>

          <LlmNote session={session} passage={passage} state={state} />

          {/* --- The passage --- */}
          <section className="panel animate-rise">
            <div className="card-head">
              <AudioLines size={15} className="text-umber-500" />
              <span className="card-title">Where things happened</span>
            </div>
            <PassageText passage={passage} mode="report" onsets={metrics.onsets} pauses={metrics.pauses} />
            <div className="border-t border-sand-200 px-5 py-3.5">
              {metrics.pauseClassificationAvailable ? (
                <div className="flex flex-wrap gap-4 text-[12px] font-medium text-sand-500">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="font-bold text-clay-500">⌄</span> unexpected pause
                  </span>
                  <Swatch colour="var(--color-clay-500)" label="hard start" />
                  <Swatch colour="var(--color-steel-500)" label="in between" />
                  <Swatch colour="var(--color-jade-500)" label="eased in" />
                </div>
              ) : (
                <p className="text-[12.5px] leading-relaxed text-sand-500">
                  This was unscripted, so there is no expected-pause map to compare against. Pauses
                  were measured but not classified. Word beginnings and breathing are measured as
                  normal.
                </p>
              )}
            </div>
          </section>

          {/* --- Pace --- */}
          <section className="panel animate-rise">
            <div className="card-head">
              <TrendingUp size={15} className="text-umber-500" />
              <span className="card-title">Pace across the reading</span>
              <span className="ml-auto text-[12px] text-sand-400">
                {previous && comparable
                  ? `Dashed: ${formatRelativeDay(previous.timestamp)}`
                  : 'Green band is the target'}
              </span>
            </div>
            <div className="p-5">
              <PaceChart
                series={metrics.paceSeries}
                previousSeries={previous && comparable ? previous.metrics.paceSeries : undefined}
                band={passage.targetPaceRange}
              />
            </div>
          </section>

          <div className="grid gap-5 sm:grid-cols-2">
            <section className="panel animate-rise">
              <div className="card-head">
                <Gauge size={15} className="text-umber-500" />
                <span className="card-title">How you started words</span>
              </div>
              <div className="p-5">
                <OnsetHistogram onsets={metrics.onsets} />
                <p className="mt-4 text-[12.5px] leading-relaxed text-sand-500">
                  Easing into a sound rather than hitting it is what therapists call easy onset.
                </p>
              </div>
            </section>

            <section className="panel animate-rise">
              <div className="card-head">
                <Wind size={15} className="text-umber-500" />
                <span className="card-title">Breathing</span>
              </div>
              <div className="p-5">
                {metrics.breathGroups.length > 0 ? (
                  <>
                    <BreathChart groups={metrics.breathGroups} />
                    <p className="mt-3 text-[12.5px] leading-relaxed text-sand-500">
                      Each bar is one breath. Amber means it faded before the end.
                    </p>
                  </>
                ) : (
                  <p className="text-[13px] text-sand-500">
                    Not enough continuous speech to pick out breath groups.
                  </p>
                )}
              </div>
            </section>
          </div>
        </div>

        {/* ============================ Rail ============================ */}
        <aside className="flex flex-col gap-5 lg:sticky lg:top-6">
          {/* --- Reward --- */}
          <section className="relative overflow-hidden rounded-panel bg-sand-950 p-5 animate-pop-in">
            <div
              className="pointer-events-none absolute -right-16 -top-20 size-56 rounded-full opacity-40 blur-3xl"
              style={{ background: 'var(--color-umber-500)' }}
            />
            <div className="relative">
              <p className="text-[11px] font-bold uppercase tracking-[0.11em] text-sand-500">
                Session complete
              </p>
              <p className="mt-1.5 font-display text-[42px] font-extrabold leading-none tracking-[-0.045em] text-white tabular-nums">
                +{shownPoints}
              </p>
              <p className="mt-1 text-[13px] text-sand-400">
                practice points · {firstOfDay ? 'first today' : 'another one down'}
              </p>

              <div className="mt-5 border-t border-white/10 pt-4">
                <div className="flex items-baseline justify-between">
                  <span className="font-display text-[13.5px] font-bold text-white">
                    Rank {standing.rank}
                  </span>
                  <span className="font-mono text-[11.5px] tabular-nums text-sand-500">
                    {standing.toNextRank} to go
                  </span>
                </div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full rounded-full bg-umber-400 transition-[width] duration-1000 ease-[cubic-bezier(0.22,0.8,0.3,1)]"
                    style={{ width: `${standing.progress * 100}%` }}
                  />
                </div>
                <p className="mt-2 text-[12px] text-sand-500">{standing.rankName}</p>
              </div>
            </div>
          </section>

          {/* --- Numbers --- */}
          <section className="panel animate-rise">
            <div className="card-head">
              <span className="card-title">Measurements</span>
            </div>
            <div className="divide-y divide-sand-200">
              <Metric
                Icon={Gauge}
                label="Pace"
                value={metrics.syllableRate.toFixed(1)}
                unit="syll/s"
                note={`Target ${passage.targetPaceRange[0]}–${passage.targetPaceRange[1]}. Estimated, not counted.`}
              />
              <Metric
                Icon={TrendingUp}
                label="Pace change"
                value={formatSignedPct(metrics.paceDriftPct)}
                note="Last third against the first third."
              />
              {metrics.pauseClassificationAvailable ? (
                <Metric
                  Icon={Pause}
                  label="Unexpected pauses"
                  value={String(blocks.length)}
                  note={
                    blocks.length === 0
                      ? 'Every pause landed where the punctuation suggested.'
                      : `${highConfidence} had more than one corroborating signal.`
                  }
                />
              ) : (
                <Metric
                  Icon={Pause}
                  label="Pauses"
                  value={String(metrics.pauses.length)}
                  note="Gaps of a quarter second or longer."
                />
              )}
              <Metric
                Icon={AudioLines}
                label="Hard starts"
                value={`${Math.round(hardOnsetRatio(metrics) * 100)}%`}
                note={`${metrics.onsets.filter((o) => o.band === 'hard').length} of ${metrics.onsets.length} word beginnings.`}
              />
              <Metric
                Icon={Wind}
                label="Per breath"
                value={String(medianBreath)}
                unit="syll"
                note={
                  shortOfAir > 0
                    ? `${shortOfAir} of ${metrics.breathGroups.length} breaths trailed off.`
                    : `Across ${metrics.breathGroups.length} breath groups.`
                }
              />
              <Metric
                Icon={Music2}
                label="Pitch"
                value={metrics.f0DriftPct > ANALYSIS.f0RiseFlagPct ? 'Rising' : 'Steady'}
                note="Tension often shows up here first."
              />
            </div>
          </section>

          {/* --- Comparison --- */}
          <section className="panel animate-rise">
            <div className="card-head">
              <span className="card-title">Compared with last time</span>
            </div>
            <div className="p-5">
              {!previous ? (
                <p className="text-[13px] leading-relaxed text-sand-500">
                  First go at &ldquo;{passage.title}&rdquo;. Read it again another day and the two
                  sit side by side here.
                </p>
              ) : !comparable ? (
                <div className="flex gap-2.5 rounded-card border border-amber-500/30 bg-amber-100 p-3.5 text-[12.5px] leading-relaxed text-umber-800">
                  <Headphones size={16} className="mt-0.5 shrink-0 text-amber-600" />
                  <span>
                    Your last reading of this passage was recorded somewhere much quieter or louder
                    — room noise differs by more than 10 dB, so the two are not comparable and have
                    been left uncompared.
                  </span>
                </div>
              ) : (
                <>
                  <table className="w-full text-[13px]">
                    <thead>
                      <tr className="border-b border-sand-200">
                        <th className="pb-2 text-left text-[10.5px] font-bold uppercase tracking-[0.1em] text-sand-400">
                          Measure
                        </th>
                        <th className="pb-2 text-right text-[10.5px] font-bold uppercase tracking-[0.1em] text-sand-400">
                          Then
                        </th>
                        <th className="pb-2 text-right text-[10.5px] font-bold uppercase tracking-[0.1em] text-sand-400">
                          Now
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-sand-200">
                      <Row
                        label="Pace"
                        then={previous.metrics.syllableRate.toFixed(1)}
                        now={metrics.syllableRate.toFixed(1)}
                      />
                      <Row
                        label="Unexpected pauses"
                        then={String(unexpectedPauses(previous.metrics).length)}
                        now={String(blocks.length)}
                      />
                      <Row
                        label="Hard starts"
                        then={`${Math.round(hardOnsetRatio(previous.metrics) * 100)}%`}
                        now={`${Math.round(hardOnsetRatio(metrics) * 100)}%`}
                      />
                      <Row
                        label="Per breath"
                        then={String(medianOf(previous.metrics.breathGroups.map((g) => g.syllables)))}
                        now={String(medianBreath)}
                      />
                    </tbody>
                  </table>
                  <p className="mt-3.5 text-[12px] leading-relaxed text-sand-500">
                    Numbers move for all sorts of reasons — sleep, the room, the day you have had.
                    One pair of readings is not a trend.
                  </p>
                </>
              )}
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------- */

function Swatch({ colour, label }: { colour: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="h-[3px] w-4 rounded-full" style={{ background: colour }} />
      {label}
    </span>
  );
}

function Metric({
  Icon,
  label,
  value,
  unit,
  note,
}: {
  Icon: LucideIcon;
  label: string;
  value: string;
  unit?: string;
  note?: string;
}) {
  return (
    <div className="flex gap-3 px-5 py-3.5">
      <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-lg bg-sand-100 text-sand-500">
        <Icon size={14} />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-[12.5px] font-medium text-sand-500">{label}</span>
          <span className="font-display text-[19px] font-extrabold tabular-nums tracking-[-0.03em] text-sand-900">
            {value}
            {unit && <span className="ml-1 text-[11.5px] font-semibold text-sand-400">{unit}</span>}
          </span>
        </div>
        {note && <p className="mt-0.5 text-[11.5px] leading-relaxed text-sand-400">{note}</p>}
      </div>
    </div>
  );
}

function Row({ label, then, now }: { label: string; then: string; now: string }) {
  return (
    <tr>
      <td className="py-2.5 text-sand-600">{label}</td>
      <td className="py-2.5 text-right font-mono text-[12.5px] tabular-nums text-sand-400">{then}</td>
      <td className="py-2.5 text-right font-mono text-[12.5px] font-semibold tabular-nums text-sand-900">
        {now}
      </td>
    </tr>
  );
}

/**
 * The optional written note. Never blocking: the rest of the report is already
 * complete while this loads, and every failure collapses to one quiet line.
 */
function LlmNote({
  session,
  passage,
  state,
}: {
  session: SessionRecord;
  passage: Passage;
  state: AppState;
}) {
  const [status, setStatus] = useState<'off' | 'loading' | 'done' | 'failed'>('off');
  const [text, setText] = useState('');
  const [reason, setReason] = useState('');

  const enabled = state.settings.llmEnabled && Boolean(state.settings.apiKey);

  useEffect(() => {
    if (!enabled) {
      setStatus('off');
      return;
    }

    const controller = new AbortController();
    setStatus('loading');

    const history = state.sessions
      .filter((s) => s.passageId === session.passageId && s.id !== session.id)
      .sort((a, b) => a.timestamp - b.timestamp);

    void requestSummary(
      state.settings.apiKey as string,
      buildPayload(session, passage, history),
      controller.signal,
    ).then((result) => {
      if (controller.signal.aborted) return;
      if (result.ok) {
        setText(result.text);
        setStatus('done');
      } else {
        setReason(result.reason);
        setStatus('failed');
      }
    });

    return () => controller.abort();
  }, [enabled, passage, session, state.sessions, state.settings.apiKey]);

  if (status === 'off') return null;

  return (
    <section className="panel animate-rise">
      <div className="card-head">
        <PenLine size={15} className="text-umber-500" />
        <span className="card-title">Written summary</span>
        <span className="ml-auto text-[12px] text-sand-400">Numbers only. No audio leaves this device.</span>
      </div>
      <div className="p-5">
        {status === 'loading' && (
          <div className="relative h-16 overflow-hidden rounded-lg bg-sand-100">
            <div className="absolute inset-y-0 w-1/3 animate-sheen bg-gradient-to-r from-transparent via-white/70 to-transparent" />
          </div>
        )}
        {status === 'done' && <p className="text-[14.5px] leading-relaxed text-sand-700">{text}</p>}
        {status === 'failed' && (
          <p className="text-[13px] leading-relaxed text-sand-500">
            The written summary is unavailable: {reason} Everything above was worked out on your
            device and is unaffected.
          </p>
        )}
      </div>
    </section>
  );
}

function medianOf(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}
