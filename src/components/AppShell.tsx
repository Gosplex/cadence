import { useEffect, useState } from 'react';
import {
  AudioLines,
  ChartNoAxesColumn,
  Menu,
  Settings as SettingsIcon,
  Sparkles,
  X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

export type View = 'landing' | 'practice' | 'progress' | 'settings';

type Props = {
  view: View;
  onNavigate: (view: View) => void;
  points: number;
  rank: number;
  rankName: string;
  rankProgress: number;
  showPoints: boolean;
  /** Focus mode hides the chrome without unmounting it. */
  focused?: boolean;
  children: React.ReactNode;
};

const NAV: { id: View; label: string; Icon: LucideIcon }[] = [
  { id: 'practice', label: 'Practice', Icon: AudioLines },
  { id: 'progress', label: 'Progress', Icon: ChartNoAxesColumn },
  { id: 'settings', label: 'Settings', Icon: SettingsIcon },
];

/**
 * The application frame.
 *
 * A fixed rail on the left and content on the right, which is the layout
 * people already know from every tool they use for work. The rail is dark so
 * the reading surface next to it reads as the bright, primary object.
 */
export function AppShell({
  view,
  onNavigate,
  points,
  rank,
  rankName,
  rankProgress,
  showPoints,
  focused = false,
  children,
}: Props) {
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    setDrawerOpen(false);
  }, [view]);

  return (
    <div className={focused ? 'min-h-screen' : 'min-h-screen lg:grid lg:grid-cols-[262px_1fr]'}>
      {/* ---------------------------- Rail ---------------------------- */}
      <aside
        aria-hidden={focused}
        className={`${focused ? 'hidden' : ''} fixed inset-y-0 left-0 z-50 flex w-[262px] flex-col bg-sand-950 px-3.5 py-5
          transition-transform duration-300 ease-[cubic-bezier(0.22,0.8,0.3,1)]
          lg:static lg:translate-x-0
          ${drawerOpen ? 'translate-x-0' : '-translate-x-full'}`}
      >
        <button
          type="button"
          onClick={() => onNavigate('landing')}
          className="flex items-center gap-2.5 rounded-lg px-2 py-1 text-left"
        >
          <Wordmark />
          <span className="font-display text-[16.5px] font-extrabold tracking-tight text-white">
            Cadence
          </span>
        </button>

        <nav className="mt-7 flex flex-col gap-1" aria-label="Sections">
          <p className="px-3 pb-2 text-[10.5px] font-bold uppercase tracking-[0.12em] text-sand-600">
            Workspace
          </p>
          {NAV.map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              className="side-link"
              aria-current={view === id ? 'page' : undefined}
              onClick={() => onNavigate(id)}
            >
              <Icon size={17} strokeWidth={2} />
              {label}
            </button>
          ))}
        </nav>

        <div className="mt-auto">
          {showPoints && (
            <div className="rounded-card border border-white/8 bg-white/5 p-4">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-[0.1em] text-sand-500">
                  Rank {rank}
                </span>
                <Sparkles size={14} className="text-umber-400" />
              </div>
              <p className="mt-1.5 font-display text-[15px] font-bold text-white">{rankName}</p>

              <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-umber-400 transition-[width] duration-700 ease-[cubic-bezier(0.22,0.8,0.3,1)]"
                  style={{ width: `${Math.round(rankProgress * 100)}%` }}
                />
              </div>

              <p className="mt-2.5 font-mono text-[12px] tabular-nums text-sand-400">
                {points.toLocaleString()} points
              </p>
            </div>
          )}

          <p className="mt-4 px-2 text-[11.5px] leading-relaxed text-sand-600">
            Runs entirely in your browser. No audio is ever stored.
          </p>
        </div>
      </aside>

      {drawerOpen && !focused && (
        <button
          type="button"
          aria-label="Close menu"
          className="fixed inset-0 z-40 bg-sand-950/50 backdrop-blur-sm lg:hidden"
          onClick={() => setDrawerOpen(false)}
        />
      )}

      {/* -------------------------- Content --------------------------- */}
      <div className={`flex min-h-screen flex-col ${focused ? 'bg-sand-950' : 'bg-sand-100'}`}>
        <header
          className={`${focused ? 'hidden' : ''} sticky top-0 z-30 flex items-center gap-3 border-b border-sand-200 bg-sand-50/85 px-4 py-3 backdrop-blur-xl lg:hidden`}
        >
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => setDrawerOpen((open) => !open)}
            aria-label="Open menu"
          >
            {drawerOpen ? <Menu size={18} /> : <Menu size={18} />}
          </button>
          <span className="font-display text-[15px] font-extrabold tracking-tight">Cadence</span>
          {showPoints && (
            <span className="ml-auto inline-flex items-center gap-1.5 rounded-full border border-sand-200 bg-white px-3 py-1 font-mono text-[12px] tabular-nums text-sand-700">
              <Sparkles size={13} className="text-umber-500" />
              {points.toLocaleString()}
            </span>
          )}
        </header>

        {children}
      </div>
    </div>
  );
}

/** Closes the mobile drawer from inside a page. */
export function CloseDrawerIcon() {
  return <X size={18} />;
}

/**
 * The mark is the line — the same object the app draws under the words while
 * you read, frozen at a single moment.
 */
function Wordmark() {
  return (
    <span className="grid size-9 place-items-center rounded-[11px] bg-gradient-to-b from-umber-400 to-umber-600 shadow-[0_4px_12px_-4px_rgba(142,80,44,0.9)]">
      <svg width="19" height="14" viewBox="0 0 19 14" fill="none" aria-hidden="true">
        <path
          d="M2 7h1.4M16.6 7H18"
          stroke="white"
          strokeOpacity="0.55"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        <path
          d="M5.2 4.6v4.8M8 1.6v10.8M10.8 3.4v7.2M13.6 5.6v2.8"
          stroke="white"
          strokeWidth="1.9"
          strokeLinecap="round"
        />
      </svg>
    </span>
  );
}
