import { useEffect, useRef, useState } from 'react';
import { clamp } from '../lib/format';

/**
 * The two live instruments.
 *
 * Neither shows a score or a threshold being crossed. The meter says the
 * microphone can hear you; the dial says where your pace is sitting. Being
 * outside the target band is drawn in exactly the same weight as being inside
 * it — no colour flip, no warning state.
 */

export function VolumeMeter({
  level,
  noiseFloorFraction,
  dark = false,
}: {
  level: number;
  noiseFloorFraction: number;
  dark?: boolean;
}) {
  return (
    <div className="min-w-0 flex-1">
      <p
        className={`mb-2 text-[10.5px] font-bold uppercase tracking-[0.11em] ${
          dark ? 'text-white/45' : 'text-sand-400'
        }`}
      >
        Input level
      </p>
      <div
        className={`relative h-2 overflow-hidden rounded-full ${
          dark ? 'bg-white/12' : 'bg-sand-200'
        }`}
      >
        <div
          className="h-full origin-left rounded-full bg-gradient-to-r from-umber-400 to-umber-500 transition-transform duration-75 ease-linear"
          style={{ transform: `scaleX(${clamp(level, 0, 1)})` }}
          aria-hidden="true"
        />
        <div
          className={`absolute inset-y-0 w-px ${dark ? 'bg-white/45' : 'bg-sand-400'}`}
          style={{ left: `${clamp(noiseFloorFraction, 0, 1) * 100}%` }}
          aria-hidden="true"
          title="Room noise measured before you started"
        />
      </div>
    </div>
  );
}

const DIAL_MAX = 7; // syllables per second
const SWEEP = 156; // degrees

export function PaceDial({
  pace,
  range,
  dark = false,
}: {
  pace: number;
  range: [number, number];
  dark?: boolean;
}) {
  const [shown, setShown] = useState(0);
  const raf = useRef(0);
  const target = useRef(0);
  target.current = pace;

  useEffect(() => {
    const step = () => {
      raf.current = requestAnimationFrame(step);
      setShown((current) => current + (target.current - current) * 0.1);
    };
    raf.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf.current);
  }, []);

  const size = 92;
  const cx = size / 2;
  const cy = size / 2 + 13;
  const radius = 34;

  const angleFor = (value: number) => -SWEEP / 2 + (clamp(value, 0, DIAL_MAX) / DIAL_MAX) * SWEEP;

  const point = (angleDeg: number, r: number) => {
    const radians = ((angleDeg - 90) * Math.PI) / 180;
    return [cx + r * Math.cos(radians), cy + r * Math.sin(radians)] as const;
  };

  const arc = (from: number, to: number, r: number) => {
    const [x1, y1] = point(from, r);
    const [x2, y2] = point(to, r);
    return `M ${x1} ${y1} A ${r} ${r} 0 0 1 ${x2} ${y2}`;
  };

  const [nx, ny] = point(angleFor(shown), radius - 4);
  const [bx, by] = point(angleFor(shown), 8);
  const inBand = pace >= range[0] && pace <= range[1];

  return (
    <div className="flex shrink-0 flex-col items-center">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <path
          d={arc(-SWEEP / 2, SWEEP / 2, radius)}
          fill="none"
          stroke={dark ? 'rgba(255,255,255,0.14)' : 'var(--color-sand-200)'}
          strokeWidth="7"
          strokeLinecap="round"
        />
        <path
          d={arc(angleFor(range[0]), angleFor(range[1]), radius)}
          fill="none"
          stroke="var(--color-jade-500)"
          strokeWidth="7"
          strokeLinecap="round"
        />
        <line
          x1={bx}
          y1={by}
          x2={nx}
          y2={ny}
          stroke={dark ? '#fff' : 'var(--color-sand-800)'}
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        <circle cx={cx} cy={cy} r="3.6" fill={dark ? '#fff' : 'var(--color-sand-800)'} />
      </svg>
      <p
        className={`-mt-1 font-display text-[15px] font-extrabold tabular-nums tracking-tight ${
          dark ? 'text-white' : 'text-sand-900'
        }`}
      >
        {pace > 0 ? pace.toFixed(1) : '—'}
      </p>
      <p
        className={`text-[10px] font-bold uppercase tracking-[0.11em] ${
          dark ? 'text-white/45' : 'text-sand-400'
        }`}
      >
        {inBand ? 'on target' : 'syll / sec'}
      </p>
    </div>
  );
}
