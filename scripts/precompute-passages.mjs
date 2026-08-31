/**
 * Build-time passage precompute.
 *
 * Reads src/data/passages.source.json and emits src/data/passages.generated.ts.
 * Nothing here runs in the browser: word splitting, syllable counting and
 * expected-pause derivation are all done once, at build time, so the runtime
 * only ever reads plain arrays.
 *
 * Run via `npm run precompute` (wired into `dev` and `build`).
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(here, '../src/data/passages.source.json');
const OUT = resolve(here, '../src/data/passages.generated.ts');

/* ------------------------------------------------------------------ */
/* Syllable counting                                                   */
/* ------------------------------------------------------------------ */

/**
 * Words the vowel-group heuristic gets wrong. The spec allows ~95% accuracy;
 * this map closes the gap on the vocabulary actually used in the passages.
 */
const EXCEPTIONS = {
  any: 2,
  anyone: 3,
  area: 3,
  being: 2,
  business: 2,
  earlier: 3,
  entirely: 3,
  evening: 2,
  every: 2,
  everybody: 4,
  everyone: 3,
  everything: 3,
  hurried: 2,
  idea: 3,
  interesting: 3,
  // Adjacent vowels the [aeiouy]+ group rule wrongly collapses into one nucleus.
  diet: 2,
  poet: 2,
  quiet: 2,
  quietly: 3,
  riot: 2,
  science: 2,
  somebody: 3,
  something: 2,
  usual: 3,
  usually: 4,
};

/** Strip everything that is not a letter or an internal apostrophe. */
function normalise(word) {
  return word.toLowerCase().replace(/[^a-z']/g, '');
}

/**
 * Vowel-group heuristic with corrections for silent terminal -e, -es and -ed.
 *
 * The three corrections are ordered and mutually exclusive: a word gets at
 * most one of them, because they all describe the same phenomenon (an
 * orthographic vowel that carries no nucleus).
 */
export function countSyllables(rawWord) {
  const w = normalise(rawWord);
  if (!w) return 0;
  if (EXCEPTIONS[w] !== undefined) return EXCEPTIONS[w];
  if (w.length <= 3) return 1;

  const groups = w.replace(/'/g, '').match(/[aeiouy]+/g);
  if (!groups) return 1;
  let n = groups.length;

  if (/[^aeiouy]e$/.test(w)) {
    // Terminal -e. Silent, unless it is the nucleus of a syllabic -le
    // ("table", "kettle") — which is only the case when the letter before
    // the l is itself a consonant. "whole" and "while" are not syllabic.
    if (!/[^aeiouy]le$/.test(w)) n -= 1;
  } else if (/[^aeiouylszxcgh]es$/.test(w)) {
    // Plural/3rd-person -es after a non-sibilant: "leaves", "notes".
    // Sibilants and syllabic -le keep their extra beat: "houses", "apples".
    n -= 1;
  } else if (/[^td]ed$/.test(w)) {
    // Past-tense -ed is silent except after t or d: "walked" vs "rested".
    n -= 1;
  }

  return Math.max(1, n);
}

/* ------------------------------------------------------------------ */
/* Passage compilation                                                 */
/* ------------------------------------------------------------------ */

const PAUSE_PUNCTUATION = /[,;:.!?\u2014]$/; // includes em dash

function compile(source) {
  const tokens = source.text.split(/\s+/).filter(Boolean);

  /** @type {{text: string, syllables: number}[]} */
  const words = [];
  /** @type {number[]} word indices followed by an author-marked breath point */
  const breathPoints = [];
  /** @type {number[]} cumulative syllable index at the start of each word */
  const syllableStarts = [];
  /** @type {number[]} syllable indices at which a pause is expected */
  const expectedPauses = [];

  let cumulative = 0;

  for (const token of tokens) {
    if (token === '|') {
      // Author-marked breath point. Attaches to the word already emitted.
      if (words.length > 0) {
        const idx = words.length - 1;
        if (!breathPoints.includes(idx)) breathPoints.push(idx);
        if (!expectedPauses.includes(cumulative)) expectedPauses.push(cumulative);
      }
      continue;
    }

    const syllables = countSyllables(token);
    if (syllables === 0) continue; // token was pure punctuation

    syllableStarts.push(cumulative);
    words.push({ text: token, syllables });
    cumulative += syllables;

    if (PAUSE_PUNCTUATION.test(token) && !expectedPauses.includes(cumulative)) {
      expectedPauses.push(cumulative);
    }
  }

  expectedPauses.sort((a, b) => a - b);

  return {
    id: source.id,
    level: source.level,
    title: source.title,
    blurb: source.blurb,
    text: source.text,
    words,
    syllableStarts,
    breathPoints,
    expectedPauses,
    totalSyllables: cumulative,
    targetPaceRange: source.targetPaceRange,
    ...(source.phoneticFocus ? { phoneticFocus: source.phoneticFocus } : {}),
    ...(source.isUnscripted ? { isUnscripted: true } : {}),
  };
}

/* ------------------------------------------------------------------ */
/* Emit                                                                */
/* ------------------------------------------------------------------ */

function main() {
  const sources = JSON.parse(readFileSync(SRC, 'utf8'));
  const compiled = sources.map(compile);

  // Sanity checks. A silent failure here would corrupt every downstream
  // measurement, so fail the build loudly instead.
  const ids = new Set();
  for (const p of compiled) {
    if (ids.has(p.id)) throw new Error(`Duplicate passage id: ${p.id}`);
    ids.add(p.id);
    if (p.words.length === 0) throw new Error(`Passage ${p.id} has no words`);
    if (p.totalSyllables === 0) throw new Error(`Passage ${p.id} has no syllables`);
    if (!p.isUnscripted && p.expectedPauses.length === 0) {
      throw new Error(`Scripted passage ${p.id} has no expected pauses`);
    }
  }

  for (let level = 1; level <= 6; level += 1) {
    const count = compiled.filter((p) => p.level === level).length;
    if (count < 3) {
      throw new Error(`Level ${level} has ${count} passages; the spec requires at least 3`);
    }
  }

  const banner = `// GENERATED FILE — do not edit.
// Produced by scripts/precompute-passages.mjs from passages.source.json.
// Run \`npm run precompute\` after changing the source content.

import type { Passage } from '../types';
`;

  const body = `\nexport const PASSAGES: Passage[] = ${JSON.stringify(compiled, null, 2)};\n`;

  writeFileSync(OUT, banner + body, 'utf8');

  const totalWords = compiled.reduce((n, p) => n + p.words.length, 0);
  console.log(
    `precompute: ${compiled.length} passages, ${totalWords} words, ` +
      `${compiled.reduce((n, p) => n + p.expectedPauses.length, 0)} expected pauses -> src/data/passages.generated.ts`,
  );
}

main();
