import { useCallback, useState } from 'react';
import type { SessionRecord } from './types';
import { useAppState } from './state/useAppState';
import { standingFor } from './lib/gamify';
import { AppShell } from './components/AppShell';
import type { View } from './components/AppShell';
import { LandingView } from './components/LandingView';
import { PracticeView } from './components/PracticeView';
import { ReportView } from './components/ReportView';
import { ProgressView } from './components/ProgressView';
import { SettingsView } from './components/SettingsView';

export default function App() {
  const { state, saveError, recordSession, updateSettings, replaceState, eraseHistory } =
    useAppState();

  // Returning practitioners land in the app, not on the pitch. The landing page
  // stays reachable from the wordmark either way.
  const [view, setView] = useState<View>(() => (state.sessions.length > 0 ? 'practice' : 'landing'));
  const [report, setReport] = useState<SessionRecord | null>(null);
  const [focused, setFocused] = useState(false);

  const go = useCallback((next: View) => {
    setView(next);
    setReport(null);
    window.scrollTo({ top: 0 });
  }, []);

  const handleSessionComplete = useCallback(
    (session: SessionRecord) => {
      recordSession(session);
      setReport(session);
      window.scrollTo({ top: 0 });
    },
    [recordSession],
  );

  const leaveReport = useCallback(() => {
    setReport(null);
    window.scrollTo({ top: 0 });
  }, []);

  const standing = standingFor(state.sessions);

  const body = report ? (
    <ReportView session={report} state={state} onPracticeAgain={leaveReport} onDone={leaveReport} />
  ) : view === 'progress' ? (
    <ProgressView state={state} />
  ) : view === 'settings' ? (
    <SettingsView
      state={state}
      onUpdateSettings={updateSettings}
      onReplaceState={replaceState}
      onEraseHistory={eraseHistory}
    />
  ) : (
    <PracticeView
      state={state}
      onSessionComplete={handleSessionComplete}
      onFocusChange={setFocused}
    />
  );

  if (view === 'landing' && !report) {
    return (
      <AppShell
        view={view}
        onNavigate={go}
        points={standing.points}
        rank={standing.rank}
        rankName={standing.rankName}
        rankProgress={standing.progress}
        showPoints={state.sessions.length > 0}
      >
        <LandingView onStart={() => go('practice')} hasHistory={state.sessions.length > 0} />
        <Footer />
      </AppShell>
    );
  }

  return (
    <AppShell
      view={view}
      onNavigate={go}
      points={standing.points}
      rank={standing.rank}
      rankName={standing.rankName}
      rankProgress={standing.progress}
      showPoints={state.sessions.length > 0}
      focused={focused}
    >
      {saveError && !focused && (
        <div className="mx-auto w-full max-w-[1180px] px-4 pt-6 sm:px-7">
          <div
            className="rounded-card border border-amber-500/30 bg-amber-100 px-4 py-3 text-[13.5px] text-umber-800"
            role="alert"
          >
            {saveError}
          </div>
        </div>
      )}
      {body}
      {!focused && <Footer />}
    </AppShell>
  );
}

function Footer() {
  return (
    <footer className="border-t border-sand-200 px-5 py-6 text-center text-[12px] leading-relaxed text-sand-400">
      Runs entirely in your browser. Nothing is uploaded and no audio is stored. Not a diagnostic
      tool, and not a substitute for a speech and language therapist.
    </footer>
  );
}
