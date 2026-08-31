/**
 * Practice points.
 *
 * Everything here is a function of effort — sessions finished and minutes
 * spoken. Nothing in this file can see pace, pauses, onsets or any other
 * measure of how the speech came out, and that is deliberate: a person cannot
 * control whether today is a good speech day, and a reward they cannot control
 * punishes them at random.
 */

import type { SessionRecord } from '../types';

export const POINTS_PER_SESSION = 25;
export const POINTS_PER_MINUTE = 10;
export const POINTS_PER_NEW_DAY = 40;

export type Standing = {
  points: number;
  rank: number;
  rankName: string;
  intoRank: number;
  rankSpan: number;
  toNextRank: number;
  progress: number;
};

const RANK_NAMES = [
  'Getting started',
  'Warming up',
  'Finding a rhythm',
  'Steady',
  'In the groove',
  'Regular',
  'Committed',
  'Seasoned',
  'Veteran',
  'Unstoppable',
];

/** Thresholds widen gently, so the early ranks arrive quickly. */
export function pointsForRank(rank: number): number {
  return Math.round(120 * (rank - 1) ** 1.45);
}

export function pointsFor(sessions: SessionRecord[]): number {
  const minutes = sessions.reduce((total, s) => total + s.durationMs, 0) / 60000;
  const days = new Set(
    sessions.map((s) => {
      const d = new Date(s.timestamp);
      return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
    }),
  ).size;

  return Math.round(
    sessions.length * POINTS_PER_SESSION + minutes * POINTS_PER_MINUTE + days * POINTS_PER_NEW_DAY,
  );
}

export function standingFor(sessions: SessionRecord[]): Standing {
  const points = pointsFor(sessions);

  let rank = 1;
  while (rank < 60 && points >= pointsForRank(rank + 1)) rank += 1;

  const floor = pointsForRank(rank);
  const ceiling = pointsForRank(rank + 1);
  const rankSpan = Math.max(1, ceiling - floor);
  const intoRank = points - floor;

  return {
    points,
    rank,
    rankName: RANK_NAMES[Math.min(rank, RANK_NAMES.length) - 1],
    intoRank,
    rankSpan,
    toNextRank: Math.max(0, ceiling - points),
    progress: Math.min(1, intoRank / rankSpan),
  };
}

/** Points earned by a single session, shown on the report as a reward. */
export function pointsForSession(session: SessionRecord, isFirstOfDay: boolean): number {
  return Math.round(
    POINTS_PER_SESSION +
      (session.durationMs / 60000) * POINTS_PER_MINUTE +
      (isFirstOfDay ? POINTS_PER_NEW_DAY : 0),
  );
}
