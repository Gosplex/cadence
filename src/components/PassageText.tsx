import { Fragment, useMemo } from 'react';
import type { MouseEvent } from 'react';
import type { ClassifiedPause, Onset, Passage } from '../types';
import { blockedWordIndex } from '../feedback/rules';

type Props = {
  passage: Passage;
  /** 'reading' highlights position; 'report' overlays marks; 'plain' does neither. */
  mode: 'reading' | 'report' | 'plain';
  currentWordIndex?: number;
  onsets?: Onset[];
  pauses?: ClassifiedPause[];
  size?: 'md' | 'lg';
  /** Tap-to-resync during reading. Receives the word index that was tapped. */
  onWordSelect?: (index: number) => void;
};

/**
 * The passage.
 *
 * The same component in all three states, which is the point: the text you
 * read is the text the marks land on. Nothing is annotated during reading —
 * the highlight only tracks position.
 *
 * Marks never rely on colour alone. Onset band is carried by an underline and
 * an unexpected pause by a caret before the word.
 */
export function PassageText({
  passage,
  mode,
  currentWordIndex = -1,
  onsets = [],
  pauses = [],
  size = 'md',
  onWordSelect,
}: Props) {
  const onsetByWord = useMemo(() => {
    const map = new Map<number, Onset>();
    if (mode !== 'report') return map;
    const rank = { easy: 0, moderate: 1, hard: 2 } as const;
    for (const onset of onsets) {
      if (onset.wordIndex < 0) continue;
      const existing = map.get(onset.wordIndex);
      if (!existing || rank[onset.band] > rank[existing.band]) map.set(onset.wordIndex, onset);
    }
    return map;
  }, [mode, onsets]);

  const pauseByWord = useMemo(() => {
    const map = new Map<number, ClassifiedPause>();
    if (mode !== 'report') return map;
    for (const pause of pauses) {
      if (pause.classification !== 'unexpected') continue;
      const index = blockedWordIndex(pause.nearestWordIndex, passage.words.length);
      if (index < 0) continue;
      const existing = map.get(index);
      if (!existing || pause.durationMs > existing.durationMs) map.set(index, pause);
    }
    return map;
  }, [mode, pauses, passage.words.length]);

  const scale =
    size === 'lg'
      ? 'text-[26px] leading-[1.75] sm:text-[30px]'
      : 'text-[19px] leading-[1.85] sm:text-[21px]';

  if (passage.isUnscripted) {
    return (
      <p
        className={`px-6 py-12 text-center font-display text-[23px] font-bold leading-snug tracking-tight sm:text-[27px]`}
      >
        {passage.text}
      </p>
    );
  }

  const breathPoints = new Set(passage.breathPoints);

  // One delegated handler rather than several hundred listeners. Keyboard
  // users get the nudge controls beside the transport instead.
  const handleClick = onWordSelect
    ? (event: MouseEvent<HTMLDivElement>) => {
        const target = (event.target as HTMLElement).closest('[data-word-index]');
        if (!target) return;
        const index = Number((target as HTMLElement).dataset.wordIndex);
        if (Number.isFinite(index)) onWordSelect(index);
      }
    : undefined;

  return (
    <div
      className={`px-6 py-7 font-display font-medium tracking-[-0.012em] ${scale} ${
        onWordSelect ? 'cursor-pointer' : ''
      }`}
      onClick={handleClick}
    >
      {passage.words.map((word, index) => {
        const classes = ['word'];
        const notes: string[] = [];

        if (mode === 'reading') {
          if (index < currentWordIndex) classes.push('word--past');
          else if (index === currentWordIndex) classes.push('word--now');
        }

        if (mode === 'report') {
          const onset = onsetByWord.get(index);
          if (onset) {
            classes.push(`word--${onset.band}`);
            notes.push(`${onset.band} start, ${Math.round(onset.attackMs)} ms attack`);
          }
          const pause = pauseByWord.get(index);
          if (pause) {
            classes.push('word--blocked');
            notes.push(
              `${(pause.durationMs / 1000).toFixed(1)}s unexpected pause before this word` +
                (pause.evidence.length ? ` — ${pause.evidence.join(', ')}` : ''),
            );
          }
        }

        const pause = pauseByWord.get(index);

        return (
          <Fragment key={index}>
            {pause && (
              <span
                className="inline-block w-0 overflow-visible align-[0.35em] text-[11px] font-bold text-clay-500"
                aria-hidden="true"
              >
                ⌄
              </span>
            )}
            <span
              className={classes.join(' ')}
              data-word-index={index}
              title={notes.length ? notes.join(' · ') : undefined}
            >
              {word.text}
            </span>
            {breathPoints.has(index) && mode !== 'report' ? (
              <span className="inline-block w-[0.5em] text-center text-sand-300 select-none" aria-hidden="true">
                ·
              </span>
            ) : (
              ' '
            )}
          </Fragment>
        );
      })}
    </div>
  );
}
