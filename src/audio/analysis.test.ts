/**
 * Synthetic validation.
 *
 * Without labelled speech data, the only way to know the extractors are right
 * is to feed them signals whose properties are known by construction and
 * assert they come back out. Every fixture here is generated, not recorded.
 *
 * Frames are synthesised directly rather than being run through the worklet:
 * the worklet's job is turning samples into frames, and this suite is testing
 * what happens to the frames afterwards.
 */

import { describe, expect, it } from 'vitest';
import type { Frame, Passage } from '../types';
import {
  analyseSession,
  bandForSharpness,
  detectSyllablePeaks,
  frameIntervalMs,
  pauseTolerance,
  segmentFrames,
  silenceThresholdFrom,
  totalSpeechMs,
  wordIndexForSyllable,
} from './analysis';

const DT = 512 / 48; // 10.667 ms, the real hop at 48 kHz
const SILENCE_DB = -70;
const SPEECH_DB = -22;

/** Build a frame stream from a script of segments described in milliseconds. */
function buildFrames(
  script: { kind: 'speech' | 'silence'; ms: number; db?: number; f0?: number }[],
): Frame[] {
  const frames: Frame[] = [];
  let t = 0;
  for (const part of script) {
    const count = Math.round(part.ms / DT);
    for (let i = 0; i < count; i += 1) {
      const speech = part.kind === 'speech';
      frames.push({
        tMs: t,
        dbfs: part.db ?? (speech ? SPEECH_DB : SILENCE_DB),
        zcr: speech ? 0.08 : 0.02,
        f0: speech ? (part.f0 ?? 120) : 0,
        f0Confidence: speech ? 0.8 : 0,
        centroid: speech ? 1400 : 0,
      });
      t += DT;
    }
  }
  return frames;
}

/** Speech with a known number of energy peaks, one per syllable. */
function syllabicSpeech(syllables: number, syllableMs: number, options?: { f0?: number }): Frame[] {
  const frames: Frame[] = [];
  const perSyllable = Math.round(syllableMs / DT);
  let t = 0;
  for (let s = 0; s < syllables; s += 1) {
    for (let i = 0; i < perSyllable; i += 1) {
      // A raised cosine per syllable: one clean maximum, ~14 dB of swing.
      const phase = (i / perSyllable) * Math.PI * 2;
      const db = SPEECH_DB - 7 + 7 * Math.cos(phase - Math.PI);
      frames.push({
        tMs: t,
        dbfs: db,
        zcr: 0.08,
        f0: options?.f0 ?? 120,
        f0Confidence: 0.8,
        centroid: 1400,
      });
      t += DT;
    }
  }
  return frames;
}

function shift(frames: Frame[], offsetMs: number): Frame[] {
  return frames.map((f) => ({ ...f, tMs: f.tMs + offsetMs }));
}

function concat(...groups: Frame[][]): Frame[] {
  const out: Frame[] = [];
  let t = 0;
  for (const group of groups) {
    if (group.length === 0) continue;
    out.push(...shift(group, t));
    t = out[out.length - 1].tMs + DT;
  }
  return out;
}

const passage = (overrides: Partial<Passage> = {}): Passage => ({
  id: 'test',
  level: 4,
  title: 'Test passage',
  blurb: '',
  text: '',
  words: Array.from({ length: 20 }, (_, i) => ({ text: `word${i}`, syllables: 1 })),
  syllableStarts: Array.from({ length: 20 }, (_, i) => i),
  breathPoints: [],
  expectedPauses: [10],
  totalSyllables: 20,
  targetPaceRange: [3, 4.5],
  ...overrides,
});

/* ==================================================================== */

describe('frame interval', () => {
  it('recovers the hop from the frame stream rather than assuming it', () => {
    const frames = buildFrames([{ kind: 'speech', ms: 1000 }]);
    expect(frameIntervalMs(frames)).toBeCloseTo(DT, 3);
  });

  it('falls back safely on a stream too short to measure', () => {
    expect(frameIntervalMs([])).toBeGreaterThan(0);
  });
});

describe('noise floor calibration', () => {
  it('places the threshold 8 dB above a measured floor', () => {
    const frames = buildFrames([{ kind: 'silence', ms: 1000, db: -52 }]);
    expect(silenceThresholdFrom(frames)).toBeCloseTo(-44, 1);
  });

  it('never lets a very quiet room push the threshold below -50 dBFS', () => {
    const frames = buildFrames([{ kind: 'silence', ms: 1000, db: -95 }]);
    expect(silenceThresholdFrom(frames)).toBe(-50);
  });

  it('adapts upward in a noisy room instead of using a fixed value', () => {
    const quiet = silenceThresholdFrom(buildFrames([{ kind: 'silence', ms: 1000, db: -70 }]));
    const noisy = silenceThresholdFrom(buildFrames([{ kind: 'silence', ms: 1000, db: -38 }]));
    expect(noisy).toBeGreaterThan(quiet);
    expect(noisy).toBeCloseTo(-30, 1);
  });
});

