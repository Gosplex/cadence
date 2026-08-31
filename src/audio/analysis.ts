/**
 * Offline analysis. Runs on the main thread once recording stops.
 *
 * Everything in this file is a pure function of the frame stream plus the
 * passage, which is what makes it testable against synthetic audio without a
 * microphone. Nothing here touches the DOM or the AudioContext.
 */

import type {
  BreathGroup,
  ClassifiedPause,
  Frame,
  Onset,
  OnsetBand,
  Passage,
  Segment,
  SessionMetrics,
} from '../types';

/* -------------------------------------------------------------------- */
/* Tunables                                                              */
/* -------------------------------------------------------------------- */

export const ANALYSIS = {
  /** A frame counts as silent only if it is quiet AND not a fricative. */
  zcrSilenceMax: 0.25,
  /** ≈50 ms. Debounces plosive closures splitting a word in two. */
  minSpeechFrames: 5,
  /** ≈250 ms. Shorter gaps are within-word closures, not pauses. */
  minPauseFrames: 23,
  /** Pauses at or above this bound a breath group. */
  breathBoundaryMs: 400,

  /** Syllable peak picking. */
  smoothingFrames: 5,
  minProminenceDb: 3,
  minPeakDistanceMs: 120,
  prominenceWindowMs: 250,

  /** Rolling pace. */
  paceWindowMs: 10_000,
  paceStepMs: 1_000,

  /** Pause classification. */
  basePauseTolerance: 0.06,
  maxPauseTolerance: 0.12,
  highConfidenceDurationMs: 500,
  preTensionDb: 2,
  preTensionF0Ratio: 1.08,

  /** Onset bands, dB/sec. */
  onsetWindowMs: 300,
  hardOnsetThreshold: 250,
  easyOnsetThreshold: 120,

  /** Breath groups. */
  terminalWindowMs: 300,
  terminalDecayFlagDb: 6,

  /** Pitch. */
  minF0Confidence: 0.3,
  f0RiseFlagPct: 15,
} as const;

/* -------------------------------------------------------------------- */
/* Small helpers                                                         */
/* -------------------------------------------------------------------- */

export function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.round((p / 100) * (sorted.length - 1))));
  return sorted[idx];
}

const mean = (values: number[]) =>
  values.length === 0 ? 0 : values.reduce((a, b) => a + b, 0) / values.length;

const dbToLinear = (db: number) => 10 ** (db / 20);

/** Median inter-frame interval. Derived, never assumed — sample rates vary. */
export function frameIntervalMs(frames: Frame[]): number {
  if (frames.length < 2) return 512 / 48; // 10.67 ms fallback
  const deltas: number[] = [];
  for (let i = 1; i < Math.min(frames.length, 50); i += 1) {
    deltas.push(frames[i].tMs - frames[i - 1].tMs);
  }
  const dt = median(deltas);
  return dt > 0 ? dt : 512 / 48;
}

/* -------------------------------------------------------------------- */
/* Noise floor                                                           */
/* -------------------------------------------------------------------- */

/**
 * Silence threshold from a calibration capture.
 *
 * The 20th percentile of the calibration frames is the noise floor; sitting
 * 8 dB above it separates room tone from speech. The -50 dBFS ceiling stops
 * an unusually quiet room from producing a threshold so low that breath noise
 * reads as speech.
 */
export function silenceThresholdFrom(calibrationFrames: Frame[]): number {
  if (calibrationFrames.length === 0) return -50;
  const noiseFloor = percentile(
    calibrationFrames.map((f) => f.dbfs),
    20,
  );
  return Math.max(noiseFloor + 8, -50);
}

export function noiseFloorFrom(calibrationFrames: Frame[]): number {
  if (calibrationFrames.length === 0) return -60;
  return percentile(
    calibrationFrames.map((f) => f.dbfs),
    20,
  );
}

/* -------------------------------------------------------------------- */
/* Segmentation                                                          */
/* -------------------------------------------------------------------- */

/**
 * Two-pass state machine over the frame stream.
 *
 * Pass one removes speech blips too short to be a syllable; pass two fills
 * gaps too short to be a pause. Order matters — doing it the other way round
 * lets a click in the middle of a long silence split it into two pauses.
 */
