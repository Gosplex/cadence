/**
 * Persistence. One localStorage key, JSON only, no audio, ever.
 *
 * Progress is derived from the session list rather than incremented in place.
 * Derived state cannot drift out of sync with the sessions it describes, and
 * an import from another device recomputes correctly with no merge logic.
 */

import type { AppState, Progress, SessionRecord, Settings } from '../types';

export const STORAGE_KEY = 'speechapp.v1';
export const ATTEMPTS_TO_UNLOCK = 3;
export const MAX_LEVEL = 6;
/** Sessions recorded in very different rooms are not comparable. */
export const NOISE_FLOOR_WARNING_DB = 10;

const EMPTY_PROGRESS: Progress = {
  attemptsByLevel: {},
  unlockedLevel: 1,
  badges: [],
  practiceDays: [],
  totalPracticeMs: 0,
};

export const DEFAULT_STATE: AppState = {
  schemaVersion: 1,
  sessions: [],
  progress: EMPTY_PROGRESS,
  settings: { llmEnabled: false },
};

/* -------------------------------------------------------------------- */
/* Badges                                                                */
/* -------------------------------------------------------------------- */

export type BadgeDefinition = {
  id: string;
  name: string;
  description: string;
  earned: (sessions: SessionRecord[]) => boolean;
};

/**
 * Every badge here counts something the person controls. None of them look at
 * pace, pauses, onsets or any other measure of how the speech came out.
 */
export const BADGES: BadgeDefinition[] = [
  {
    id: 'sessions-5',
    name: 'Five sessions',
    description: 'Recorded five practice sessions.',
    earned: (s) => s.length >= 5,
  },
  {
    id: 'sessions-20',
    name: 'Twenty sessions',
    description: 'Recorded twenty practice sessions.',
    earned: (s) => s.length >= 20,
  },
  {
    id: 'sessions-50',
    name: 'Fifty sessions',
    description: 'Recorded fifty practice sessions.',
    earned: (s) => s.length >= 50,
  },
  {
    id: 'every-level',
    name: 'Every level',
    description: 'Recorded at least one session at each of the six levels.',
    earned: (s) => {
      const levels = new Set(s.map((session) => session.level));
      return Array.from({ length: MAX_LEVEL }, (_, i) => i + 1).every((l) => levels.has(l));
    },
  },
  {
    id: 'days-5',
    name: 'Five days',
    description: 'Practised on five separate days.',
    earned: (s) => distinctDays(s).length >= 5,
  },
  {
    id: 'days-15',
    name: 'Fifteen days',
    description: 'Practised on fifteen separate days.',
    earned: (s) => distinctDays(s).length >= 15,
  },
  {
    id: 'hour-total',
    name: 'An hour of practice',
    description: 'Sixty minutes of recorded practice in total.',
    earned: (s) => s.reduce((total, session) => total + session.durationMs, 0) >= 60 * 60 * 1000,
  },
];

/* -------------------------------------------------------------------- */
/* Derivation                                                            */
/* -------------------------------------------------------------------- */

export function localDateKey(timestamp: number): string {
  const d = new Date(timestamp);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function distinctDays(sessions: SessionRecord[]): string[] {
  return Array.from(new Set(sessions.map((s) => localDateKey(s.timestamp)))).sort();
}

export function deriveProgress(sessions: SessionRecord[]): Progress {
  const attemptsByLevel: Record<number, number> = {};
  for (const session of sessions) {
    attemptsByLevel[session.level] = (attemptsByLevel[session.level] ?? 0) + 1;
  }

  // Unlock walks upward and stops at the first level without enough attempts.
  let unlockedLevel = 1;
  while (
    unlockedLevel < MAX_LEVEL &&
    (attemptsByLevel[unlockedLevel] ?? 0) >= ATTEMPTS_TO_UNLOCK
  ) {
    unlockedLevel += 1;
  }

  return {
    attemptsByLevel,
    unlockedLevel,
    badges: BADGES.filter((badge) => badge.earned(sessions)).map((badge) => badge.id),
    practiceDays: distinctDays(sessions),
    totalPracticeMs: sessions.reduce((total, s) => total + s.durationMs, 0),
  };
}

export function attemptsUntilUnlock(progress: Progress, level: number): number {
  const done = progress.attemptsByLevel[level] ?? 0;
  return Math.max(0, ATTEMPTS_TO_UNLOCK - done);
}

/* -------------------------------------------------------------------- */
/* Load / save                                                           */
/* -------------------------------------------------------------------- */

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/** Accepts anything; returns something valid. Corrupt data is dropped, not thrown. */
export function parseState(raw: unknown): AppState {
  if (!isRecord(raw)) return DEFAULT_STATE;

  const sessions = Array.isArray(raw.sessions)
    ? (raw.sessions.filter(isValidSession) as SessionRecord[])
    : [];

  const settingsRaw = isRecord(raw.settings) ? raw.settings : {};
  const settings: Settings = {
    llmEnabled: settingsRaw.llmEnabled === true,
    ...(typeof settingsRaw.apiKey === 'string' && settingsRaw.apiKey
      ? { apiKey: settingsRaw.apiKey }
      : {}),
  };

  sessions.sort((a, b) => a.timestamp - b.timestamp);

  return {
    schemaVersion: 1,
    sessions,
    progress: deriveProgress(sessions),
    settings,
  };
}

function isValidSession(value: unknown): value is SessionRecord {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === 'string' &&
    typeof value.passageId === 'string' &&
    typeof value.level === 'number' &&
    typeof value.timestamp === 'number' &&
    typeof value.durationMs === 'number' &&
    isRecord(value.metrics)
  );
}

