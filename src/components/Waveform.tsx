import { useEffect, useRef } from 'react';

type Props = {
  analyser: AnalyserNode | null;
  active: boolean;
  restingLabel: string;
  /** Focus mode inverts the palette and lights the trace up. */
  dark?: boolean;
};

const HISTORY_COLUMNS = 320;

/**
 * The line.
 *
 * A scrolling envelope read straight from the AnalyserNode on
 * requestAnimationFrame. It is the one continuously moving thing in the
 * interface and it carries no judgement: amplitude only, no thresholds drawn
 * on it, no marks appearing mid-sentence.
 *
 * Canvas rather than a charting library — this runs every frame while somebody
 * is mid-sentence, and a dropped frame here is visible in a way a dropped
 * frame in a static chart is not.
 */
export function Waveform({ analyser, active, restingLabel, dark = false }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const historyRef = useRef<Float32Array>(new Float32Array(HISTORY_COLUMNS));
  const frameRef = useRef<number>(0);

  useEffect(() => {
    if (!active) historyRef.current.fill(0);
  }, [active]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext('2d');
    if (!context) return;

    const baseline = dark ? 'rgba(255,255,255,0.14)' : '#e8e2da';
    const buffer = analyser ? new Uint8Array(analyser.fftSize) : null;
    const history = historyRef.current;

    let width = 0;
    let height = 0;

    const resize = () => {
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      width = rect.width;
      height = rect.height;
      canvas.width = Math.max(1, Math.round(width * ratio));
      canvas.height = Math.max(1, Math.round(height * ratio));
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
    };

    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);

    const draw = () => {
      frameRef.current = requestAnimationFrame(draw);

      if (active && analyser && buffer) {
        analyser.getByteTimeDomainData(buffer);
        let peak = 0;
        for (let i = 0; i < buffer.length; i += 1) {
          const value = Math.abs(buffer[i] - 128) / 128;
          if (value > peak) peak = value;
        }
        history.copyWithin(0, 1);
        history[history.length - 1] = peak;
      }

      context.clearRect(0, 0, width, height);

      const mid = height / 2;
      const columnWidth = width / history.length;
      const maxAmplitude = height * 0.4;

      // The resting rule. Always drawn, so the line exists before you speak.
      context.strokeStyle = baseline;
      context.lineWidth = 1;
      context.beginPath();
      context.moveTo(0, mid + 0.5);
      context.lineTo(width, mid + 0.5);
      context.stroke();

      if (!active) return;

      // One horizontal gradient across the whole trace, so it reads as a
      // single continuous object rather than a row of separate bars.
      const gradient = context.createLinearGradient(0, 0, width, 0);
      if (dark) {
        gradient.addColorStop(0, '#d9b596');
        gradient.addColorStop(0.55, '#c48e66');
        gradient.addColorStop(1, '#dfa23a');
      } else {
        gradient.addColorStop(0, '#8e502c');
        gradient.addColorStop(0.55, '#a9663c');
        gradient.addColorStop(1, '#c48e66');
      }

      context.save();
      if (dark) {
        context.shadowColor = 'rgba(217, 181, 150, 0.5)';
        context.shadowBlur = 12;
      }
      context.beginPath();
      for (let i = 0; i < history.length; i += 1) {
        const x = i * columnWidth;
        const amplitude = Math.max(0.5, history[i] * maxAmplitude);
        context.moveTo(x, mid - amplitude);
        context.lineTo(x, mid + amplitude);
      }
      context.strokeStyle = gradient;
      context.lineWidth = Math.max(1.4, columnWidth * 0.58);
      context.lineCap = 'round';
      context.stroke();
      context.restore();
    };

    frameRef.current = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(frameRef.current);
      observer.disconnect();
    };
  }, [analyser, active, dark]);

  return (
    <div className={`relative h-[120px] ${dark ? '' : 'bg-sand-50'}`}>
      <canvas ref={canvasRef} className="block h-full w-full" aria-hidden="true" />
      {!active && (
        <div
          className={`pointer-events-none absolute inset-0 grid place-items-center text-[12.5px] font-medium ${
            dark ? 'text-white/45' : 'text-sand-400'
          }`}
        >
          {restingLabel}
        </div>
      )}
    </div>
  );
}
