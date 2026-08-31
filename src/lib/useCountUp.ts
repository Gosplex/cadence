import { useEffect, useRef, useState } from 'react';

/**
 * Animate a number up to its value once, on mount.
 *
 * Used only on the report's points figure and the progress totals — places
 * where the number is the reward. Never used on a measurement, where a
 * spinning digit would read as the app still deciding something about you.
 */
export function useCountUp(target: number, durationMs = 900): number {
  const [value, setValue] = useState(0);
  const frame = useRef(0);

  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      setValue(target);
      return;
    }

    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / durationMs);
      // Ease out cubic: fast to begin with, settles rather than stops.
      setValue(Math.round(target * (1 - (1 - t) ** 3)));
      if (t < 1) frame.current = requestAnimationFrame(step);
    };

    frame.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame.current);
  }, [target, durationMs]);

  return value;
}
