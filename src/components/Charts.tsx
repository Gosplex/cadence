import type { BreathGroup, Onset } from '../types';
import { ANALYSIS } from '../audio/analysis';

/**
 * Charts are hand-rolled SVG rather than a charting library.
 *
 * These are four small, static, opinionated figures. A library would bring its
 * own visual language — default palettes, gridlines, tooltips — and the point
 * of the report is that it reads calmly and matches the rest of the product.
 */

const PAD = { top: 14, right: 10, bottom: 24, left: 32 };

/* -------------------------------------------------------------------- */
/* Pace                                                                  */
/* -------------------------------------------------------------------- */

export function PaceChart({
  series,
  previousSeries,
  band,
  height = 170,
}: {
  series: number[];
  previousSeries?: number[];
  band: [number, number];
  height?: number;
}) {
  const width = 680;
  const points = series.length ? series : [0];
  const maxValue = Math.max(band[1] * 1.3, ...points, ...(previousSeries ?? []));
  const innerWidth = width - PAD.left - PAD.right;
  const innerHeight = height - PAD.top - PAD.bottom;

  const x = (i: number, length: number) =>
    PAD.left + (length <= 1 ? innerWidth / 2 : (i / (length - 1)) * innerWidth);
  const y = (value: number) => PAD.top + innerHeight - (value / maxValue) * innerHeight;

  const path = (values: number[]) =>
    values
      .map((v, i) => `${i === 0 ? 'M' : 'L'} ${x(i, values.length).toFixed(1)} ${y(v).toFixed(1)}`)
      .join(' ');

  const area =
    points.length > 1
      ? `${path(points)} L ${x(points.length - 1, points.length).toFixed(1)} ${(PAD.top + innerHeight).toFixed(1)} L ${PAD.left} ${(PAD.top + innerHeight).toFixed(1)} Z`
      : '';

  return (
    <svg
      className="block w-full overflow-visible"
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={`Pace over the session across ${series.length} seconds`}
      preserveAspectRatio="none"
    >
      <defs>
        <linearGradient id="pace-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--color-umber-500)" stopOpacity="0.18" />
          <stop offset="100%" stopColor="var(--color-umber-500)" stopOpacity="0" />
        </linearGradient>
      </defs>

      <rect
        x={PAD.left}
        y={y(band[1])}
        width={innerWidth}
        height={Math.max(2, y(band[0]) - y(band[1]))}
        fill="var(--color-jade-500)"
        opacity="0.1"
      />

      {[0, maxValue / 2, maxValue].map((tick) => (
        <g key={tick}>
          <line
            x1={PAD.left}
            y1={y(tick)}
            x2={width - PAD.right}
            y2={y(tick)}
            stroke="var(--color-sand-200)"
          />
          <text
            x={PAD.left - 8}
            y={y(tick) + 3.5}
            textAnchor="end"
            className="fill-sand-400 font-mono text-[10px] tabular-nums"
          >
            {tick.toFixed(1)}
          </text>
        </g>
      ))}

      {area && <path d={area} fill="url(#pace-fill)" />}

      {previousSeries && previousSeries.length > 1 && (
        <path
          d={path(previousSeries)}
          fill="none"
          stroke="var(--color-sand-300)"
          strokeWidth="2"
          strokeDasharray="4 5"
          strokeLinecap="round"
        />
      )}

      {points.length > 1 && (
        <path
          d={path(points)}
          fill="none"
          stroke="var(--color-umber-500)"
          strokeWidth="2.5"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      )}

      <text x={PAD.left} y={height - 6} className="fill-sand-400 font-mono text-[10px]">
        start
      </text>
      <text
        x={width - PAD.right}
        y={height - 6}
        textAnchor="end"
        className="fill-sand-400 font-mono text-[10px]"
      >
        end
      </text>
    </svg>
  );
}

/* -------------------------------------------------------------------- */
/* Onsets                                                                */
/* -------------------------------------------------------------------- */

const ONSET_ORDER = ['easy', 'moderate', 'hard'] as const;
const ONSET_LABEL = { easy: 'Eased in', moderate: 'In between', hard: 'Hard start' } as const;
const ONSET_COLOUR = {
  easy: 'var(--color-jade-500)',
  moderate: 'var(--color-steel-500)',
  hard: 'var(--color-clay-500)',
} as const;

