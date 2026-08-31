/**
 * Live tracking during recording.
 *
 * This is a lighter, causal version of the offline analysis: it can only look
 * backwards, so it uses a short refractory period instead of global peak
 * selection. Its numbers drive the pace needle and the passage highlight and
 * are never stored. The report is always computed by analysis.ts from the full
 * frame stream.
 */

import type { Frame } from '../types';

const RATE_WINDOW_MS = 5000;
const REFRACTORY_MS = 120;
const PROMINENCE_DB = 3;
const PROMINENCE_LOOKBACK_MS = 250;
const LEVEL_ATTACK = 0.35;
const LEVEL_RELEASE = 0.12;

export type LiveState = {
  /** 0..1, already smoothed. Drives the volume bar. */
  level: number;
  /** Syllables per second over the last few seconds, 0 before enough speech. */
  pace: number;
  syllableCount: number;
  elapsedMs: number;
  speaking: boolean;
};

export class LiveTracker {
  private silenceThreshold: number;
  private smoothed: { t: number; db: number }[] = [];
  private peakTimes: number[] = [];
  private speechFrameTimes: number[] = [];
  private level = 0;
  private lastT = 0;
  private frameIntervalMs = 512 / 48;

  constructor(silenceThreshold: number) {
    this.silenceThreshold = silenceThreshold;
  }

  reset(silenceThreshold?: number): void {
    if (silenceThreshold !== undefined) this.silenceThreshold = silenceThreshold;
    this.smoothed = [];
    this.peakTimes = [];
    this.speechFrameTimes = [];
    this.level = 0;
    this.lastT = 0;
  }

  push(frames: Frame[]): void {
    for (const frame of frames) {
      this.lastT = frame.tMs;

      if (this.smoothed.length >= 2) {
        this.frameIntervalMs = frame.tMs - this.smoothed[this.smoothed.length - 1].t;
      }

      const previous = this.smoothed.length ? this.smoothed[this.smoothed.length - 1].db : frame.dbfs;
      const db = previous * 0.5 + frame.dbfs * 0.5;
      this.smoothed.push({ t: frame.tMs, db });

      const isSpeech = frame.dbfs >= this.silenceThreshold && frame.zcr < 0.45;
      if (isSpeech) this.speechFrameTimes.push(frame.tMs);

      // Normalised level for the meter. -60 dBFS reads as empty, -6 as full.
      const target = clamp01((frame.dbfs + 60) / 54);
      const coefficient = target > this.level ? LEVEL_ATTACK : LEVEL_RELEASE;
      this.level += (target - this.level) * coefficient;

      this.detectPeak();
      this.trim(frame.tMs);
    }
  }

  /** Local maximum one frame back, with prominence and a refractory guard. */
  private detectPeak(): void {
    const n = this.smoothed.length;
    if (n < 3) return;
    const [a, b, c] = [this.smoothed[n - 3], this.smoothed[n - 2], this.smoothed[n - 1]];
    if (!(b.db >= a.db && b.db > c.db)) return;
    if (b.db < this.silenceThreshold + 4) return;

    const lookbackFrom = b.t - PROMINENCE_LOOKBACK_MS;
    let floor = Infinity;
    for (let i = n - 3; i >= 0 && this.smoothed[i].t >= lookbackFrom; i -= 1) {
      floor = Math.min(floor, this.smoothed[i].db);
    }
    if (!Number.isFinite(floor) || b.db - floor < PROMINENCE_DB) return;

    const last = this.peakTimes[this.peakTimes.length - 1];
    if (last !== undefined && b.t - last < REFRACTORY_MS) return;

    this.peakTimes.push(b.t);
  }

  private trim(now: number): void {
    const cutoff = now - RATE_WINDOW_MS * 2;
    while (this.smoothed.length && this.smoothed[0].t < cutoff) this.smoothed.shift();
    while (this.speechFrameTimes.length && this.speechFrameTimes[0] < now - RATE_WINDOW_MS) {
      this.speechFrameTimes.shift();
    }
    // Peak times are kept for the whole session: the passage highlight needs
    // the cumulative count, not a windowed one.
  }

  get state(): LiveState {
    const speechSeconds = (this.speechFrameTimes.length * this.frameIntervalMs) / 1000;
    const windowStart = this.lastT - RATE_WINDOW_MS;
    const recentPeaks = this.peakTimes.filter((t) => t >= windowStart).length;
    const pace = speechSeconds >= 0.75 ? recentPeaks / speechSeconds : 0;

    return {
      level: this.level,
      pace,
      syllableCount: this.peakTimes.length,
      elapsedMs: this.lastT,
      speaking: this.speechFrameTimes.length > 0 && this.lastT - this.speechFrameTimes[this.speechFrameTimes.length - 1] < 300,
    };
  }
}

/**
 * Map a running syllable count onto a word index.
 *
 * Two guards, both required by the spec: the highlight never moves backwards,
 * and it never jumps more than a few words at once. A highlight that stutters
 * backwards while someone is reading is worse than one that lags.
 */
export function advanceWordIndex(
  syllableStarts: number[],
  syllableCount: number,
  currentIndex: number,
  maxJump = 3,
): number {
  let target = 0;
  for (let i = 0; i < syllableStarts.length; i += 1) {
    if (syllableStarts[i] <= syllableCount) target = i;
    else break;
  }
  if (target <= currentIndex) return currentIndex;
  return Math.min(target, currentIndex + maxJump);
}

const clamp01 = (value: number) => Math.max(0, Math.min(1, value));
