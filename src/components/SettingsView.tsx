import { useRef, useState } from 'react';
import {
  Download,
  Eye,
  EyeOff,
  Info,
  PenLine,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { AppState, Settings } from '../types';
import { exportBlob, exportFilename, importState } from '../state/storage';

type Props = {
  state: AppState;
  onUpdateSettings: (patch: Partial<Settings>) => void;
  onReplaceState: (next: AppState) => void;
  onEraseHistory: () => void;
};

export function SettingsView({ state, onUpdateSettings, onReplaceState, onEraseHistory }: Props) {
  const [message, setMessage] = useState<string | null>(null);
  const [confirmingErase, setConfirmingErase] = useState(false);
  const [keyVisible, setKeyVisible] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const download = () => {
    const url = URL.createObjectURL(exportBlob(state));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = exportFilename();
    anchor.click();
    URL.revokeObjectURL(url);
    setMessage(`Exported ${state.sessions.length} session${state.sessions.length === 1 ? '' : 's'}.`);
  };

  const handleFile = async (file: File) => {
    const result = importState(state, await file.text());
    if (!result.ok) {
      setMessage(result.reason);
      return;
    }
    onReplaceState(result.state);
    setMessage(
      result.added === 0
        ? 'Nothing new in that file — those sessions are already here.'
        : `Added ${result.added} session${result.added === 1 ? '' : 's'}.`,
    );
  };

  return (
    <div className="mx-auto w-full max-w-[820px] flex-1 px-4 py-7 sm:px-7 lg:py-10">
      <header className="mb-6 animate-rise">
        <p className="eyebrow">Settings</p>
        <h1 className="mt-1.5 text-[26px] leading-tight sm:text-[30px]">
          Your data, and one optional extra
        </h1>
      </header>

      <div className="flex flex-col gap-5">
        {/* --- Data --- */}
        <section className="panel animate-rise">
          <div className="card-head">
            <ShieldCheck size={15} className="text-umber-500" />
            <span className="card-title">Where your data lives</span>
          </div>
          <div className="p-5">
            <p className="text-[13.5px] leading-relaxed text-sand-500">
              Everything stays in this browser, on this device. No account exists, nothing is
              uploaded, and the audio itself is never saved — only the numbers worked out from it,
              while you are still on the page. Clearing your browser data clears this too, which is
              why the export button exists.
            </p>

            <div className="mt-4 flex flex-wrap gap-2.5">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={download}
                disabled={state.sessions.length === 0}
              >
                <Download size={15} />
                Export history
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => fileInput.current?.click()}
              >
                <Upload size={15} />
                Import history
              </button>
              <input
                ref={fileInput}
                type="file"
                accept="application/json,.json"
                hidden
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) void handleFile(file);
                  event.target.value = '';
                }}
              />
            </div>

            <p className="mt-3 text-[12.5px] leading-relaxed text-sand-400">
              Importing merges rather than replaces, so moving between a phone and a laptop is safe
              in both directions.
            </p>
          </div>
        </section>

        {/* --- LLM --- */}
        <section className="panel animate-rise">
          <div className="card-head">
            <PenLine size={15} className="text-umber-500" />
            <span className="card-title">Written summary</span>
            <span className="ml-auto text-[12px] text-sand-400">Optional</span>
          </div>
          <div className="p-5">
            <label className="flex cursor-pointer items-start gap-3">
              <input
                type="checkbox"
                checked={state.settings.llmEnabled}
                onChange={(event) => onUpdateSettings({ llmEnabled: event.target.checked })}
                className="mt-0.5 size-[18px] accent-[var(--color-umber-500)]"
              />
              <span>
                <span className="block text-[14px] font-semibold text-sand-900">
                  Have a language model write the session note
                </span>
                <span className="mt-0.5 block text-[13px] leading-relaxed text-sand-500">
                  Off by default. Reports work fully without it — this rewrites the same numbers in
                  warmer language and can comment across several sessions.
                </span>
              </span>
            </label>

            {state.settings.llmEnabled && (
              <div className="mt-5 border-t border-sand-200 pt-5">
                <label
                  htmlFor="api-key"
                  className="text-[12.5px] font-semibold text-sand-700"
                >
                  Your Anthropic API key
                </label>
                <div className="mt-1.5 flex gap-2">
                  <input
                    id="api-key"
                    type={keyVisible ? 'text' : 'password'}
                    value={state.settings.apiKey ?? ''}
                    placeholder="sk-ant-…"
                    autoComplete="off"
                    spellCheck={false}
                    onChange={(event) => onUpdateSettings({ apiKey: event.target.value })}
                    className="min-w-0 flex-1 rounded-[10px] border border-sand-200 bg-sand-50 px-3.5 py-2.5 font-mono text-[12.5px] outline-none transition-colors focus:border-umber-400 focus:bg-white"
                  />
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setKeyVisible((v) => !v)}
                    aria-label={keyVisible ? 'Hide key' : 'Show key'}
                  >
                    {keyVisible ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                  {state.settings.apiKey && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => onUpdateSettings({ apiKey: '' })}
                      aria-label="Remove key"
                    >
                      <X size={15} />
                    </button>
                  )}
                </div>

                <div className="mt-3.5 flex gap-2.5 rounded-card border border-sand-200 bg-sand-50 p-3.5">
                  <Info size={15} className="mt-0.5 shrink-0 text-sand-400" />
                  <p className="text-[12.5px] leading-relaxed text-sand-500">
                    The key is stored in this browser and sent straight to Anthropic from your
                    device. What goes with it: pace, pause counts, onset percentages, breath figures
                    and pitch change, for this session and the last five on the same passage. No
                    audio, because none exists, and no transcript, because none is made.
                  </p>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* --- Erase --- */}
        <section className="panel animate-rise">
          <div className="card-head">
            <Trash2 size={15} className="text-sand-400" />
            <span className="card-title">Erase everything</span>
          </div>
          <div className="p-5">
            <p className="text-[13.5px] leading-relaxed text-sand-500">
              Deletes every session and resets your levels. This cannot be undone, and there is no
              copy anywhere else.
            </p>
            <div className="mt-4 flex flex-wrap gap-2.5">
              {confirmingErase ? (
                <>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => {
                      onEraseHistory();
                      setConfirmingErase(false);
                      setMessage('History erased.');
                    }}
                  >
                    Yes, erase {state.sessions.length} session
                    {state.sessions.length === 1 ? '' : 's'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={() => setConfirmingErase(false)}
                  >
                    Keep it
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setConfirmingErase(true)}
                  disabled={state.sessions.length === 0}
                >
                  <Trash2 size={15} />
                  Erase history
                </button>
              )}
            </div>
          </div>
        </section>

        {message && (
          <div
            className="flex gap-2.5 rounded-card border border-sand-200 bg-white p-4 text-[13px] text-sand-600"
            role="status"
          >
            <Info size={15} className="mt-0.5 shrink-0 text-sand-400" />
            {message}
          </div>
        )}

        {/* --- Limits --- */}
        <section className="panel animate-rise">
          <div className="card-head">
            <span className="card-title">What this is and is not</span>
          </div>
          <div className="flex flex-col gap-3 p-5 text-[13.5px] leading-relaxed text-sand-500">
            <p>
              Cadence measures sound. It counts syllables by picking peaks out of the energy
              envelope, finds pauses by watching the level fall, and decides whether a pause was
              expected by comparing where it landed against the punctuation of a passage it already
              knows. Pace and syllable counts are estimates. Pause classification needs a known
              script, so it is switched off for unscripted speaking.
            </p>
            <p>
              It does not recognise speech, does not diagnose anything, and does not score fluency.
              It is a practice and self-tracking tool. It is not a replacement for a speech and
              language therapist, and it does not pretend to be one.
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
