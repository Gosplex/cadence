import { useCallback, useEffect, useRef, useState } from 'react';
import type { AppState, SessionRecord, Settings } from '../types';
import { addSession, clearSessions, loadState, saveState } from './storage';

/**
 * Single source of truth for persisted state.
 *
 * Writes are synchronous and immediate: someone who finishes a session and
 * closes the tab should still have that session next week.
 */
export function useAppState() {
  const [state, setState] = useState<AppState>(() => loadState());
  const [saveError, setSaveError] = useState<string | null>(null);
  const firstRender = useRef(true);

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    const result = saveState(state);
    setSaveError(result.ok ? null : result.reason);
  }, [state]);

  const recordSession = useCallback((session: SessionRecord) => {
    setState((current) => addSession(current, session));
  }, []);

  const updateSettings = useCallback((patch: Partial<Settings>) => {
    setState((current) => ({ ...current, settings: { ...current.settings, ...patch } }));
  }, []);

  const replaceState = useCallback((next: AppState) => {
    setState(next);
  }, []);

  const eraseHistory = useCallback(() => {
    setState((current) => clearSessions(current));
  }, []);

  return { state, saveError, recordSession, updateSettings, replaceState, eraseHistory };
}
