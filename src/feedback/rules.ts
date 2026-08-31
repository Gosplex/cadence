/**
 * Rules-based feedback. Deterministic, offline, no network.
 *
 * This is the primary feedback path, not a fallback. The optional LLM layer
 * rewrites the same underlying numbers in warmer language; if it is off or
 * unreachable, the report is still complete.
 *
 * Tone rules, enforced by review of every string in this file:
 *   - coaching, never clinical
 *   - no severity language, no "mild/moderate/severe", no scores
 *   - a session is never described as bad, and a change is never a regression
 */

import type { Observation, Passage, SessionMetrics } from '../types';
import { ANALYSIS } from '../audio/analysis';

const MAX_OBSERVATIONS = 3;

export function hardOnsetRatio(metrics: SessionMetrics): number {
  if (metrics.onsets.length === 0) return 0;
  return metrics.onsets.filter((o) => o.band === 'hard').length / metrics.onsets.length;
}

export function easyOnsetRatio(metrics: SessionMetrics): number {
  if (metrics.onsets.length === 0) return 0;
  return metrics.onsets.filter((o) => o.band === 'easy').length / metrics.onsets.length;
}

export function unexpectedPauses(metrics: SessionMetrics) {
  return metrics.pauses.filter((p) => p.classification === 'unexpected');
}

export function shallowBreathRatio(metrics: SessionMetrics): number {
  if (metrics.breathGroups.length === 0) return 0;
  const flagged = metrics.breathGroups.filter(
    (g) => g.terminalDecayDb > ANALYSIS.terminalDecayFlagDb,
  );
  return flagged.length / metrics.breathGroups.length;
}

/**
 * The word a pause landed in front of.
 *
 * nearestWordIndex marks the last word spoken before the gap, so the word that
 * was actually hard to start is the one after it.
 */
export function blockedWordIndex(nearestWordIndex: number, wordCount: number): number {
  if (nearestWordIndex < 0) return -1;
  return Math.min(nearestWordIndex + 1, wordCount - 1);
}

const initialLetter = (word: string): string => {
  const match = word.toLowerCase().match(/[a-z]/);
  return match ? match[0] : '';
};

/** The dominant starting letter among unexpected pauses, if there is one. */
export function dominantInitial(
  metrics: SessionMetrics,
  passage: Passage,
): { letter: string; count: number; total: number } | null {
  const pauses = unexpectedPauses(metrics);
  if (pauses.length < 3) return null;

  const counts = new Map<string, number>();
  for (const pause of pauses) {
    const index = blockedWordIndex(pause.nearestWordIndex, passage.words.length);
    if (index < 0) continue;
    const letter = initialLetter(passage.words[index].text);
    if (!letter) continue;
    counts.set(letter, (counts.get(letter) ?? 0) + 1);
  }

  let best: { letter: string; count: number } | null = null;
  for (const [letter, count] of counts) {
    if (!best || count > best.count) best = { letter, count };
  }

  if (!best || best.count < 2 || best.count / pauses.length < 0.5) return null;
  return { ...best, total: pauses.length };
}

/* -------------------------------------------------------------------- */
/* Rules                                                                 */
/* -------------------------------------------------------------------- */

type Rule = {
  id: string;
  evaluate: (metrics: SessionMetrics, passage: Passage) => Observation | null;
};

const RULES: Rule[] = [
  {
    id: 'pace-drift',
    evaluate: (metrics) => {
      if (metrics.paceDriftPct <= 20) return null;
      return {
        id: 'pace-drift',
        finding: `Your pace picked up by about ${Math.round(metrics.paceDriftPct)}% between the start and the end.`,
        suggestion: 'Try a deliberate pause at each full stop, long enough to feel slightly too long.',
      };
    },
  },
  {
    id: 'hard-onsets',
    evaluate: (metrics) => {
      const ratio = hardOnsetRatio(metrics);
      if (ratio <= 0.4 || metrics.onsets.length < 4) return null;
      return {
        id: 'hard-onsets',
        finding: `${Math.round(ratio * 100)}% of your word beginnings started with a hard attack.`,
        suggestion:
          'Try starting the sound quietly and letting it grow into the word, rather than hitting it at full volume.',
      };
    },
  },
  {
    id: 'pause-cluster',
    evaluate: (metrics, passage) => {
      const dominant = dominantInitial(metrics, passage);
      if (!dominant) return null;
      return {
        id: 'pause-cluster',
        finding: `${dominant.count} of your ${dominant.total} unexpected pauses came before words starting with “${dominant.letter}”.`,
        suggestion:
          dominant.letter.match(/[pbtdkg]/)
            ? 'Level 5 passages are loaded with these sounds if you want to work on them directly.'
            : 'Worth noticing next time whether that sound is consistently the hard one.',
      };
    },
  },
  {
    id: 'breath-support',
    evaluate: (metrics) => {
      const ratio = shallowBreathRatio(metrics);
      if (ratio <= 0.3 || metrics.breathGroups.length < 3) return null;
      return {
        id: 'breath-support',
        finding: 'Your volume dropped away at the end of most sentences, which usually means the air ran out.',
        suggestion: 'Try splitting the longer sentences into two breaths, taking the second one at a comma.',
      };
    },
  },
  {
    id: 'pitch-drift',
    evaluate: (metrics) => {
      if (metrics.f0DriftPct <= ANALYSIS.f0RiseFlagPct) return null;
      return {
        id: 'pitch-drift',
        finding: 'Your pitch climbed steadily across the passage, which often goes along with tension building up.',
        suggestion: 'A longer pause and a full breath partway through can reset it.',
      };
    },
  },
];

/* -------------------------------------------------------------------- */
/* Public API                                                            */
/* -------------------------------------------------------------------- */

export function observationsFor(metrics: SessionMetrics, passage: Passage): Observation[] {
  const fired: Observation[] = [];
  for (const rule of RULES) {
    const observation = rule.evaluate(metrics, passage);
    if (observation) fired.push(observation);
    if (fired.length === MAX_OBSERVATIONS) break;
  }
  return fired;
}

/**
 * One-line summary, always present.
 *
 * Describes what happened. It does not grade it, and it does not congratulate
 * anyone for a low number.
 */
export function summaryLine(metrics: SessionMetrics, passage: Passage): string {
  const pace = metrics.syllableRate;
  const [low, high] = passage.targetPaceRange;
  const minutes = metrics.speechMs / 60000;

  if (metrics.syllableCount < 4 || minutes < 0.05) {
    return 'That recording was too short to measure. Give it another go and read for at least a few seconds.';
  }

  const paceNote =
    pace < low
      ? 'slower than the target band for this passage'
      : pace > high
        ? 'faster than the target band for this passage'
        : 'inside the target band for this passage';

  return `You read at about ${pace.toFixed(1)} syllables per second, ${paceNote}.`;
}

/** Shown when no rule fires — an empty feedback panel reads as a verdict. */
export const NOTHING_STOOD_OUT =
  'Nothing in the measurements stood out this time. The numbers below are still worth a look — patterns show up across sessions more than within one.';