export function OnsetHistogram({ onsets }: { onsets: Onset[] }) {
  const counts = ONSET_ORDER.map((band) => onsets.filter((o) => o.band === band).length);
  const total = counts.reduce((a, b) => a + b, 0);

  return (
    <div className="flex flex-col gap-3">
      {/* A stacked proportion bar reads faster than three columns when the
          question is "what share", which is the only question here. */}
      <div className="flex h-3 overflow-hidden rounded-full bg-sand-100">
        {ONSET_ORDER.map((band, i) =>
          counts[i] > 0 ? (
            <div
              key={band}
              className="h-full transition-[width] duration-700 ease-[cubic-bezier(0.22,0.8,0.3,1)]"
              style={{
                width: `${(counts[i] / Math.max(1, total)) * 100}%`,
                background: ONSET_COLOUR[band],
              }}
            />
          ) : null,
        )}
      </div>

      <div className="grid grid-cols-3 gap-2">
        {ONSET_ORDER.map((band, i) => (
          <div key={band}>
            <div className="flex items-center gap-1.5">
              <span
                className="size-2 shrink-0 rounded-full"
                style={{ background: ONSET_COLOUR[band] }}
              />
              <span className="font-display text-[17px] font-extrabold tabular-nums tracking-tight">
                {total > 0 ? Math.round((counts[i] / total) * 100) : 0}%
              </span>
            </div>
            <p className="mt-0.5 text-[11.5px] text-sand-500">{ONSET_LABEL[band]}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------- */
/* Breath groups                                                         */
/* -------------------------------------------------------------------- */

export function BreathChart({ groups }: { groups: BreathGroup[] }) {
  const width = 680;
  const height = 150;
  const innerWidth = width - PAD.left - PAD.right;
  const innerHeight = height - PAD.top - PAD.bottom;

  const max = Math.max(1, ...groups.map((g) => g.syllables));
  const slot = innerWidth / Math.max(1, groups.length);
  const barWidth = Math.min(40, slot * 0.6);

  return (
    <svg
      className="block w-full overflow-visible"
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={`Syllables per breath across ${groups.length} breath groups`}
      preserveAspectRatio="none"
    >
      <line
        x1={PAD.left}
        y1={PAD.top + innerHeight}
        x2={width - PAD.right}
        y2={PAD.top + innerHeight}
        stroke="var(--color-sand-200)"
      />
      {[0, max].map((tick) => (
        <text
          key={tick}
          x={PAD.left - 8}
          y={PAD.top + innerHeight - (tick / max) * (innerHeight - 8) + 3.5}
          textAnchor="end"
          className="fill-sand-400 font-mono text-[10px] tabular-nums"
        >
          {tick}
        </text>
      ))}
      {groups.map((group, i) => {
        const barHeight = (group.syllables / max) * (innerHeight - 8);
        const cx = PAD.left + slot * i + slot / 2;
        const shortOfAir = group.terminalDecayDb > ANALYSIS.terminalDecayFlagDb;
        return (
          <g key={i}>
            <rect
              x={cx - barWidth / 2}
              y={PAD.top + innerHeight - barHeight}
              width={barWidth}
              height={Math.max(2, barHeight)}
              rx="4"
              fill={shortOfAir ? 'var(--color-amber-500)' : 'var(--color-umber-300)'}
            >
              <title>
                {`Breath ${i + 1}: ${group.syllables} syllables over ${(group.durationMs / 1000).toFixed(1)}s` +
                  (shortOfAir ? ` — dropped ${group.terminalDecayDb.toFixed(0)} dB at the end` : '')}
              </title>
            </rect>
            {shortOfAir && (
              <line
                x1={cx - barWidth / 2}
                y1={PAD.top + innerHeight + 5}
                x2={cx + barWidth / 2}
                y2={PAD.top + innerHeight + 5}
                stroke="var(--color-amber-500)"
                strokeWidth="2.5"
                strokeLinecap="round"
              />
            )}
          </g>
        );
      })}
      <text x={PAD.left} y={height - 4} className="fill-sand-400 font-mono text-[10px]">
        first breath
      </text>
      <text
        x={width - PAD.right}
        y={height - 4}
        textAnchor="end"
        className="fill-sand-400 font-mono text-[10px]"
      >
        last breath
      </text>
    </svg>
  );
}

/* -------------------------------------------------------------------- */
/* Sparkline                                                             */
/* -------------------------------------------------------------------- */

export function Sparkline({ values, width = 92, height = 26 }: { values: number[]; width?: number; height?: number }) {
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const path = values
    .map((value, i) => {
      const x = (i / (values.length - 1)) * (width - 3) + 1.5;
      const y = height - 3 - ((value - min) / span) * (height - 6);
      return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(' ');
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
      <path
        d={path}
        fill="none"
        stroke="var(--color-umber-400)"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
