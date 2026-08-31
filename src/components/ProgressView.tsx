import { useMemo } from 'react';
import {
  Award,
  CalendarDays,
  Clock,
  Layers,
  Lock,
  Mic,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { AppState } from '../types';
import { PASSAGES } from '../data/passages.generated';
import { BADGES, localDateKey } from '../state/storage';
import { standingFor } from '../lib/gamify';
import { levelTheme } from '../lib/levels';
import { useCountUp } from '../lib/useCountUp';
import { Sparkline } from './Charts';
import { formatDate, formatTotalPractice } from '../lib/format';

const CALENDAR_DAYS = 182;

/**
 * Progress.
 *
 * Everything counted here is something the person controls: sessions, minutes,
 * levels reached, days shown up. There is no fluency score, no leaderboard and
 * no streak that can break, because fluency varies day to day for reasons that
 * have nothing to do with effort.
 */
export function ProgressView({ state }: { state: AppState }) {
  const { sessions, progress } = state;

  const standing = useMemo(() => standingFor(sessions), [sessions]);
  const calendar = useMemo(() => buildCalendar(progress.practiceDays), [progress.practiceDays]);
  const shownPoints = useCountUp(standing.points, 1000);

  const byPassage = useMemo(() => {
    const map = new Map<string, typeof sessions>();
    for (const session of sessions) {
      const list = map.get(session.passageId) ?? [];
      list.push(session);
      map.set(session.passageId, list);
    }
    return Array.from(map.entries())
      .filter(([, list]) => list.length >= 2)
      .sort((a, b) => b[1].length - a[1].length);
  }, [sessions]);

  const recent = useMemo(
    () => [...sessions].sort((a, b) => b.timestamp - a.timestamp).slice(0, 8),
    [sessions],
  );

  if (sessions.length === 0) {
    return (
      <div className="mx-auto w-full max-w-[1180px] flex-1 px-4 py-7 sm:px-7 lg:py-10">
        <div className="grid place-items-center rounded-panel border border-dashed border-sand-300 bg-white px-6 py-20 text-center">
          <span className="grid size-12 place-items-center rounded-2xl bg-umber-100 text-umber-500">
            <TrendingUp size={22} />
          </span>
          <h2 className="mt-4 text-[20px]">Nothing here yet</h2>
          <p className="mt-2 max-w-sm text-[13.5px] leading-relaxed text-sand-500">
            Finish one session and this page fills up: points, days, medals and levels. Not how
            fluent you were — how much you turned up.
          </p>
        </div>
      </div>
    );
  }

  const levelsReached = new Set(sessions.map((s) => s.level)).size;

  return (
    <div className="mx-auto w-full max-w-[1180px] flex-1 px-4 py-7 sm:px-7 lg:py-10">
      <header className="mb-6 animate-rise">
        <p className="eyebrow">Progress</p>
        <h1 className="mt-1.5 text-[26px] leading-tight sm:text-[30px]">What you have put in</h1>
      </header>

      <div className="grid items-start gap-6 lg:grid-cols-[1fr_336px]">
        <div className="flex flex-col gap-5">
          {/* --- Headline --- */}
          <section className="relative overflow-hidden rounded-panel bg-sand-950 p-6 animate-rise sm:p-7">
            <div
              className="pointer-events-none absolute -right-24 -top-28 size-72 rounded-full opacity-35 blur-3xl"
              style={{ background: 'var(--color-umber-500)' }}
            />
            <div className="relative flex flex-wrap items-center gap-7">
              <RankRing progress={standing.progress} rank={standing.rank} />
              <div className="min-w-0 flex-1">
                <p className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.11em] text-umber-300">
                  <Sparkles size={13} />
                  {standing.rankName}
                </p>
                <p className="mt-2 font-display text-[38px] font-extrabold leading-none tracking-[-0.04em] text-white tabular-nums">
                  {shownPoints.toLocaleString()}
                </p>
                <p className="mt-1 text-[13.5px] text-sand-400">practice points</p>
                <p className="mt-3 max-w-md text-[13px] leading-relaxed text-sand-500">
                  {standing.toNextRank} more to reach rank {standing.rank + 1}. Earned for sessions
                  finished, minutes spoken and days you showed up — never for how the speech came
                  out.
                </p>
              </div>
            </div>
          </section>

          {/* --- Counters --- */}
          <div className="grid grid-cols-2 gap-4 stagger lg:grid-cols-4">
            <Counter Icon={Mic} value={String(sessions.length)} label="Sessions" />
            <Counter
              Icon={Clock}
              value={formatTotalPractice(progress.totalPracticeMs)}
              label="Time spoken"
            />
            <Counter
              Icon={CalendarDays}
              value={String(progress.practiceDays.length)}
              label="Days practised"
            />
            <Counter Icon={Layers} value={`${levelsReached}/6`} label="Levels reached" />
          </div>

          {/* --- Calendar --- */}
          <section className="panel animate-rise">
            <div className="card-head">
              <CalendarDays size={15} className="text-umber-500" />
              <span className="card-title">Practice calendar</span>
              <span className="ml-auto text-[12px] text-sand-400">Last six months</span>
            </div>
            <div className="p-5">
              <div
                className="grid grid-flow-col grid-rows-7 gap-[3px] overflow-x-auto pb-1"
                role="img"
                aria-label={`Practised on ${progress.practiceDays.length} days in the last six months`}
              >
                {calendar.map((cell) => (
                  <span
                    key={cell.key}
                    title={
                      cell.practised
                        ? `Practised on ${formatDate(cell.timestamp)}`
                        : formatDate(cell.timestamp)
                    }
                    className={`size-3 rounded-[3px] ${
                      cell.future
                        ? 'bg-transparent'
                        : cell.practised
                          ? 'bg-umber-500'
                          : 'bg-sand-200'
                    }`}
                  />
                ))}
              </div>
              <p className="mt-4 text-[12.5px] text-sand-500">
                Gaps are not failures. Nothing here breaks if you miss a day.
              </p>
            </div>
          </section>

          {/* --- Trends --- */}
          {byPassage.length > 0 && (
            <section className="panel animate-rise">
              <div className="card-head">
                <TrendingUp size={15} className="text-umber-500" />
                <span className="card-title">Passages you keep coming back to</span>
              </div>
              <table className="w-full text-[13.5px]">
                <thead>
                  <tr className="border-b border-sand-200">
                    <th className="px-5 py-2.5 text-left text-[10.5px] font-bold uppercase tracking-[0.1em] text-sand-400">
                      Passage
                    </th>
                    <th className="px-2 py-2.5 text-left text-[10.5px] font-bold uppercase tracking-[0.1em] text-sand-400">
                      Times
                    </th>
                    <th className="px-2 py-2.5 text-left text-[10.5px] font-bold uppercase tracking-[0.1em] text-sand-400">
                      Pace over time
                    </th>
                    <th className="px-5 py-2.5 text-right text-[10.5px] font-bold uppercase tracking-[0.1em] text-sand-400">
                      Last read
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-sand-200">
                  {byPassage.map(([passageId, list]) => {
                    const passage = PASSAGES.find((p) => p.id === passageId);
                    const ordered = [...list].sort((a, b) => a.timestamp - b.timestamp);
                    return (
                      <tr key={passageId}>
                        <td className="px-5 py-3 font-medium text-sand-800">
                          {passage?.title ?? passageId}
                        </td>
                        <td className="px-2 py-3 font-mono tabular-nums text-sand-500">
                          {list.length}
                        </td>
                        <td className="px-2 py-3">
                          <Sparkline values={ordered.map((s) => s.metrics.syllableRate)} />
                        </td>
                        <td className="px-5 py-3 text-right font-mono text-[12.5px] tabular-nums text-sand-400">
                          {formatDate(ordered[ordered.length - 1].timestamp)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </section>
          )}
        </div>

        {/* ============================ Rail ============================ */}
        <aside className="flex flex-col gap-5">
          <section className="panel animate-rise">
            <div className="card-head">
              <Award size={15} className="text-umber-500" />
              <span className="card-title">Medals</span>
              <span className="ml-auto font-mono text-[11.5px] tabular-nums text-sand-400">
                {progress.badges.length}/{BADGES.length}
              </span>
            </div>
            <div className="divide-y divide-sand-200">
              {BADGES.map((badge) => {
                const earned = progress.badges.includes(badge.id);
                return (
                  <div key={badge.id} className="flex items-center gap-3 px-5 py-3">
                    <span
                      className={`grid size-9 shrink-0 place-items-center rounded-full ${
                        earned
                          ? 'bg-gradient-to-b from-umber-300 to-umber-500 text-white shadow-[0_4px_10px_-4px_rgba(142,80,44,0.8)]'
                          : 'bg-sand-100 text-sand-300'
                      }`}
                    >
                      {earned ? <Award size={16} /> : <Lock size={14} />}
                    </span>
                    <div className="min-w-0">
                      <p
                        className={`font-display text-[13.5px] font-bold tracking-tight ${
                          earned ? 'text-sand-900' : 'text-sand-400'
                        }`}
                      >
                        {badge.name}
                      </p>
                      <p className="text-[11.5px] leading-snug text-sand-400">{badge.description}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="panel animate-rise">
            <div className="card-head">
              <Clock size={15} className="text-umber-500" />
              <span className="card-title">Recent sessions</span>
            </div>
            <div className="divide-y divide-sand-200">
              {recent.map((session) => {
                const theme = levelTheme(session.level);
                return (
                  <div key={session.id} className="flex items-center gap-3 px-5 py-3">
                    <span
                      className="grid size-8 shrink-0 place-items-center rounded-lg"
                      style={{ background: theme.tint, color: theme.accent }}
                    >
                      <theme.Icon size={15} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] font-medium text-sand-800">
                        {PASSAGES.find((p) => p.id === session.passageId)?.title ?? session.passageId}
                      </p>
                      <p className="font-mono text-[11px] tabular-nums text-sand-400">
                        {formatDate(session.timestamp)}
                      </p>
                    </div>
                    <span className="font-mono text-[12.5px] tabular-nums text-sand-500">
                      {session.metrics.syllableRate.toFixed(1)}
                    </span>
                  </div>
                );
              })}
            </div>
          </section>

          <p className="rounded-card border border-sand-200 bg-white p-4 text-[12.5px] leading-relaxed text-sand-500">
            There is no fluency score on this page, and there never will be. You cannot control
            whether today is a good speech day. You can control whether you practised.
          </p>
        </aside>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------- */

function Counter({ Icon, value, label }: { Icon: LucideIcon; value: string; label: string }) {
  return (
    <div className="card p-4">
      <span className="grid size-8 place-items-center rounded-lg bg-umber-100 text-umber-600">
        <Icon size={15} />
      </span>
      <p className="mt-3 font-display text-[24px] font-extrabold leading-none tracking-[-0.035em] tabular-nums">
        {value}
      </p>
      <p className="mt-1 text-[12px] text-sand-500">{label}</p>
    </div>
  );
}

function RankRing({ progress, rank }: { progress: number; rank: number }) {
  const size = 116;
  const stroke = 9;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;

  return (
    <div className="relative grid shrink-0 place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} aria-hidden="true">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="rgba(255,255,255,0.1)"
          strokeWidth={stroke}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--color-umber-400)"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - progress)}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
          style={{ transition: 'stroke-dashoffset 1s cubic-bezier(.22,.8,.3,1)' }}
        />
      </svg>
      <span className="absolute text-center">
        <b className="block font-display text-[26px] font-extrabold leading-none tracking-[-0.03em] text-white tabular-nums">
          {rank}
        </b>
        <span className="text-[10px] font-bold uppercase tracking-[0.11em] text-sand-500">rank</span>
      </span>
    </div>
  );
}

type CalendarCell = { key: string; timestamp: number; practised: boolean; future: boolean };

function buildCalendar(practiceDays: string[]): CalendarCell[] {
  const practised = new Set(practiceDays);
  const today = new Date();
  today.setHours(12, 0, 0, 0);

  const start = new Date(today);
  start.setDate(start.getDate() - CALENDAR_DAYS);
  const weekday = (start.getDay() + 6) % 7;
  start.setDate(start.getDate() - weekday);

  const cells: CalendarCell[] = [];
  const cursor = new Date(start);
  while (cursor <= today || cells.length % 7 !== 0) {
    const key = localDateKey(cursor.getTime());
    cells.push({
      key,
      timestamp: cursor.getTime(),
      practised: practised.has(key),
      future: cursor > today,
    });
    cursor.setDate(cursor.getDate() + 1);
  }
  return cells;
}