export function loadState(): AppState {
  if (typeof localStorage === 'undefined') return DEFAULT_STATE;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_STATE;
    return parseState(JSON.parse(raw));
  } catch {
    return DEFAULT_STATE;
  }
}

export type SaveResult = { ok: true } | { ok: false; reason: string };

export function saveState(state: AppState): SaveResult {
  if (typeof localStorage === 'undefined') return { ok: false, reason: 'No local storage available.' };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return { ok: true };
  } catch (error) {
    const name = (error as DOMException)?.name;
    if (name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED') {
      return {
        ok: false,
        reason: 'Local storage is full. Export your history, then clear old sessions to keep recording.',
      };
    }
    return { ok: false, reason: 'This session could not be saved to local storage.' };
  }
}

export function addSession(state: AppState, session: SessionRecord): AppState {
  const sessions = [...state.sessions, session].sort((a, b) => a.timestamp - b.timestamp);
  return { ...state, sessions, progress: deriveProgress(sessions) };
}

export function clearSessions(state: AppState): AppState {
  return { ...state, sessions: [], progress: deriveProgress([]) };
}

/* -------------------------------------------------------------------- */
/* Comparison                                                            */
/* -------------------------------------------------------------------- */

/**
 * Most recent earlier session for the same passage.
 *
 * Only the same passage. Comparing two different passages would compare their
 * phonetics, not the reader.
 */
export function previousSessionFor(
  state: AppState,
  passageId: string,
  excludeSessionId?: string,
): SessionRecord | null {
  const candidates = state.sessions
    .filter((s) => s.passageId === passageId && s.id !== excludeSessionId)
    .sort((a, b) => b.timestamp - a.timestamp);
  return candidates[0] ?? null;
}

export function environmentsComparable(a: SessionRecord, b: SessionRecord): boolean {
  return Math.abs(a.environment.noiseFloorDb - b.environment.noiseFloorDb) <= NOISE_FLOOR_WARNING_DB;
}

/* -------------------------------------------------------------------- */
/* Export / import                                                       */
/* -------------------------------------------------------------------- */

export function exportBlob(state: AppState): Blob {
  return new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
}

export function exportFilename(): string {
  return `cadence-history-${localDateKey(Date.now())}.json`;
}

export type ImportResult =
  | { ok: true; state: AppState; added: number }
  | { ok: false; reason: string };

/**
 * Merge an exported file into the current history.
 *
 * Merge, not replace: importing on a device that already has sessions should
 * never quietly delete them. Session ids are stable, so re-importing the same
 * file twice is a no-op.
 */
export function importState(current: AppState, fileContents: string): ImportResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(fileContents);
  } catch {
    return { ok: false, reason: 'That file is not valid JSON.' };
  }

  if (!isRecord(parsed) || !Array.isArray(parsed.sessions)) {
    return { ok: false, reason: 'That file does not look like a Cadence export.' };
  }

  const incoming = parseState(parsed);
  const known = new Set(current.sessions.map((s) => s.id));
  const fresh = incoming.sessions.filter((s) => !known.has(s.id));
  const sessions = [...current.sessions, ...fresh].sort((a, b) => a.timestamp - b.timestamp);

  return {
    ok: true,
    added: fresh.length,
    state: {
      schemaVersion: 1,
      sessions,
      progress: deriveProgress(sessions),
      settings: current.settings,
    },
  };
}

export function newSessionId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `s-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
