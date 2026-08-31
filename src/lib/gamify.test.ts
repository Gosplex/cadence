import { describe, expect, it } from 'vitest';
import type { SessionRecord, SessionMetrics } from '../types';
import { pointsFor, pointsForRank, standingFor } from './gamify';

const metrics: SessionMetrics = {
  syllableRate: 4,
  paceSeries: [],
  paceDriftPct: 0,
  pauses: [],
  onsets: [],
  breathGroups: [],
  f0Median: 120,
  f0DriftPct: 0,
  speechMs: 60_000,
  syllableCount: 240,
  pauseClassificationAvailable: true,
};

const session = (timestamp: number, durationMs = 60_000): SessionRecord => ({
  id: `s-${timestamp}`,
  passageId: 'l4-harbour',
  level: 4,
  timestamp,
  durationMs,
  metrics,
  environment: { noiseFloorDb: -60, sampleRate: 48000 },
});

const day = 86_400_000;

describe('practice points', () => {
  it('is zero with no history', () => {
    expect(pointsFor([])).toBe(0);
  });

  it('rewards a session, its minutes, and turning up on a new day', () => {
    expect(pointsFor([session(0)])).toBe(75); // 25 + 10 + 40
  });

  it('does not pay the new-day bonus twice on the same day', () => {
    const twice = pointsFor([session(0), session(3_600_000)]);
    const acrossDays = pointsFor([session(0), session(day)]);
    expect(acrossDays).toBeGreaterThan(twice);
  });

  it('never depends on how the speech came out', () => {
    const fluent = { ...session(0), metrics: { ...metrics, pauses: [] } };
    const bumpy = {
      ...session(0),
      metrics: {
        ...metrics,
        paceDriftPct: 80,
        pauses: Array.from({ length: 20 }, () => ({
          startMs: 0,
          durationMs: 900,
          classification: 'unexpected' as const,
          confidence: 'high' as const,
          nearestWordIndex: 3,
          evidence: ['long pause', 'hard start afterwards'],
        })),
      },
    };
    expect(pointsFor([bumpy])).toBe(pointsFor([fluent]));
  });
});

describe('ranks', () => {
  it('starts everyone at rank one', () => {
    expect(standingFor([]).rank).toBe(1);
    expect(standingFor([]).progress).toBe(0);
  });

  it('climbs with sustained practice', () => {
    const many = Array.from({ length: 40 }, (_, i) => session(i * day));
    expect(standingFor(many).rank).toBeGreaterThan(3);
  });

  it('needs progressively more for each rank', () => {
    const steps = [2, 3, 4, 5].map((r) => pointsForRank(r) - pointsForRank(r - 1));
    for (let i = 1; i < steps.length; i += 1) expect(steps[i]).toBeGreaterThan(steps[i - 1]);
  });

  it('always reports a fraction between zero and one', () => {
    for (const n of [0, 1, 5, 25, 120]) {
      const s = standingFor(Array.from({ length: n }, (_, i) => session(i * day)));
      expect(s.progress).toBeGreaterThanOrEqual(0);
      expect(s.progress).toBeLessThanOrEqual(1);
    }
  });
});