describe('segmentation', () => {
  const threshold = -50;

  it('recovers a silence gap of known length', () => {
    const frames = buildFrames([
      { kind: 'speech', ms: 1000 },
      { kind: 'silence', ms: 800 },
      { kind: 'speech', ms: 1000 },
    ]);
    const segments = segmentFrames(frames, threshold);
    const pauses = segments.filter((s) => s.kind === 'pause');
    expect(pauses).toHaveLength(1);
    expect(pauses[0].durationMs).toBeGreaterThan(750);
    expect(pauses[0].durationMs).toBeLessThan(850);
  });

  it('ignores a gap shorter than 250 ms, because that is a stop closure', () => {
    const frames = buildFrames([
      { kind: 'speech', ms: 800 },
      { kind: 'silence', ms: 120 },
      { kind: 'speech', ms: 800 },
    ]);
    const segments = segmentFrames(frames, threshold);
    expect(segments.filter((s) => s.kind === 'pause')).toHaveLength(0);
    expect(segments.filter((s) => s.kind === 'speech')).toHaveLength(1);
  });

  it('ignores a speech blip shorter than 50 ms', () => {
    const frames = buildFrames([
      { kind: 'silence', ms: 600 },
      { kind: 'speech', ms: 30 },
      { kind: 'silence', ms: 600 },
      { kind: 'speech', ms: 500 },
    ]);
    const segments = segmentFrames(frames, threshold);
    expect(segments.filter((s) => s.kind === 'speech')).toHaveLength(1);
  });

  it('does not treat a fricative as silence despite its low energy', () => {
    const frames = buildFrames([{ kind: 'speech', ms: 1000 }]);
    // Quiet, but with the high zero-crossing rate of an /s/.
    const withFricative = frames.map((f, i) =>
      i > 30 && i < 60 ? { ...f, dbfs: -58, zcr: 0.4 } : f,
    );
    const segments = segmentFrames(withFricative, threshold);
    expect(segments.filter((s) => s.kind === 'pause')).toHaveLength(0);
  });

  it('trims leading and trailing silence', () => {
    const frames = buildFrames([
      { kind: 'silence', ms: 1500 },
      { kind: 'speech', ms: 900 },
      { kind: 'silence', ms: 1500 },
    ]);
    const segments = segmentFrames(frames, threshold);
    expect(segments).toHaveLength(1);
    expect(segments[0].kind).toBe('speech');
  });

  it('measures total speech time to within a frame or two', () => {
    const frames = buildFrames([
      { kind: 'speech', ms: 1000 },
      { kind: 'silence', ms: 600 },
      { kind: 'speech', ms: 1000 },
    ]);
    expect(totalSpeechMs(segmentFrames(frames, threshold))).toBeGreaterThan(1950);
    expect(totalSpeechMs(segmentFrames(frames, threshold))).toBeLessThan(2080);
  });
});

describe('syllable detection', () => {
  it('recovers a known syllable count from a synthesised envelope', () => {
    const frames = syllabicSpeech(12, 250);
    const segments = segmentFrames(frames, -50);
    const peaks = detectSyllablePeaks(frames, segments);
    expect(peaks.length).toBeGreaterThanOrEqual(11);
    expect(peaks.length).toBeLessThanOrEqual(13);
  });

  it('does not count faster than physiology allows', () => {
    // 60 ms per syllable is roughly 16/sec — impossible; the 120 ms guard bites.
    const frames = syllabicSpeech(30, 60);
    const peaks = detectSyllablePeaks(frames, segmentFrames(frames, -50));
    const seconds = (frames[frames.length - 1].tMs - frames[0].tMs) / 1000;
    expect(peaks.length / seconds).toBeLessThanOrEqual(8.5);
  });

  it('finds nothing in silence', () => {
    const frames = buildFrames([{ kind: 'silence', ms: 3000 }]);
    expect(detectSyllablePeaks(frames, segmentFrames(frames, -50))).toHaveLength(0);
  });

  it('finds nothing in a flat continuous tone, which has no envelope peaks', () => {
    const frames = buildFrames([{ kind: 'speech', ms: 3000 }]);
    expect(detectSyllablePeaks(frames, segmentFrames(frames, -50))).toHaveLength(0);
  });
});