export function segmentFrames(frames: Frame[], silenceThreshold: number): Segment[] {
  if (frames.length === 0) return [];
  const dt = frameIntervalMs(frames);

  const silent = frames.map((f) => f.dbfs < silenceThreshold && f.zcr < ANALYSIS.zcrSilenceMax);

  const forEachRun = (value: boolean, minLength: number, replaceWith: boolean) => {
    let runStart = 0;
    for (let i = 1; i <= silent.length; i += 1) {
      if (i === silent.length || silent[i] !== silent[runStart]) {
        if (silent[runStart] === value && i - runStart < minLength) {
          for (let j = runStart; j < i; j += 1) silent[j] = replaceWith;
        }
        runStart = i;
      }
    }
  };

  forEachRun(false, ANALYSIS.minSpeechFrames, true);
  forEachRun(true, ANALYSIS.minPauseFrames, false);

  const segments: Segment[] = [];
  let runStart = 0;
  for (let i = 1; i <= silent.length; i += 1) {
    if (i === silent.length || silent[i] !== silent[runStart]) {
      const startMs = frames[runStart].tMs;
      const endMs = frames[i - 1].tMs + dt;
      segments.push({
        kind: silent[runStart] ? 'pause' : 'speech',
        startMs,
        endMs,
        durationMs: endMs - startMs,
      });
      runStart = i;
    }
  }

  // Drop leading and trailing silence — it is setup, not speech behaviour.
  while (segments.length && segments[0].kind === 'pause') segments.shift();
  while (segments.length && segments[segments.length - 1].kind === 'pause') segments.pop();

  return segments;
}

/* -------------------------------------------------------------------- */
/* Syllable peaks                                                        */
/* -------------------------------------------------------------------- */

function movingAverage(values: number[], window: number): number[] {
  const half = Math.floor(window / 2);
  const out = new Array<number>(values.length);
  for (let i = 0; i < values.length; i += 1) {
    let sum = 0;
    let count = 0;
    for (let j = Math.max(0, i - half); j <= Math.min(values.length - 1, i + half); j += 1) {
      sum += values[j];
      count += 1;
    }
    out[i] = sum / count;
  }
  return out;
}

/**
 * Peak-picking on the smoothed energy envelope.
 *
 * This is an estimator, not a syllable transcript. It is reported to the user
 * as "estimated pace" and is only ever used for trend comparison.
 */
export function detectSyllablePeaks(frames: Frame[], segments: Segment[]): number[] {
  if (frames.length === 0) return [];
  const dt = frameIntervalMs(frames);
  const smoothed = movingAverage(
    frames.map((f) => f.dbfs),
    ANALYSIS.smoothingFrames,
  );

  const inSpeech = (t: number) =>
    segments.some((s) => s.kind === 'speech' && t >= s.startMs && t < s.endMs);

  const promWindow = Math.max(1, Math.round(ANALYSIS.prominenceWindowMs / dt));

  type Candidate = { index: number; value: number };
  const candidates: Candidate[] = [];

  for (let i = 1; i < smoothed.length - 1; i += 1) {
    if (smoothed[i] < smoothed[i - 1] || smoothed[i] < smoothed[i + 1]) continue;
    if (smoothed[i] === smoothed[i + 1]) continue; // keep only the last of a plateau
    if (!inSpeech(frames[i].tMs)) continue;

    let leftMin = Infinity;
    for (let j = Math.max(0, i - promWindow); j < i; j += 1) leftMin = Math.min(leftMin, smoothed[j]);
    let rightMin = Infinity;
    for (let j = i + 1; j <= Math.min(smoothed.length - 1, i + promWindow); j += 1) {
      rightMin = Math.min(rightMin, smoothed[j]);
    }

    const prominence = smoothed[i] - Math.max(leftMin, rightMin);
    if (prominence >= ANALYSIS.minProminenceDb) candidates.push({ index: i, value: smoothed[i] });
  }

  // Enforce the physiological minimum spacing by keeping the strongest peak
  // in any cluster, not simply the first.
  candidates.sort((a, b) => b.value - a.value);
  const minDistanceFrames = ANALYSIS.minPeakDistanceMs / dt;
  const accepted: number[] = [];
  for (const candidate of candidates) {
    if (accepted.every((i) => Math.abs(i - candidate.index) >= minDistanceFrames)) {
      accepted.push(candidate.index);
    }
  }

  accepted.sort((a, b) => a - b);
  return accepted.map((i) => frames[i].tMs);
}

/* -------------------------------------------------------------------- */
/* Pace                                                                  */
/* -------------------------------------------------------------------- */

