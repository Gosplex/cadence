/**
 * Level presentation.
 *
 * The six levels are a real sequence, so the accent walks the umber ramp as
 * the passages get harder — cool jade at the warm-up end, deep umber at the
 * unscripted end. Kept out of the view layer so the rail, the report header
 * and the landing page cannot drift apart.
 */

import { BookOpen, Flame, MessageSquare, Mic, ScrollText, Sprout } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

export type LevelTheme = {
  n: number;
  name: string;
  tagline: string;
  Icon: LucideIcon;
  /** Tailwind-compatible CSS colour values, used for rings and accents. */
  accent: string;
  tint: string;
};

export const LEVELS: LevelTheme[] = [
  {
    n: 1,
    name: 'Single words',
    tagline: 'Soft beginnings. A warm-up.',
    Icon: Sprout,
    accent: 'var(--color-jade-500)',
    tint: 'var(--color-jade-100)',
  },
  {
    n: 2,
    name: 'Short phrases',
    tagline: 'Three to five words at a time.',
    Icon: MessageSquare,
    accent: 'var(--color-steel-500)',
    tint: 'var(--color-steel-100)',
  },
  {
    n: 3,
    name: 'Simple sentences',
    tagline: 'Everyday words, one breath each.',
    Icon: BookOpen,
    accent: 'var(--color-umber-400)',
    tint: 'var(--color-umber-100)',
  },
  {
    n: 4,
    name: 'Full passages',
    tagline: 'Paragraphs with mixed sounds.',
    Icon: ScrollText,
    accent: 'var(--color-umber-500)',
    tint: 'var(--color-umber-100)',
  },
  {
    n: 5,
    name: 'Hard sounds',
    tagline: 'Loaded with p, b, t, d, k and g.',
    Icon: Flame,
    accent: 'var(--color-clay-500)',
    tint: 'var(--color-clay-100)',
  },
  {
    n: 6,
    name: 'Off the page',
    tagline: 'No script. Just a prompt.',
    Icon: Mic,
    accent: 'var(--color-umber-700)',
    tint: 'var(--color-umber-200)',
  },
];

export const levelTheme = (n: number): LevelTheme => LEVELS[Math.min(Math.max(n, 1), 6) - 1];