describe('pace', () => {
  it('reports a rate close to the constructed one', () => {
    // 20 syllables at 250 ms each = 4 per second.
    const frames = syllabicSpeech(20, 250);
    const metrics = analyseSession({ frames, passage: passage(), silenceThreshold: -50 });
    expect(metrics.syllableRate).toBeGreaterThan(3.5);
    expect(metrics.syllableRate).toBeLessThan(4.5);
  });

  it('detects speeding up across a passage', () => {
    const frames = concat(syllabicSpeech(14, 320), syllabicSpeech(24, 170));
    const metrics = analyseSession({ frames, passage: passage(), silenceThreshold: -50 });
    expect(metrics.paceDriftPct).toBeGreaterThan(20);
  });

  it('reports no drift for an even read', () => {
    const frames = syllabicSpeech(30, 240);
    const metrics = analyseSession({ frames, passage: passage(), silenceThreshold: -50 });
    expect(Math.abs(metrics.paceDriftPct)).toBeLessThan(20);
  });
});

describe('onset sharpness', () => {
  /** A speech burst that reaches full level after a known attack time. */
  function attack(attackMs: number, sustainMs: number): Frame[] {
    const frames: Frame[] = [];
    const attackFrames = Math.max(1, Math.round(attackMs / DT));
    const sustainFrames = Math.round(sustainMs / DT);
    let t = 0;
    for (let i = 0; i < attackFrames; i += 1) {
      const fraction = (i + 1) / attackFrames;
      const linear = 0.02 + fraction * 0.98;
      frames.push({
        tMs: t,
        dbfs: 20 * Math.log10(linear) + SPEECH_DB,
        zcr: 0.08,
        f0: 120,
        f0Confidence: 0.8,
        centroid: 1400,
      });
      t += DT;
    }
    for (let i = 0; i < sustainFrames; i += 1) {
      frames.push({ tMs: t, dbfs: SPEECH_DB, zcr: 0.08, f0: 120, f0Confidence: 0.8, centroid: 1400 });
      t += DT;
    }
    return frames;
  }

  it('bands a very fast attack as hard', () => {
    const frames = concat(buildFrames([{ kind: 'silence', ms: 500 }]), attack(15, 400));
    const metrics = analyseSession({ frames, passage: passage(), silenceThreshold: -50 });
    expect(metrics.onsets[0].band).toBe('hard');
  });

  it('bands a slow swell as easy', () => {
    const frames = concat(buildFrames([{ kind: 'silence', ms: 500 }]), attack(260, 400));
    const metrics = analyseSession({ frames, passage: passage(), silenceThreshold: -50 });
    expect(metrics.onsets[0].band).toBe('easy');
  });

  it('orders the bands consistently with the dB/sec thresholds', () => {
    expect(bandForSharpness(400)).toBe('hard');
    expect(bandForSharpness(180)).toBe('moderate');
    expect(bandForSharpness(60)).toBe('easy');
  });
});

describe('pause classification', () => {
  it('accepts a pause that lands where the punctuation is', () => {
    // Ten syllables, a pause, ten syllables. Expected pause sits at 10 of 20.
    const frames = concat(
      syllabicSpeech(10, 250),
      buildFrames([{ kind: 'silence', ms: 600 }]),
      syllabicSpeech(10, 250),
    );
    const metrics = analyseSession({ frames, passage: passage(), silenceThreshold: -50 });
    const classified = metrics.pauses.filter((p) => p.classification === 'grammatical');
    expect(classified.length).toBeGreaterThanOrEqual(1);
    expect(metrics.pauses.filter((p) => p.classification === 'unexpected')).toHaveLength(0);
  });

  it('flags a pause that lands nowhere near an expected position', () => {
    // Pause after 3 of 20 syllables, where nothing is expected.
    const frames = concat(
      syllabicSpeech(3, 250),
      buildFrames([{ kind: 'silence', ms: 700 }]),
      syllabicSpeech(17, 250),
    );
    const metrics = analyseSession({ frames, passage: passage(), silenceThreshold: -50 });
    expect(metrics.pauses.filter((p) => p.classification === 'unexpected').length).toBe(1);
  });

  it('widens tolerance for longer passages and never past the ceiling', () => {
    expect(pauseTolerance(40)).toBeCloseTo(0.06, 5);
    expect(pauseTolerance(120)).toBeGreaterThan(0.06);
    expect(pauseTolerance(2000)).toBeLessThanOrEqual(0.12);
  });

  it('refuses to classify unscripted speech at all', () => {
    const frames = concat(
      syllabicSpeech(5, 250),
      buildFrames([{ kind: 'silence', ms: 700 }]),
      syllabicSpeech(5, 250),
    );
    const metrics = analyseSession({
      frames,
      passage: passage({ isUnscripted: true, expectedPauses: [] }),
      silenceThreshold: -50,
    });
    expect(metrics.pauseClassificationAvailable).toBe(false);
    expect(metrics.pauses.every((p) => p.classification === 'unclassified')).toBe(true);
  });
});