const speechMsIn = (segments: Segment[], fromMs: number, toMs: number) =>
  segments
    .filter((s) => s.kind === 'speech')
    .reduce((total, s) => total + Math.max(0, Math.min(s.endMs, toMs) - Math.max(s.startMs, fromMs)), 0);

export function totalSpeechMs(segments: Segment[]): number {
  return segments.filter((s) => s.kind === 'speech').reduce((t, s) => t + s.durationMs, 0);
}

/** Syllables per second over a sliding window, sampled once per second. */
export function rollingPace(peaks: number[], segments: Segment[], endMs: number): number[] {
  const series: number[] = [];
  const { paceWindowMs, paceStepMs } = ANALYSIS;
  for (let t = paceStepMs; t <= Math.max(endMs, paceStepMs); t += paceStepMs) {
    const from = Math.max(0, t - paceWindowMs);
    const speechSeconds = speechMsIn(segments, from, t) / 1000;
    if (speechSeconds < 0.5) {
      series.push(0);
      continue;
    }
    const count = peaks.filter((p) => p >= from && p < t).length;
    series.push(count / speechSeconds);
  }
  return series;
}

/** Percentage change in pace between the first and last third of speech time. */
export function paceDriftPct(peaks: number[], segments: Segment[]): number {
  const speech = segments.filter((s) => s.kind === 'speech');
  const total = totalSpeechMs(segments);
  if (total < 3000 || peaks.length < 6) return 0;

  // Walk the speech timeline and find the wall-clock times at 1/3 and 2/3.
  const boundaryAt = (fraction: number) => {
    let accumulated = 0;
    const target = total * fraction;
    for (const s of speech) {
      if (accumulated + s.durationMs >= target) return s.startMs + (target - accumulated);
      accumulated += s.durationMs;
    }
    return speech[speech.length - 1].endMs;
  };

  const firstEnd = boundaryAt(1 / 3);
  const lastStart = boundaryAt(2 / 3);

  const firstRate = peaks.filter((p) => p < firstEnd).length / (speechMsIn(segments, 0, firstEnd) / 1000);
  const lastRate =
    peaks.filter((p) => p >= lastStart).length /
    (speechMsIn(segments, lastStart, Infinity) / 1000);

  if (!Number.isFinite(firstRate) || firstRate <= 0 || !Number.isFinite(lastRate)) return 0;
  return ((lastRate - firstRate) / firstRate) * 100;
}

/* -------------------------------------------------------------------- */
/* Passage mapping                                                       */
/* -------------------------------------------------------------------- */

