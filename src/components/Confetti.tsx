import { useEffect, useMemo, useState } from 'react';

/**
 * Confetti.
 *
 * Fires when a session is finished, and for nothing else. Never for a low
 * pause count, never for a fast reading, never for a "good" session — the
 * reward is for having done the thing, which is the only part anyone controls.
 *
 * Hidden entirely under prefers-reduced-motion.
 */

const COLOURS = [
  'var(--color-umber-400)',
  'var(--color-umber-500)',
  'var(--color-amber-500)',
  'var(--color-jade-500)',
  'var(--color-clay-500)',
  'var(--color-umber-200)',
];

export function Confetti({ pieces = 38, duration = 2400 }: { pieces?: number; duration?: number }) {
  const [visible, setVisible] = useState(true);

  const bits = useMemo(
    () =>
      Array.from({ length: pieces }, (_, i) => ({
        left: Math.random() * 100,
        delay: Math.random() * 500,
        fall: 1500 + Math.random() * 1300,
        colour: COLOURS[i % COLOURS.length],
        spin: `${(Math.random() > 0.5 ? 1 : -1) * (360 + Math.random() * 540)}deg`,
        width: 5 + Math.random() * 5,
      })),
    [pieces],
  );

  useEffect(() => {
    const id = window.setTimeout(() => setVisible(false), duration + 900);
    return () => window.clearTimeout(id);
  }, [duration]);

  if (visible === false) return null;

  return (
    <div
      className="pointer-events-none fixed inset-0 z-[60] overflow-hidden motion-reduce:hidden"
      aria-hidden="true"
    >
      {bits.map((bit, i) => (
        <i
          key={i}
          className="absolute -top-8 block rounded-[2px] animate-drop"
          style={{
            left: `${bit.left}%`,
            width: bit.width,
            height: bit.width * 2.2,
            background: bit.colour,
            animationDuration: `${bit.fall}ms`,
            animationDelay: `${bit.delay}ms`,
            ['--spin' as string]: bit.spin,
          }}
        />
      ))}
    </div>
  );
}