describe('breath groups', () => {
  it('splits on pauses at or above 400 ms and not below', () => {
    const frames = concat(
      syllabicSpeech(8, 250),
      buildFrames([{ kind: 'silence', ms: 700 }]),
      syllabicSpeech(8, 250),
      buildFrames([{ kind: 'silence', ms: 300 }]),
      syllabicSpeech(8, 250),
    );
    const metrics = analyseSession({ frames, passage: passage(), silenceThreshold: -50 });
    expect(metrics.breathGroups).toHaveLength(2);
  });

  it('detects energy falling away at the end of a breath', () => {
    const strong = syllabicSpeech(8, 250);
    const fading = strong.map((f, i) =>
      i > strong.length * 0.75 ? { ...f, dbfs: f.dbfs - 12 } : f,
    );
    const metrics = analyseSession({ frames: fading, passage: passage(), silenceThreshold: -50 });
    expect(metrics.breathGroups[0].terminalDecayDb).toBeGreaterThan(6);
  });

  it('reports no decay for an evenly supported breath', () => {
    const metrics = analyseSession({
      frames: syllabicSpeech(8, 250),
      passage: passage(),
      silenceThreshold: -50,
    });
    expect(metrics.breathGroups[0].terminalDecayDb).toBeLessThan(6);
  });
});

describe('pitch', () => {
  it('recovers the median of the voiced frames', () => {
    const metrics = analyseSession({
      frames: syllabicSpeech(20, 250, { f0: 143 }),
      passage: passage(),
      silenceThreshold: -50,
    });
    expect(metrics.f0Median).toBeCloseTo(143, 0);
  });

  it('detects an upward drift across the reading', () => {
    const frames = concat(syllabicSpeech(12, 250, { f0: 110 }), syllabicSpeech(12, 250, { f0: 145 }));
    const metrics = analyseSession({ frames, passage: passage(), silenceThreshold: -50 });
    expect(metrics.f0DriftPct).toBeGreaterThan(15);
  });

  it('reports no drift for a steady voice', () => {
    const metrics = analyseSession({
      frames: syllabicSpeech(24, 250, { f0: 120 }),
      passage: passage(),
      silenceThreshold: -50,
    });
    expect(Math.abs(metrics.f0DriftPct)).toBeLessThan(5);
  });
});

describe('degenerate input', () => {
  it('survives an empty recording', () => {
    const metrics = analyseSession({ frames: [], passage: passage(), silenceThreshold: -50 });
    expect(metrics.syllableRate).toBe(0);
    expect(metrics.pauses).toHaveLength(0);
    expect(metrics.breathGroups).toHaveLength(0);
  });

  it('survives a recording with no speech in it', () => {
    const frames = buildFrames([{ kind: 'silence', ms: 4000 }]);
    const metrics = analyseSession({ frames, passage: passage(), silenceThreshold: -50 });
    expect(metrics.syllableCount).toBe(0);
    expect(Number.isFinite(metrics.syllableRate)).toBe(true);
  });

  it('survives a three-second session', () => {
    const metrics = analyseSession({
      frames: syllabicSpeech(9, 300),
      passage: passage(),
      silenceThreshold: -50,
    });
    expect(Number.isFinite(metrics.paceDriftPct)).toBe(true);
    expect(Number.isFinite(metrics.f0DriftPct)).toBe(true);
  });

  it('survives someone stopping halfway through the passage', () => {
    const metrics = analyseSession({
      frames: syllabicSpeech(6, 250),
      passage: passage({ totalSyllables: 200, expectedPauses: [50, 100, 150] }),
      silenceThreshold: -50,
    });
    expect(Number.isFinite(metrics.syllableRate)).toBe(true);
    expect(metrics.pauses.every((p) => p.nearestWordIndex >= -1)).toBe(true);
  });
});

describe('passage mapping', () => {
  it('maps a syllable index onto the word containing it', () => {
    const p = passage({
      words: [
        { text: 'the', syllables: 1 },
        { text: 'harbour', syllables: 2 },
        { text: 'is', syllables: 1 },
      ],
      syllableStarts: [0, 1, 3],
      totalSyllables: 4,
    });
    expect(wordIndexForSyllable(p, 0)).toBe(0);
    expect(wordIndexForSyllable(p, 1)).toBe(1);
    expect(wordIndexForSyllable(p, 2)).toBe(1);
    expect(wordIndexForSyllable(p, 3)).toBe(2);
    expect(wordIndexForSyllable(p, 99)).toBe(2);
  });
});