/** Word index containing a given syllable index. Binary search over starts. */
export function wordIndexForSyllable(passage: Passage, syllableIndex: number): number {
  const starts = passage.syllableStarts;
  if (starts.length === 0) return -1;
  let lo = 0;
  let hi = starts.length - 1;
  let best = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (starts[mid] <= syllableIndex) {
      best = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return best;
}

/**
 * Alignment tolerance as a fraction of passage length.
 *
 * Syllable-count alignment drifts when detection over- or under-counts, and
 * the drift accumulates with length. Widening the window for longer passages
 * trades a little sensitivity for not blaming the reader for our arithmetic.
 */
export function pauseTolerance(totalSyllables: number): number {
  const extra = Math.max(0, Math.floor((totalSyllables - 60) / 40)) * 0.01;
  return Math.min(ANALYSIS.maxPauseTolerance, ANALYSIS.basePauseTolerance + extra);
}

/* -------------------------------------------------------------------- */
/* Onsets                                                                */
/* -------------------------------------------------------------------- */

export function bandForSharpness(sharpness: number): OnsetBand {
  if (sharpness > ANALYSIS.hardOnsetThreshold) return 'hard';
  if (sharpness >= ANALYSIS.easyOnsetThreshold) return 'moderate';
  return 'easy';
}

/**
 * The 10%-to-90% crossing spans 20 dB by construction — that is what the two
 * crossing points mean. Sampling the actual frame values instead only feeds
 * hop-quantisation noise into the numerator, so the rise is fixed and all the
 * information lives in the attack time.
 */
const ONSET_RISE_DB = 20;

function onsetForSegment(
  frames: Frame[],
  segment: Segment,
  dt: number,
): { sharpness: number; attackMs: number } | null {
  const boundaryIndex = frames.findIndex((f) => f.tMs >= segment.startMs);
  if (boundaryIndex < 0) return null;

  // Start two frames early. The segment boundary sits where energy crossed the
  // silence threshold, which is already partway up the attack; without the
  // lead-in, a fast onset looks flat and measures as no rise at all.
  const startIndex = Math.max(0, boundaryIndex - 2);
  const endIndex = Math.min(
    frames.length - 1,
    boundaryIndex + Math.round(ANALYSIS.onsetWindowMs / dt),
  );
  if (endIndex - startIndex < 3) return null;

  const rms: number[] = [];
  for (let i = startIndex; i <= endIndex; i += 1) rms.push(dbToLinear(frames[i].dbfs));

  // First local maximum inside the window; fall back to the window maximum.
  let peakIdx = -1;
  for (let i = 1; i < rms.length - 1; i += 1) {
    if (rms[i] >= rms[i - 1] && rms[i] > rms[i + 1]) {
      peakIdx = i;
      break;
    }
  }
  if (peakIdx === -1) peakIdx = rms.indexOf(Math.max(...rms));

  const peakRms = rms[peakIdx];
  if (peakRms <= 1e-9) return null;

  const t10Target = 0.1 * peakRms;
  const t90Target = 0.9 * peakRms;

  let i10 = -1;
  for (let i = 0; i <= peakIdx; i += 1) {
    if (rms[i] >= t10Target) {
      i10 = i;
      break;
    }
  }
  if (i10 === -1) return null;

  let i90 = -1;
  for (let i = i10; i <= peakIdx; i += 1) {
    if (rms[i] >= t90Target) {
      i90 = i;
      break;
    }
  }
  if (i90 === -1) i90 = peakIdx;

  // One hop is the floor: an attack faster than the frame rate is reported as
  // exactly one frame long rather than as instantaneous.
  const attackMs = Math.max(dt, (i90 - i10) * dt);
  const sharpness = ONSET_RISE_DB / (attackMs / 1000);

  if (!Number.isFinite(sharpness) || sharpness <= 0) return null;
  return { sharpness, attackMs };
}

/* -------------------------------------------------------------------- */
/* Main entry point                                                      */
/* -------------------------------------------------------------------- */

export type AnalysisInput = {
  frames: Frame[];
  passage: Passage;
  silenceThreshold: number;
};

export function analyseSession({ frames, passage, silenceThreshold }: AnalysisInput): SessionMetrics {
  const dt = frameIntervalMs(frames);
  const segments = segmentFrames(frames, silenceThreshold);
  const peaks = detectSyllablePeaks(frames, segments);
  const speechMs = totalSpeechMs(segments);
  const endMs = segments.length ? segments[segments.length - 1].endMs : 0;

  const syllableRate = speechMs > 0 ? peaks.length / (speechMs / 1000) : 0;
  const paceSeries = rollingPace(peaks, segments, endMs);
  const drift = paceDriftPct(peaks, segments);

  const speechFrames = frames.filter((f) =>
    segments.some((s) => s.kind === 'speech' && f.tMs >= s.startMs && f.tMs < s.endMs),
  );
  const meanSpeechDb = mean(speechFrames.map((f) => f.dbfs));

  const voiced = speechFrames.filter(
    (f) => f.f0 > 0 && f.f0Confidence >= ANALYSIS.minF0Confidence,
  );
  const f0Median = median(voiced.map((f) => f.f0));

  let f0DriftPct = 0;
  if (voiced.length >= 12) {
    const third = Math.floor(voiced.length / 3);
    const firstMedian = median(voiced.slice(0, third).map((f) => f.f0));
    const lastMedian = median(voiced.slice(-third).map((f) => f.f0));
    if (firstMedian > 0) f0DriftPct = ((lastMedian - firstMedian) / firstMedian) * 100;
  }

  /* --- Onsets ------------------------------------------------------- */

  const speechSegments = segments.filter((s) => s.kind === 'speech');
  const onsets: Onset[] = [];
  for (const segment of speechSegments) {
    const result = onsetForSegment(frames, segment, dt);
    if (!result) continue;
    const syllablesBefore = peaks.filter((p) => p < segment.startMs).length;
    const wordIndex = passage.isUnscripted
      ? -1
      : wordIndexForSyllable(
          passage,
          peaks.length > 0
            ? Math.round((syllablesBefore / Math.max(1, peaks.length)) * passage.totalSyllables)
            : 0,
        );
    onsets.push({
      wordIndex,
      segmentStartMs: segment.startMs,
      sharpness: result.sharpness,
      attackMs: result.attackMs,
      band: bandForSharpness(result.sharpness),
    });
  }

  /* --- Pauses ------------------------------------------------------- */

  const classificationAvailable = !passage.isUnscripted && passage.expectedPauses.length > 0;
  const tolerance = pauseTolerance(passage.totalSyllables);
  const expectedFractions = passage.expectedPauses.map(
    (index) => index / Math.max(1, passage.totalSyllables),
  );

  const pauseSegments = segments.filter((s) => s.kind === 'pause');
  const pauses: ClassifiedPause[] = pauseSegments.map((segment) => {
    const syllablesBefore = peaks.filter((p) => p < segment.startMs).length;
    const fraction = peaks.length > 0 ? syllablesBefore / peaks.length : 0;
    const syllableIndex = Math.round(fraction * passage.totalSyllables);
    const nearestWordIndex = passage.isUnscripted
      ? -1
      : wordIndexForSyllable(passage, Math.max(0, syllableIndex - 1));

    if (!classificationAvailable) {
      return {
        startMs: segment.startMs,
        durationMs: segment.durationMs,
        classification: 'unclassified' as const,
        confidence: 'low' as const,
        nearestWordIndex,
        evidence: [],
      };
    }

    const isGrammatical = expectedFractions.some((e) => Math.abs(fraction - e) <= tolerance);
    if (isGrammatical) {
      return {
        startMs: segment.startMs,
        durationMs: segment.durationMs,
        classification: 'grammatical' as const,
        confidence: 'low' as const,
        nearestWordIndex,
        evidence: [],
      };
    }

    /* Corroborating evidence. Two signals promote a candidate. */
    const evidence: string[] = [];

    if (segment.durationMs > ANALYSIS.highConfidenceDurationMs) evidence.push('long pause');

    const preWindow = speechFrames.filter(
      (f) => f.tMs >= segment.startMs - 100 && f.tMs < segment.startMs,
    );
    if (preWindow.length > 0 && mean(preWindow.map((f) => f.dbfs)) > meanSpeechDb + ANALYSIS.preTensionDb) {
      evidence.push('effort before the pause');
    }

    const preVoiced = voiced.filter(
      (f) => f.tMs >= segment.startMs - 200 && f.tMs < segment.startMs,
    );
    if (
      preVoiced.length > 0 &&
      f0Median > 0 &&
      median(preVoiced.map((f) => f.f0)) > f0Median * ANALYSIS.preTensionF0Ratio
    ) {
      evidence.push('pitch rise before the pause');
    }

    const following = onsets.find((o) => o.segmentStartMs >= segment.endMs - dt);
    if (following && following.band === 'hard') evidence.push('hard start afterwards');

    return {
      startMs: segment.startMs,
      durationMs: segment.durationMs,
      classification: 'unexpected' as const,
      confidence: evidence.length >= 2 ? ('high' as const) : ('low' as const),
      nearestWordIndex,
      evidence,
    };
  });

  /* --- Breath groups ------------------------------------------------ */

  const breathGroups: BreathGroup[] = [];
  let groupStart: number | null = null;
  let groupEnd = 0;

  const closeGroup = () => {
    if (groupStart === null) return;
    const start = groupStart;
    const end = groupEnd;
    const groupFrames = speechFrames.filter((f) => f.tMs >= start && f.tMs < end);
    if (groupFrames.length >= 3) {
      const groupMean = mean(groupFrames.map((f) => f.dbfs));
      const tail = groupFrames.filter((f) => f.tMs >= end - ANALYSIS.terminalWindowMs);
      const tailMean = tail.length > 0 ? mean(tail.map((f) => f.dbfs)) : groupMean;
      breathGroups.push({
        startMs: start,
        durationMs: end - start,
        syllables: peaks.filter((p) => p >= start && p < end).length,
        terminalDecayDb: groupMean - tailMean,
      });
    }
    groupStart = null;
  };

  for (const segment of segments) {
    if (segment.kind === 'speech') {
      if (groupStart === null) groupStart = segment.startMs;
      groupEnd = segment.endMs;
    } else if (segment.durationMs >= ANALYSIS.breathBoundaryMs) {
      closeGroup();
    } else {
      groupEnd = segment.endMs;
    }
  }
  closeGroup();

  return {
    syllableRate,
    paceSeries,
    paceDriftPct: drift,
    pauses,
    onsets,
    breathGroups,
    f0Median,
    f0DriftPct,
    speechMs,
    syllableCount: peaks.length,
    pauseClassificationAvailable: classificationAvailable,
  };
}
