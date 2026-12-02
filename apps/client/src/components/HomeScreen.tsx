import { useEffect, useState, type FormEvent } from 'react';
import { ArrowRight, Download, HelpCircle, Loader2, Plus, Users } from 'lucide-react';
import { normalizeRoomCode, validatePlayerName } from '@kachuful/shared';
import { useGameStore } from '../store/useGameStore';
import { enterLandscapeFullscreenSync, exitLandscapeFullscreen } from '../lib/landscape';
import { canInstallPwa, subscribePwaInstall, triggerPwaInstall } from '../lib/pwa';
import { VersionBanner } from './VersionBanner';

export function HomeScreen() {
  const {
    savedName,
    autoLandscapeEnabled,
    createRoom,
    joinRoom,
    wakeServer,
    serverWakeStatus,
    isLoading,
    errorMessage,
    clearError,
  } = useGameStore();
  const [name, setName] = useState(savedName);
  const [roomCode, setRoomCode] = useState('');
  const [showRules, setShowRules] = useState(false);
  const [showInstall, setShowInstall] = useState(canInstallPwa);

  useEffect(() => {
    return subscribePwaInstall(() => {
      setShowInstall(canInstallPwa());
    });
  }, []);

  useEffect(() => {
    void wakeServer();
  }, [wakeServer]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('room');
    if (code) {
      setRoomCode(normalizeRoomCode(code));
    }
  }, []);

  const nameValidation = validatePlayerName(name);
  const normalizedCode = normalizeRoomCode(roomCode);
  const canSubmitName = nameValidation.valid && !isLoading;

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!nameValidation.valid) return;
    // Request fullscreen synchronously inside the user tap before any await
    void enterLandscapeFullscreenSync(autoLandscapeEnabled);
    clearError();
    const ok = await createRoom(nameValidation.sanitized);
    if (!ok) {
      await exitLandscapeFullscreen();
    }
  };

  const handleJoin = async (e: FormEvent) => {
    e.preventDefault();
    if (!nameValidation.valid || normalizedCode.length !== 5) return;
    // Request fullscreen synchronously inside the user tap before any await
    void enterLandscapeFullscreenSync(autoLandscapeEnabled);
    clearError();
    const ok = await joinRoom(normalizedCode, nameValidation.sanitized);
    if (!ok) {
      await exitLandscapeFullscreen();
    }
  };

  return (
    <div
      style={{
        paddingTop: 'calc(16px + env(safe-area-inset-top, 0px))',
        paddingBottom: 'calc(16px + env(safe-area-inset-bottom, 0px))',
        paddingLeft: 'calc(16px + env(safe-area-inset-left, 0px))',
        paddingRight: 'calc(16px + env(safe-area-inset-right, 0px))',
      }}
      className="min-h-[100dvh] flex flex-col items-center justify-center"
    >
      <div className="w-full max-w-md space-y-3 sm:space-y-4">
        <div className="text-center space-y-1">
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-white">Kachuful</h1>
          <p className="text-xs sm:text-sm font-medium text-white/85">
            Predict your tricks, follow suit, and outsmart your friends.
          </p>
        </div>

        <VersionBanner />

        {errorMessage && (
          <div
            role="alert"
            className="rounded-2xl bg-white text-black border-2 border-[#E4002B] px-4 py-3 text-sm font-semibold flex items-center justify-between gap-3 shadow-xl"
          >
            <span>{errorMessage}</span>
            <button
              type="button"
              onClick={clearError}
              className="min-h-[44px] px-2 text-[#E4002B] hover:underline text-xs font-bold shrink-0 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        <div className="rounded-[24px] bg-white text-black shadow-2xl p-4 sm:p-6 space-y-4">
          <div>
            <label
              htmlFor="player-name"
              className="block text-xs font-bold uppercase tracking-wider text-black/75 mb-1.5"
            >
              Your Display Name (1–15 chars)
            </label>
            <input
              id="player-name"
              type="text"
              inputMode="text"
              autoCapitalize="words"
              autoComplete="name"
              maxLength={20}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Meet"
              className="w-full min-h-[48px] rounded-xl bg-slate-100 border-2 border-slate-300 px-3.5 py-2.5 text-base text-black font-semibold placeholder:text-slate-400 focus:outline-none focus:border-[#000A3D]"
            />
            {!nameValidation.valid && (
              <p role="alert" className="mt-1.5 text-xs font-semibold text-[#E4002B]">
                {nameValidation.error}
              </p>
            )}
          </div>

          <form onSubmit={handleCreate}>
            <button
              type="submit"
              disabled={!canSubmitName}
              style={{ backgroundColor: 'var(--orange-btn)' }}
              className="w-full min-h-[48px] flex items-center justify-center gap-2 rounded-xl disabled:opacity-45 disabled:cursor-not-allowed text-white font-bold py-3 px-4 transition cursor-pointer shadow-md active:scale-[0.99]"
            >
              <Plus className="w-5 h-5" />
              Create Private Room
            </button>
          </form>

          <div className="relative flex items-center">
            <div className="flex-grow border-t border-slate-200" />
            <span className="px-3 text-xs font-semibold uppercase tracking-wider text-slate-500">
              or join with code
            </span>
            <div className="flex-grow border-t border-slate-200" />
          </div>

          <form onSubmit={handleJoin} className="flex gap-2">
            <input
              type="text"
              inputMode="text"
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="go"
              maxLength={8}
              value={roomCode}
              onChange={(e) => setRoomCode(normalizeRoomCode(e.target.value))}
              placeholder="5-CHAR"
              aria-label="Room Code"
              className="w-28 sm:w-36 min-w-0 min-h-[48px] text-center font-mono text-base sm:text-lg font-bold tracking-[0.14em] sm:tracking-[0.18em] uppercase rounded-xl bg-slate-100 border-2 border-slate-300 px-2.5 py-2.5 text-black placeholder:text-slate-400 focus:outline-none focus:border-[#000A3D]"
            />
            <button
              type="submit"
              disabled={!canSubmitName || normalizedCode.length !== 5}
              style={{ backgroundColor: 'var(--green)' }}
              className="flex-1 min-w-0 min-h-[48px] flex items-center justify-center gap-1.5 rounded-xl disabled:opacity-45 disabled:cursor-not-allowed text-white font-bold py-2.5 px-3 transition cursor-pointer active:scale-[0.99]"
            >
              <Users className="w-4 h-4" />
              Join
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          {showInstall && (
            <div className="flex justify-center pt-0.5">
              <button
                type="button"
                data-testid="install-app-btn"
                onClick={() => void triggerPwaInstall()}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-3 text-xs font-bold text-[#000A3D] hover:underline cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Install app
              </button>
            </div>
          )}

          {serverWakeStatus === 'waking' && (
            <div
              data-testid="server-wake-status"
              aria-live="polite"
              className="flex items-center justify-center gap-2 text-xs font-medium text-slate-600 pt-0.5"
            >
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0 text-[#000A3D]" />
              <span>Starting server… this can take up to a minute</span>
            </div>
          )}

          {serverWakeStatus === 'error' && (
            <div
              data-testid="server-wake-status"
              aria-live="polite"
              className="flex items-center justify-center gap-2 text-xs font-medium text-amber-700 pt-0.5"
            >
              <span>Server is taking longer than usual.</span>
              <button
                type="button"
                onClick={() => void wakeServer()}
                className="font-bold underline cursor-pointer text-[#000A3D]"
              >
                Retry
              </button>
            </div>
          )}
        </div>

        <div className="rounded-2xl bg-[#0B164D]/95 border border-white/25 px-4 py-2 text-white">
          <button
            type="button"
            onClick={() => setShowRules((v) => !v)}
            className="w-full min-h-[44px] flex items-center justify-between text-sm font-semibold cursor-pointer"
          >
            <span className="flex items-center gap-2">
              <HelpCircle className="w-4 h-4 text-[#4CBA63]" />
              Quick Kachuful Rules
            </span>
            <span className="text-xs text-white/75">{showRules ? 'Hide' : 'Show'}</span>
          </button>
          {showRules && (
            <ul className="pb-2 space-y-1.5 text-xs text-white/90 list-disc pl-4">
              <li>Trump rotates every round: ♠ Spades → ♦ Diamonds → ♣ Clubs → ♥ Hearts.</li>
              <li>Each round, predict how many tricks you will win before cards are played.</li>
              <li>Follow the led suit if you have it; otherwise play any card including trump.</li>
              <li>Exact predictions score points; wrong predictions score 0.</li>
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
