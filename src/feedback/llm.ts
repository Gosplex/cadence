/**
 * Optional LLM summary.
 *
 * Off by default. Never load-bearing: every failure path returns null and the
 * report renders from the rules engine exactly as it would have anyway.
 *
 * What leaves the device when this is switched on: the numbers below, and
 * nothing else. No audio, no transcript, no recording of any kind — there is
 * no audio to send, because none is ever stored.
 */

import type { Passage, SessionRecord } from '../types';
import { hardOnsetRatio, shallowBreathRatio, unexpectedPauses } from './rules';

const ENDPOINT = 'https://api.anthropic.com/v1/messages';
/** Change this constant to use a different model. */
const MODEL = 'claude-haiku-4-5-20251001';
const TIMEOUT_MS = 12_000;
const MAX_HISTORY = 5;

const SYSTEM_PROMPT = [
  'You write a short note for someone who has just finished a speech practice session.',
  'They stutter. You are an encouraging practice partner, not a clinician.',
  '',
  'Rules, all of them absolute:',
  '- Never diagnose anything and never rate severity.',
  '- Never use the words mild, moderate, severe, improvement, regression, worse or progress score.',
  '- Never call a session good or bad. Fluency varies day to day for reasons that have nothing',
  '  to do with effort, and you should say so if the numbers moved in an unhelpful direction.',
  '- Describe what the numbers show and give at most one concrete thing to try next time.',
  '- Refer to gaps as pauses, never as stutters or blocks. The measurements are acoustic only.',
  '- Plain sentences. No headings, no bullet points, no emoji.',
  '- 120 words maximum.',
].join('\n');

/** Exactly what gets sent. Kept as an explicit shape so it can be inspected. */
export type MetricsPayload = {
  passage: { title: string; level: number; targetPaceRange: [number, number] };
  session: {
    date: string;
    speechSeconds: number;
    syllablesPerSecond: number;
    paceChangePct: number;
    unexpectedPauseCount: number;
    grammaticalPauseCount: number;
    hardOnsetPct: number;
    breathGroupCount: number;
    medianSyllablesPerBreath: number;
    shortOfAirPct: number;
    pitchChangePct: number;
  };
  history: {
    date: string;
    syllablesPerSecond: number;
    unexpectedPauseCount: number;
    hardOnsetPct: number;
  }[];
};

export function buildPayload(
  session: SessionRecord,
  passage: Passage,
  history: SessionRecord[],
): MetricsPayload {
  const m = session.metrics;
  const breaths = m.breathGroups.map((g) => g.syllables).sort((a, b) => a - b);
  const medianBreath = breaths.length
    ? breaths[Math.floor(breaths.length / 2)]
    : 0;

  return {
    passage: {
      title: passage.title,
      level: passage.level,
      targetPaceRange: passage.targetPaceRange,
    },
    session: {
      date: new Date(session.timestamp).toISOString().slice(0, 10),
      speechSeconds: round(m.speechMs / 1000, 1),
      syllablesPerSecond: round(m.syllableRate, 2),
      paceChangePct: Math.round(m.paceDriftPct),
      unexpectedPauseCount: unexpectedPauses(m).length,
      grammaticalPauseCount: m.pauses.filter((p) => p.classification === 'grammatical').length,
      hardOnsetPct: Math.round(hardOnsetRatio(m) * 100),
      breathGroupCount: m.breathGroups.length,
      medianSyllablesPerBreath: medianBreath,
      shortOfAirPct: Math.round(shallowBreathRatio(m) * 100),
      pitchChangePct: Math.round(m.f0DriftPct),
    },
    history: history
      .slice(-MAX_HISTORY)
      .map((s) => ({
        date: new Date(s.timestamp).toISOString().slice(0, 10),
        syllablesPerSecond: round(s.metrics.syllableRate, 2),
        unexpectedPauseCount: unexpectedPauses(s.metrics).length,
        hardOnsetPct: Math.round(hardOnsetRatio(s.metrics) * 100),
      })),
  };
}

export type LlmResult =
  | { ok: true; text: string }
  | { ok: false; reason: string };

export async function requestSummary(
  apiKey: string,
  payload: MetricsPayload,
  signal?: AbortSignal,
): Promise<LlmResult> {
  if (!apiKey) return { ok: false, reason: 'No API key is set.' };

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
  signal?.addEventListener('abort', () => controller.abort(), { once: true });

  try {
    const response = await fetch(ENDPOINT, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'content-type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true',
      },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 400,
        system: SYSTEM_PROMPT,
        messages: [
          {
            role: 'user',
            content: `Practice session metrics:\n\n${JSON.stringify(payload, null, 2)}`,
          },
        ],
      }),
    });

    if (!response.ok) {
      if (response.status === 401) return { ok: false, reason: 'That API key was rejected.' };
      if (response.status === 429) return { ok: false, reason: 'Rate limited. The written summary below still applies.' };
      return { ok: false, reason: `The service returned ${response.status}.` };
    }

    const data = (await response.json()) as { content?: { type: string; text?: string }[] };
    const text = (data.content ?? [])
      .filter((block) => block.type === 'text' && block.text)
      .map((block) => block.text as string)
      .join('\n')
      .trim();

    if (!text) return { ok: false, reason: 'The service returned an empty response.' };
    return { ok: true, text };
  } catch (error) {
    if ((error as Error)?.name === 'AbortError') return { ok: false, reason: 'The request timed out.' };
    return { ok: false, reason: 'Could not reach the service.' };
  } finally {
    clearTimeout(timeout);
  }
}

const round = (value: number, places: number) => {
  const factor = 10 ** places;
  return Math.round(value * factor) / factor;
};
