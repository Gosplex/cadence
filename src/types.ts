/** Shared types. The storage shapes here are versioned — see AppState.schemaVersion. */

/* -------------------------------------------------------------------- */
/* Passages                                                              */
/* -------------------------------------------------------------------- */

export type PassageWord = {
  text: string;
  syllables: number;
};

export type Passage = {
  id: string;
  level: 1 | 2 | 3 | 4 | 5 | 6;
  title: string;
  /** One line shown above the passage. Instruction, not encouragement. */
  blurb: string;
  /** Raw source text. '|' marks an author-chosen breath point. */
  text: string;
  words: PassageWord[];
  /** Cumulative syllable index at the start of each word. */
  syllableStarts: number[];
  /** Word indices followed by an author-marked breath point. */
  breathPoints: number[];
  /** Syllable indices at which a pause is expected. */
  expectedPauses: number[];
  totalSyllables: number;
  /** Syllables per second. */
  targetPaceRange: [number, number];
  phoneticFocus?: string[];
  isUnscripted?: boolean;
};

/* -------------------------------------------------------------------- */
/* Audio analysis                                                        */
/* -------------------------------------------------------------------- */

/** One analysis frame. 2048 samples wide, emitted every 512 samples. */
export type Frame = {
  tMs: number;
  dbfs: number;
  zcr: number;
  /** Hz, or 0 when the frame is unvoiced. */
  f0: number;
  f0Confidence: number;
  centroid: number;
};

export type Segment = {
  kind: 'speech' | 'pause';
  startMs: number;
  endMs: number;
  durationMs: number;
};

export type OnsetBand = 'easy' | 'moderate' | 'hard';

export type Onset = {
  /** Index into Passage.words, or -1 when unmapped (unscripted speech). */
  wordIndex: number;
  segmentStartMs: number;
  /** dB per second. */
  sharpness: number;
  attackMs: number;
  band: OnsetBand;
};

/**
 * 'unclassified' is a deliberate addition to the spec's two-value union.
 * Level 6 has no expected-pause map, so pauses there are measured but not
 * judged — and saying so in the data is better than defaulting them to
 * 'grammatical' and quietly implying an assessment that was never made.
 */
export type PauseClassification = 'grammatical' | 'unexpected' | 'unclassified';

export type ClassifiedPause = {
  startMs: number;
  durationMs: number;
  classification: PauseClassification;
  confidence: 'low' | 'high';
  /** Index into Passage.words, or -1 when unmapped. */
  nearestWordIndex: number;
  /** Which corroborating signals fired. Shown on demand, not by default. */
  evidence: string[];
};

export type BreathGroup = {
  startMs: number;
  durationMs: number;
  syllables: number;
  /** Positive means the group got quieter at the end. */
  terminalDecayDb: number;
};

export type SessionMetrics = {
  syllableRate: number;
  /** Rolling rate over a 10 s window, sampled every second. */
  paceSeries: number[];
  paceDriftPct: number;
  pauses: ClassifiedPause[];
  onsets: Onset[];
  breathGroups: BreathGroup[];
  f0Median: number;
  f0DriftPct: number;
  /** Totals kept for the report; cheap to store, expensive to recompute. */
  speechMs: number;
  syllableCount: number;
  /** False for unscripted passages, where pause classification is disabled. */
  pauseClassificationAvailable: boolean;
};

/* -------------------------------------------------------------------- */
/* Storage                                                               */
/* -------------------------------------------------------------------- */

export type Environment = {
  noiseFloorDb: number;
  sampleRate: number;
};

export type SessionRecord = {
  id: string;
  passageId: string;
  level: number;
  timestamp: number;
  durationMs: number;
  metrics: SessionMetrics;
  environment: Environment;
};

export type Progress = {
  attemptsByLevel: Record<number, number>;
  unlockedLevel: number;
  badges: string[];
  /** ISO dates, YYYY-MM-DD, local time. */
  practiceDays: string[];
  totalPracticeMs: number;
};

export type Settings = {
  llmEnabled: boolean;
  apiKey?: string;
};

export type AppState = {
  schemaVersion: 1;
  sessions: SessionRecord[];
  progress: Progress;
  settings: Settings;
};

/* -------------------------------------------------------------------- */
/* Feedback                                                              */
/* -------------------------------------------------------------------- */

export type Observation = {
  id: string;
  /** What was measured. Neutral, no severity language. */
  finding: string;
  /** What to try next time. */
  suggestion: string;
};
