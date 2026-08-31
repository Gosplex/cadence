import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronRight,
  CircleStop,
  Info,
  Lock,
  LockOpen,
  Mic,
  Trash2,
  TriangleAlert,
} from 'lucide-react';
import type { AppState, Frame, Passage, SessionRecord } from '../types';
import { PASSAGES } from '../data/passages.generated';
import { AudioEngine, MicrophoneError } from '../audio/engine';
import { LiveTracker, advanceWordIndex } from '../audio/live';
import { analyseSession } from '../audio/analysis';
import { ATTEMPTS_TO_UNLOCK, attemptsUntilUnlock, newSessionId } from '../state/storage';
import { LEVELS, levelTheme } from '../lib/levels';
import { PassageText } from './PassageText';
import { Waveform } from './Waveform';
import { PaceDial, VolumeMeter } from './Instruments';
import { formatDuration } from '../lib/format';

type Phase = 'idle' | 'opening' | 'calibrating' | 'recording' | 'analysing';

type Props = {
  state: AppState;
  onSessionComplete: (session: SessionRecord) => void;
  onFocusChange: (focused: boolean) => void;
};

export function PracticeView({ state, onSessionComplete, onFocusChange }: Props) {
  const { progress } = state;

  const [level, setLevel] = useState<number>(() => Math.min(progress.unlockedLevel, 6));
  const [showAllLevels, setShowAllLevels] = useState(false);
  const [passageId, setPassageId] = useState<string>(
    () => PASSAGES.find((p) => p.level === Math.min(progress.unlockedLevel, 6))?.id ?? PASSAGES[0].id,
  );

  const [phase, setPhase] = useState<Phase>('idle');
  const [problem, setProblem] = useState<string | null>(null);
  const [live, setLive] = useState({ level: 0, pace: 0, elapsedMs: 0 });
  const [wordIndex, setWordIndex] = useState(-1);
  const [noiseFloorDb, setNoiseFloorDb] = useState<number | null>(null);

  const engineRef = useRef<AudioEngine | null>(null);
  const trackerRef = useRef<LiveTracker | null>(null);
  const thresholdRef = useRef<number>(-50);
  const wordIndexRef = useRef(-1);
  const startedAtRef = useRef(0);

  const levelPassages = useMemo(() => PASSAGES.filter((p) => p.level === level), [level]);
  const passage = useMemo<Passage>(
    () => levelPassages.find((p) => p.id === passageId) ?? levelPassages[0],
    [levelPassages, passageId],
  );
  const theme = levelTheme(passage.level);

  const recording = phase === 'recording';
  const inFocus = recording || phase === 'calibrating' || phase === 'analysing';

  useEffect(() => onFocusChange(inFocus), [inFocus, onFocusChange]);

  useEffect(() => {
    if (!levelPassages.some((p) => p.id === passageId)) {
      setPassageId(levelPassages[0]?.id ?? PASSAGES[0].id);
    }
  }, [levelPassages, passageId]);

  useEffect(
    () => () => {
      void engineRef.current?.dispose();
      engineRef.current = null;
    },
    [],
  );

  /* ---------------------------------------------------------------- */
  /* Session flow                                                      */
  /* ---------------------------------------------------------------- */

  const handleFrames = useCallback((frames: Frame[]) => {
    const tracker = trackerRef.current;
    if (!tracker) return;
    tracker.push(frames);
    const snapshot = tracker.state;
    setLive({ level: snapshot.level, pace: snapshot.pace, elapsedMs: snapshot.elapsedMs });
  }, []);

  const begin = useCallback(async () => {
    setProblem(null);
    setPhase('opening');

    try {
      if (!engineRef.current) engineRef.current = new AudioEngine();
      const engine = engineRef.current;
      await engine.init();

      setPhase('calibrating');
      engine.onFrames = null;
      const calibration = await engine.calibrate(1200);
      thresholdRef.current = calibration.silenceThreshold;
      setNoiseFloorDb(calibration.noiseFloorDb);

      trackerRef.current = new LiveTracker(calibration.silenceThreshold);
      engine.onFrames = handleFrames;

      wordIndexRef.current = -1;
      setWordIndex(-1);
      setLive({ level: 0, pace: 0, elapsedMs: 0 });
      startedAtRef.current = Date.now();

      engine.start();
      setPhase('recording');
    } catch (error) {
      setProblem(
        error instanceof MicrophoneError
          ? error.message
          : 'Something went wrong opening the microphone.',
      );
      setPhase('idle');
    }
  }, [handleFrames]);

  const finish = useCallback(async () => {
    const engine = engineRef.current;
    if (!engine) return;

    setPhase('analysing');
    engine.onFrames = null;
    const frames = engine.stop();
    const durationMs = Date.now() - startedAtRef.current;

    await new Promise((resolve) => setTimeout(resolve, 0));
    const metrics = analyseSession({ frames, passage, silenceThreshold: thresholdRef.current });

    setPhase('idle');
    onSessionComplete({
      id: newSessionId(),
      passageId: passage.id,
      level: passage.level,
      timestamp: Date.now(),
      durationMs,
      metrics,
      environment: { noiseFloorDb: noiseFloorDb ?? -60, sampleRate: engine.sampleRate },
    });
  }, [noiseFloorDb, onSessionComplete, passage]);

  const cancel = useCallback(() => {
    engineRef.current?.stop();
    if (engineRef.current) engineRef.current.onFrames = null;
    setPhase('idle');
    setWordIndex(-1);
    wordIndexRef.current = -1;
  }, []);

  /* ---------------------------------------------------------------- */
  /* Passage highlight                                                 */
  /* ---------------------------------------------------------------- */

  useEffect(() => {
    if (phase !== 'recording' || passage.isUnscripted) return;
    const id = window.setInterval(() => {
      const tracker = trackerRef.current;
      if (!tracker) return;
      const next = advanceWordIndex(
        passage.syllableStarts,
        tracker.state.syllableCount,
        wordIndexRef.current,
      );
      if (next !== wordIndexRef.current) {
        wordIndexRef.current = next;
        setWordIndex(next);
      }
    }, 220);
    return () => window.clearInterval(id);
  }, [phase, passage]);

  const resyncTo = useCallback((index: number) => {
    wordIndexRef.current = index;
    setWordIndex(index);
  }, []);

  /* ---------------------------------------------------------------- */
  /* Render                                                            */
  /* ---------------------------------------------------------------- */

  const busy = phase === 'opening' || phase === 'calibrating' || phase === 'analysing';
  const analyser = engineRef.current?.getAnalyser() ?? null;
  const noiseFloorFraction = noiseFloorDb === null ? 0 : (noiseFloorDb + 60) / 54;

  /* ---- Focus mode: everything except the reading surface goes away ---- */
  if (inFocus) {
    return (
      <div className="night flex flex-1 flex-col px-4 py-8 sm:px-6">
        <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center">
          <div className="mb-5 flex items-center gap-3">
            <span
              className="grid size-9 place-items-center rounded-[11px]"
              style={{ background: 'rgba(255,255,255,0.08)', color: theme.accent }}
            >
              <theme.Icon size={17} />
            </span>
            <div className="min-w-0">
              <p className="truncate font-display text-[15px] font-bold text-white">
                {passage.title}
              </p>
              <p className="text-[12px] text-white/45">
                Level {passage.level} · {theme.name}
              </p>
            </div>
            {recording && (
              <span className="ml-auto inline-flex items-center gap-2 rounded-full bg-white/8 px-3 py-1.5 font-mono text-[12.5px] tabular-nums text-white/85">
                <span className="size-1.5 animate-breathe rounded-full bg-clay-500" />
                {formatDuration(live.elapsedMs)}
              </span>
            )}
          </div>

          <div className="overflow-hidden rounded-panel border border-white/8 bg-white/4 backdrop-blur-xl">
            {phase === 'calibrating' ? (
              <Interstitial
                title="Measuring your room"
                body="A moment of quiet, so the soft parts of your voice are not mistaken for silence."
                ring
              />
            ) : phase === 'analysing' ? (
              <Interstitial title="Working it out" body="All on your device. One second." />
            ) : (
              <div className="text-white/90">
                <PassageText
                  passage={passage}
                  mode="reading"
                  currentWordIndex={wordIndex}
                  size={passage.level <= 3 ? 'lg' : 'md'}
                  onWordSelect={!passage.isUnscripted ? resyncTo : undefined}
                />
              </div>
            )}

            <div className="border-t border-white/8">
              <Waveform
                analyser={analyser}
                active={recording}
                dark
                restingLabel={phase === 'analysing' ? 'Reading finished' : 'Listening'}
              />
            </div>

            {recording && (
              <div className="flex items-center gap-6 border-t border-white/8 px-6 py-4">
                <VolumeMeter level={live.level} noiseFloorFraction={noiseFloorFraction} dark />
                <PaceDial pace={live.pace} range={passage.targetPaceRange} dark />
              </div>
            )}
          </div>

          {recording && (
            <>
              <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
                <button type="button" className="btn btn-primary btn-lg" onClick={finish}>
                  <CircleStop size={17} />
                  Finish reading
                </button>
                {!passage.isUnscripted && (
                  <>
                    <button
                      type="button"
                      className="btn btn-sm text-white/60 hover:bg-white/10 hover:text-white"
                      onClick={() => resyncTo(Math.max(0, wordIndex - 3))}
                    >
                      <ArrowLeft size={15} />
                      Back 3
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm text-white/60 hover:bg-white/10 hover:text-white"
                      onClick={() => resyncTo(Math.min(passage.words.length - 1, wordIndex + 3))}
                    >
                      Forward 3
                      <ArrowRight size={15} />
                    </button>
                  </>
                )}
                <button
                  type="button"
                  className="btn btn-sm text-white/40 hover:bg-white/10 hover:text-white"
                  onClick={cancel}
                >
                  <Trash2 size={15} />
                  Discard
                </button>
              </div>

              <p className="mt-4 text-center text-[12.5px] text-white/40">
                Nothing is being judged. If the highlight drifts, tap the word you are really on.
              </p>
            </>
          )}
        </div>
      </div>
    );
  }

  /* ---- Setup: rail of levels beside the reading stage ---- */
  return (
    <div className="mx-auto w-full max-w-[1180px] flex-1 px-4 py-7 sm:px-7 lg:py-10">
      <header className="mb-7 animate-rise">
        <p className="eyebrow">Practice</p>
        <h1 className="mt-1.5 text-[26px] leading-tight sm:text-[30px]">
          Pick a passage and read it out loud.
        </h1>
        <p className="mt-1.5 max-w-xl text-[14.5px] text-sand-500">
          Two minutes a session. The screen goes quiet while you read; everything measured turns up
          afterwards.
        </p>
      </header>

      <div className="grid items-start gap-6 lg:grid-cols-[340px_1fr]">
        {/* ------------------------- Level rail ------------------------- */}
        <aside className="animate-rise panel">
          <div className="card-head">
            <span className="card-title">Levels</span>
            <span className="ml-auto font-mono text-[11.5px] tabular-nums text-sand-400">
              {progress.unlockedLevel} of 6 open
            </span>
          </div>

          <div className="p-2">
            {LEVELS.map((info) => {
              const unlocked = info.n <= progress.unlockedLevel || showAllLevels;
              const attempts = progress.attemptsByLevel[info.n] ?? 0;
              const remaining = attemptsUntilUnlock(progress, info.n - 1);
              const complete = attempts >= ATTEMPTS_TO_UNLOCK;
              const selected = level === info.n;

              return (
                <button
                  key={info.n}
                  type="button"
                  disabled={!unlocked}
                  aria-pressed={selected}
                  onClick={() => setLevel(info.n)}
                  className={`group flex w-full items-center gap-3 rounded-[11px] px-2.5 py-2.5 text-left
                    transition-all duration-200 disabled:cursor-default
                    ${selected ? 'bg-umber-50 ring-1 ring-umber-200' : 'hover:bg-sand-50'}`}
                >
                  <span
                    className="relative grid size-10 shrink-0 place-items-center rounded-[11px] transition-transform duration-300 group-hover:scale-105"
                    style={{
                      background: unlocked ? info.tint : 'var(--color-sand-100)',
                      color: unlocked ? info.accent : 'var(--color-sand-400)',
                    }}
                  >
                    {unlocked ? <info.Icon size={18} /> : <Lock size={16} />}
                    {complete && (
                      <span className="absolute -bottom-1 -right-1 grid size-[17px] place-items-center rounded-full border-2 border-white bg-jade-500 text-white">
                        <Check size={9} strokeWidth={3.5} />
                      </span>
                    )}
                  </span>

                  <span className="min-w-0 flex-1">
                    <span
                      className={`block truncate font-display text-[13.5px] font-bold tracking-tight ${
                        unlocked ? 'text-sand-900' : 'text-sand-400'
                      }`}
                    >
                      {info.name}
                    </span>
                    {unlocked ? (
                      <span className="mt-1 flex items-center gap-1.5">
                        <span className="h-1 w-14 overflow-hidden rounded-full bg-sand-200">
                          <span
                            className="block h-full rounded-full transition-[width] duration-700"
                            style={{
                              width: `${(Math.min(attempts, ATTEMPTS_TO_UNLOCK) / ATTEMPTS_TO_UNLOCK) * 100}%`,
                              background: info.accent,
                            }}
                          />
                        </span>
                        <span className="font-mono text-[10.5px] tabular-nums text-sand-400">
                          {attempts}/{ATTEMPTS_TO_UNLOCK}
                        </span>
                      </span>
                    ) : (
                      <span className="text-[12px] text-sand-400">
                        {remaining} more on level {info.n - 1}
                      </span>
                    )}
                  </span>

                  {selected && <ChevronRight size={15} className="shrink-0 text-umber-500" />}
                </button>
              );
            })}
          </div>

          {progress.unlockedLevel < 6 && (
            <div className="border-t border-sand-200 p-3">
              <button
                type="button"
                className="btn btn-ghost btn-sm w-full"
                onClick={() => setShowAllLevels((v) => !v)}
              >
                <LockOpen size={14} />
                {showAllLevels ? 'Hide locked levels' : 'Unlock every level'}
              </button>
              {showAllLevels && (
                <p className="mt-2 px-1 text-[12px] leading-relaxed text-sand-500">
                  If you have been in therapy for years, you should not have to read single words
                  first.
                </p>
              )}
            </div>
          )}
        </aside>

        {/* --------------------------- Stage --------------------------- */}
        <div className="flex flex-col gap-4">
          {levelPassages.length > 1 && (
            <div className="flex flex-wrap gap-2">
              {levelPassages.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  className="chip"
                  aria-pressed={option.id === passage.id}
                  onClick={() => setPassageId(option.id)}
                >
                  {option.title}
                </button>
              ))}
            </div>
          )}

          <section className="panel animate-rise">
            <div className="flex items-center gap-3 border-b border-sand-200 px-5 py-4">
              <span
                className="grid size-10 place-items-center rounded-[11px]"
                style={{ background: theme.tint, color: theme.accent }}
              >
                <theme.Icon size={18} />
              </span>
              <div className="min-w-0">
                <p className="truncate font-display text-[15px] font-bold tracking-tight">
                  {passage.title}
                </p>
                <p className="text-[12.5px] text-sand-500">
                  Level {passage.level} · target {passage.targetPaceRange[0]}–
                  {passage.targetPaceRange[1]} syll/sec
                </p>
              </div>
              <span className="ml-auto hidden items-center gap-1.5 rounded-full border border-sand-200 px-2.5 py-1 font-mono text-[11px] tabular-nums text-sand-500 sm:inline-flex">
                {passage.totalSyllables} syll
              </span>
            </div>

            <p className="px-6 pt-5 text-[13.5px] text-sand-500">{passage.blurb}</p>

            <PassageText
              passage={passage}
              mode="plain"
              size={passage.level <= 3 ? 'lg' : 'md'}
            />

            <div className="border-t border-sand-200">
              <Waveform analyser={null} active={false} restingLabel="Your voice appears here" />
            </div>
          </section>

          {problem && (
            <div className="flex items-start gap-2.5 rounded-card border border-amber-500/30 bg-amber-100 px-4 py-3 text-[13.5px] text-umber-800">
              <TriangleAlert size={16} className="mt-0.5 shrink-0 text-amber-600" />
              <span>{problem}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              className="btn btn-primary btn-lg"
              onClick={begin}
              disabled={busy}
            >
              <Mic size={17} />
              {phase === 'opening' ? 'Opening the mic…' : 'Start reading'}
            </button>
            <p className="flex items-center gap-1.5 text-[12.5px] text-sand-500">
              <Info size={14} className="shrink-0" />
              Your room gets measured first — about a second of quiet.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

function Interstitial({ title, body, ring = false }: { title: string; body: string; ring?: boolean }) {
  return (
    <div className="grid place-items-center gap-3 px-6 py-16 text-center">
      {ring && (
        <svg width="46" height="46" viewBox="0 0 46 46" aria-hidden="true" className="text-umber-300">
          <circle cx="23" cy="23" r="19" fill="none" stroke="currentColor" strokeOpacity="0.25" strokeWidth="3" />
          <circle
            cx="23"
            cy="23"
            r="19"
            fill="none"
            stroke="currentColor"
            strokeWidth="3"
            strokeLinecap="round"
            strokeDasharray="119"
            strokeDashoffset="119"
            style={{ animation: 'countdown 1.2s linear forwards' }}
          />
        </svg>
      )}
      <h3 className="font-display text-[17px] font-bold text-white">{title}</h3>
      <p className="max-w-sm text-[13px] leading-relaxed text-white/50">{body}</p>
    </div>
  );
}
