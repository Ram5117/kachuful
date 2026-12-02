import { useEffect, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Crown,
  Loader2,
  Play,
  Share2,
  Sliders,
  UserX,
} from 'lucide-react';
import type { CardMode, ScoringModel } from '@kachuful/shared';
import { useGameStore } from '../store/useGameStore';
import { FloatingBackButton } from './FloatingBackButton';
import { RotateHint } from './RotateHint';
import { VersionBanner } from './VersionBanner';

const TIMER_OPTIONS = [0, 15, 30, 45, 60] as const;

export function LobbyScreen() {
  const {
    roomState,
    autoLandscapeEnabled,
    setAutoLandscapeEnabled,
    updateSettings,
    startGame,
    kickPlayer,
    leaveRoom,
    wakeServer,
    serverWakeStatus,
    setToast,
    isLoading,
  } = useGameStore();

  const [copied, setCopied] = useState(false);
  const [shareMenuOpen, setShareMenuOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [expandedRuleKey, setExpandedRuleKey] = useState<string | null>(null);

  useEffect(() => {
    void wakeServer();
  }, [wakeServer]);

  if (!roomState) return null;

  const self = roomState.players.find((p) => p.id === roomState.selfPlayerId);
  const isAdmin = Boolean(self?.isAdmin);
  const { settings, players, roomCode } = roomState;

  const inviteUrl = `${window.location.origin}/?room=${roomCode}`;
  const shareText = `Join my Kachuful table! Room Code: ${roomCode}`;
  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(`${shareText}\n${inviteUrl}`)}`;

  const copyCodeOnly = async () => {
    try {
      await navigator.clipboard.writeText(roomCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      setToast(`Room code: ${roomCode}`);
    }
  };

  const copyInviteLink = async () => {
    setShareMenuOpen(false);
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      setToast(`Invite link: ${inviteUrl}`);
    }
  };

  const handleShare = async () => {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'Join Kachuful',
          text: shareText,
          url: inviteUrl,
        });
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
      }
    }
    setShareMenuOpen((v) => !v);
  };

  const anyDisconnected = players.some((p) => !p.connected);
  const canStart = players.length >= 2 && !anyDisconnected && !isLoading;

  const scoringShort =
    settings.scoringModel === 'ten_plus_tricks'
      ? 'Add 10'
      : settings.zeroBidBonusTen
        ? '×10 (0=10)'
        : '×10';
  const cardsShort =
    settings.cardMode === 'increasing'
      ? `1→${settings.maxCards}`
      : `${settings.fixedCards}c×${settings.totalRounds}`;
  const timerShort = settings.turnTimerSeconds === 0 ? 'No timer' : `${settings.turnTimerSeconds}s`;
  const settingsSummary = `${settings.maxPlayers} players · ${scoringShort} · ${cardsShort} · ${timerShort}`;

  const minMaxPlayers = Math.max(3, players.length);

  return (
    <div
      style={{
        paddingTop: 'calc(8px + env(safe-area-inset-top, 0px))',
        paddingBottom: 'env(safe-area-inset-bottom, 0px)',
        paddingLeft: 'calc(8px + env(safe-area-inset-left, 0px))',
        paddingRight: 'calc(8px + env(safe-area-inset-right, 0px))',
      }}
      className="min-h-[100dvh] flex flex-col"
    >
      <FloatingBackButton onConfirmLeave={() => void leaveRoom()} label="Leave game?" />

      {/* Slim 1-row Top Bar (44-48px high, single line from 320px up) */}
      <header
        data-testid="lobby-top-bar"
        className="w-full max-w-lg mx-auto pl-[104px] pr-1 min-h-[44px] max-h-[48px] flex items-center justify-end gap-2 shrink-0"
      >
        <button
          type="button"
          onClick={() => void copyCodeOnly()}
          aria-label={`Copy room code ${roomCode}`}
          className="min-h-[44px] px-3 rounded-full bg-[#0B164D]/90 border border-white/25 flex items-center gap-2 text-white whitespace-nowrap cursor-pointer active:scale-95"
        >
          <span className="font-mono text-base font-bold tracking-[0.18em]">{roomCode}</span>
          {copied ? (
            <span className="inline-flex items-center gap-0.5 text-xs font-bold text-[#4CBA63]">
              <Check className="w-3.5 h-3.5" />
              Copied
            </span>
          ) : (
            <Copy className="w-3.5 h-3.5 text-white/75" />
          )}
        </button>

        <div className="relative">
          <button
            type="button"
            onClick={() => void handleShare()}
            aria-label="Share room"
            style={{ backgroundColor: 'var(--green)' }}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-white shadow cursor-pointer active:scale-95"
          >
            <Share2 className="w-4 h-4" />
          </button>

          {shareMenuOpen && (
            <>
              <div
                className="fixed inset-0 z-30"
                onClick={() => setShareMenuOpen(false)}
              />
              <div className="absolute right-0 top-12 z-40 w-40 rounded-xl bg-white text-black shadow-2xl border border-black/15 overflow-hidden">
                <button
                  type="button"
                  onClick={() => void copyInviteLink()}
                  className="w-full min-h-[44px] px-3 text-left text-sm font-bold hover:bg-slate-100 flex items-center gap-2 cursor-pointer"
                >
                  <Copy className="w-4 h-4" />
                  Copy link
                </button>
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setShareMenuOpen(false)}
                  className="w-full min-h-[44px] px-3 text-left text-sm font-bold hover:bg-slate-100 flex items-center gap-2 text-[#128C7E] border-t border-slate-200"
                >
                  WhatsApp
                </a>
              </div>
            </>
          )}
        </div>
      </header>

      {/* Main Content Column */}
      <main className="flex-1 w-full max-w-lg mx-auto px-1 sm:px-2 py-3 space-y-2.5">
        <VersionBanner compact />

        {serverWakeStatus === 'waking' && (
          <div
            data-testid="lobby-wake-status"
            aria-live="polite"
            className="rounded-xl bg-[#0B164D]/90 border border-white/20 px-3 py-2 flex items-center justify-center gap-2 text-xs font-medium text-white/90"
          >
            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
            <span>Starting server… this can take up to a minute</span>
          </div>
        )}

        {/* Compact Players List */}
        <section className="rounded-2xl bg-white text-black p-3 shadow-xl space-y-1.5">
          <div className="flex items-center justify-between px-1 pb-0.5">
            <h2 className="text-sm font-bold text-black">Players</h2>
            <span className="text-xs font-bold text-slate-600">
              {players.length}/{settings.maxPlayers}
            </span>
          </div>

          <div className="divide-y divide-slate-100">
            {players.map((p) => (
              <div
                key={p.id}
                className="min-h-[44px] flex items-center justify-between gap-2 px-1 py-1"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    style={{
                      backgroundColor:
                        p.id === roomState.selfPlayerId
                          ? 'var(--avatar-me)'
                          : 'var(--avatar-opponent)',
                    }}
                    className="w-7 h-7 rounded-full flex items-center justify-center font-bold text-xs text-white shrink-0"
                  >
                    {p.name.charAt(0).toUpperCase()}
                  </div>
                  <span className="text-sm font-semibold text-black truncate">
                    {p.name}
                    {p.id === roomState.selfPlayerId ? ' (You)' : ''}
                  </span>
                  {p.isAdmin && (
                    <Crown className="w-3.5 h-3.5 text-amber-500 shrink-0" aria-label="Host" />
                  )}
                  <span
                    title={p.connected ? 'Connected' : 'Reconnecting'}
                    className={`w-2 h-2 rounded-full shrink-0 ${
                      p.connected ? 'bg-[#4CBA63]' : 'bg-amber-400'
                    }`}
                  />
                </div>

                {isAdmin && p.id !== roomState.selfPlayerId && (
                  <button
                    type="button"
                    onClick={() => void kickPlayer(p.id)}
                    title={`Kick ${p.name}`}
                    aria-label={`Kick ${p.name}`}
                    className="min-w-[44px] min-h-[44px] -mr-1 flex items-center justify-center rounded-xl text-[#E4002B] hover:bg-rose-50 cursor-pointer shrink-0"
                  >
                    <UserX className="w-4 h-4" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>

        {/* Settings Accordion (collapsed by default) */}
        <section className="rounded-2xl bg-white text-black shadow-xl overflow-hidden">
          {isAdmin ? (
            <button
              type="button"
              onClick={() => setSettingsOpen((v) => !v)}
              aria-expanded={settingsOpen}
              data-testid="settings-accordion-toggle"
              className="w-full min-h-[44px] px-3.5 py-2.5 flex items-center justify-between gap-2 text-left cursor-pointer"
            >
              <div className="min-w-0 flex items-center gap-2">
                <Sliders className="w-4 h-4 text-[#F36035] shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs font-bold uppercase tracking-wide text-slate-500">
                    Settings
                  </div>
                  <div className="text-sm font-semibold text-black truncate">{settingsSummary}</div>
                </div>
              </div>
              {settingsOpen ? (
                <ChevronUp className="w-4 h-4 text-slate-600 shrink-0" />
              ) : (
                <ChevronDown className="w-4 h-4 text-slate-600 shrink-0" />
              )}
            </button>
          ) : (
            <div className="min-h-[44px] px-3.5 py-2.5 flex items-center gap-2">
              <Sliders className="w-4 h-4 text-[#F36035] shrink-0" />
              <div className="min-w-0">
                <div className="text-xs font-bold uppercase tracking-wide text-slate-500">
                  Rules
                </div>
                <div className="text-sm font-semibold text-black truncate">{settingsSummary}</div>
              </div>
            </div>
          )}

          {/* Personal Setting: Auto Landscape (separate from host room rules, for every player) */}
          <div className="px-3.5 py-1 border-t border-slate-100 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-sm font-semibold text-black">Auto landscape</div>
              <div className="text-[11px] font-medium text-slate-500">
                Fullscreen landscape on Android phones (saved on this device)
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={autoLandscapeEnabled}
              aria-label="Auto landscape"
              data-testid="auto-landscape-toggle"
              onClick={() => setAutoLandscapeEnabled(!autoLandscapeEnabled)}
              className="min-w-[48px] min-h-[44px] flex items-center justify-end cursor-pointer shrink-0"
            >
              <span
                className={`w-11 h-6 rounded-full p-0.5 transition-colors flex items-center ${
                  autoLandscapeEnabled ? 'bg-[#4CBA63] justify-end' : 'bg-slate-300 justify-start'
                }`}
              >
                <span className="w-5 h-5 rounded-full bg-white shadow" />
              </span>
            </button>
          </div>

          {isAdmin && settingsOpen && (
            <div className="px-3.5 pb-3.5 pt-2 border-t border-slate-100 space-y-3 text-sm">
              {/* Max Players Stepper */}
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-600">Max Players</span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={settings.maxPlayers <= minMaxPlayers}
                    onClick={() =>
                      void updateSettings({ maxPlayers: Math.max(minMaxPlayers, settings.maxPlayers - 1) })
                    }
                    aria-label="Decrease max players"
                    className="min-w-[44px] min-h-[44px] rounded-xl bg-slate-100 border border-slate-300 font-bold text-base disabled:opacity-40 cursor-pointer"
                  >
                    −
                  </button>
                  <span className="w-8 text-center font-bold text-sm">{settings.maxPlayers}</span>
                  <button
                    type="button"
                    disabled={settings.maxPlayers >= 8}
                    onClick={() =>
                      void updateSettings({ maxPlayers: Math.min(8, settings.maxPlayers + 1) })
                    }
                    aria-label="Increase max players"
                    className="min-w-[44px] min-h-[44px] rounded-xl bg-slate-100 border border-slate-300 font-bold text-base disabled:opacity-40 cursor-pointer"
                  >
                    +
                  </button>
                </div>
              </div>

              {/* Scoring Model Segmented Control */}
              <div className="space-y-1">
                <span className="text-xs font-bold text-slate-600">Scoring Model</span>
                <div className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-xl">
                  {(
                    [
                      { value: 'ten_plus_tricks', label: 'Add 10' },
                      { value: 'tricks_times_ten', label: 'Multiply ×10' },
                    ] as const
                  ).map((opt) => {
                    const active = settings.scoringModel === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() =>
                          void updateSettings({ scoringModel: opt.value as ScoringModel })
                        }
                        className={`min-h-[44px] rounded-lg text-xs font-bold transition cursor-pointer ${
                          active
                            ? 'bg-[#000A3D] text-white shadow'
                            : 'text-slate-700 hover:bg-white/60'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {settings.scoringModel === 'tricks_times_ten' && (
                <CompactRuleSwitch
                  label="Correct 0 bid scores 10"
                  description="Hitting a 0 bid awards 10 points instead of 0."
                  checked={settings.zeroBidBonusTen}
                  expanded={expandedRuleKey === 'zeroBid'}
                  onToggleExpand={() =>
                    setExpandedRuleKey((k) => (k === 'zeroBid' ? null : 'zeroBid'))
                  }
                  onChange={(v) => void updateSettings({ zeroBidBonusTen: v })}
                />
              )}

              {/* Card Progression Segmented Control */}
              <div className="space-y-1">
                <span className="text-xs font-bold text-slate-600">Cards Per Round</span>
                <div className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-xl">
                  {(
                    [
                      { value: 'increasing', label: '1 → Max' },
                      { value: 'fixed', label: 'Fixed' },
                    ] as const
                  ).map((opt) => {
                    const active = settings.cardMode === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => void updateSettings({ cardMode: opt.value as CardMode })}
                        className={`min-h-[44px] rounded-lg text-xs font-bold transition cursor-pointer ${
                          active
                            ? 'bg-[#000A3D] text-white shadow'
                            : 'text-slate-700 hover:bg-white/60'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Long-list native select for Max Cards or Fixed Cards + Rounds */}
              {settings.cardMode === 'increasing' ? (
                <label className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-600">Max Cards</span>
                  <select
                    value={settings.maxCards}
                    onChange={(e) => void updateSettings({ maxCards: Number(e.target.value) })}
                    className="min-h-[44px] rounded-xl bg-slate-100 border border-slate-300 px-3 text-sm font-bold text-black"
                  >
                    {[3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13].map((n) => (
                      <option key={n} value={n}>
                        1 to {n} ({n} rounds)
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <label className="block space-y-1">
                    <span className="text-xs font-bold text-slate-600">Cards</span>
                    <select
                      value={settings.fixedCards}
                      onChange={(e) => void updateSettings({ fixedCards: Number(e.target.value) })}
                      className="w-full min-h-[44px] rounded-xl bg-slate-100 border border-slate-300 px-2.5 text-sm font-bold text-black"
                    >
                      {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13].map((n) => (
                        <option key={n} value={n}>
                          {n} card{n === 1 ? '' : 's'}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block space-y-1">
                    <span className="text-xs font-bold text-slate-600">Rounds</span>
                    <select
                      value={settings.totalRounds}
                      onChange={(e) => void updateSettings({ totalRounds: Number(e.target.value) })}
                      className="w-full min-h-[44px] rounded-xl bg-slate-100 border border-slate-300 px-2.5 text-sm font-bold text-black"
                    >
                      {[2, 4, 6, 8, 10, 12, 16].map((n) => (
                        <option key={n} value={n}>
                          {n} rounds
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              )}

              {/* Turn Timer Segmented Control */}
              <div className="space-y-1">
                <span className="text-xs font-bold text-slate-600">Turn Timer</span>
                <div className="grid grid-cols-5 gap-1 bg-slate-100 p-1 rounded-xl">
                  {TIMER_OPTIONS.map((sec) => {
                    const active = settings.turnTimerSeconds === sec;
                    return (
                      <button
                        key={sec}
                        type="button"
                        onClick={() => void updateSettings({ turnTimerSeconds: sec })}
                        className={`min-h-[44px] rounded-lg text-xs font-bold transition cursor-pointer ${
                          active
                            ? 'bg-[#000A3D] text-white shadow'
                            : 'text-slate-700 hover:bg-white/60'
                        }`}
                      >
                        {sec === 0 ? 'Off' : `${sec}s`}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Compact Rule Switches */}
              <div className="divide-y divide-slate-100 pt-1">
                <CompactRuleSwitch
                  label="Last Bidder Restriction"
                  description="Last bidder cannot pick a bid that makes total bids equal cards in the round."
                  checked={settings.lastBidderRestriction}
                  expanded={expandedRuleKey === 'lastBidder'}
                  onToggleExpand={() =>
                    setExpandedRuleKey((k) => (k === 'lastBidder' ? null : 'lastBidder'))
                  }
                  onChange={(v) => void updateSettings({ lastBidderRestriction: v })}
                />
                <CompactRuleSwitch
                  label="Rotate Dealer & First Bidder"
                  description="Dealer and starting bidder rotate clockwise each round."
                  checked={settings.rotateDealer}
                  expanded={expandedRuleKey === 'rotateDealer'}
                  onToggleExpand={() =>
                    setExpandedRuleKey((k) => (k === 'rotateDealer' ? null : 'rotateDealer'))
                  }
                  onChange={(v) => void updateSettings({ rotateDealer: v })}
                />
                <CompactRuleSwitch
                  label="Highest Bidder Chooses Trump"
                  description="Highest bidder picks trump instead of rotating ♠ ♦ ♣ ♥."
                  checked={settings.highestBidderChoosesTrump}
                  expanded={expandedRuleKey === 'chooseTrump'}
                  onToggleExpand={() =>
                    setExpandedRuleKey((k) => (k === 'chooseTrump' ? null : 'chooseTrump'))
                  }
                  onChange={(v) => void updateSettings({ highestBidderChoosesTrump: v })}
                />
              </div>
            </div>
          )}
        </section>
      </main>

      {/* Sticky Thumb-Reachable Bottom Action */}
      <footer
        style={{ paddingBottom: 'calc(10px + env(safe-area-inset-bottom, 0px))' }}
        className="sticky bottom-0 z-20 w-full max-w-lg mx-auto px-1 sm:px-2 pt-2"
      >
        {isAdmin ? (
          <div className="space-y-1">
            <button
              type="button"
              disabled={!canStart}
              onClick={() => void startGame()}
              style={{ backgroundColor: 'var(--orange-btn)' }}
              className="w-full min-h-[48px] flex items-center justify-center gap-2 rounded-2xl disabled:opacity-45 disabled:cursor-not-allowed text-white font-bold py-3 px-4 shadow-xl cursor-pointer active:scale-[0.99]"
            >
              <Play className="w-4 h-4 fill-current" />
              Start Game
            </button>
            {players.length < 2 && (
              <p className="text-xs text-center font-medium text-white/85">
                Share the code so at least 1 friend can join.
              </p>
            )}
            {anyDisconnected && (
              <p className="text-xs text-center font-semibold text-amber-300">
                Kick or wait for disconnected players before starting.
              </p>
            )}
          </div>
        ) : (
          <div className="w-full min-h-[48px] rounded-2xl bg-[#0B164D]/90 border border-white/25 px-4 py-3 text-center text-sm font-semibold text-white shadow-xl">
            Waiting for the host…
          </div>
        )}
      </footer>

      <RotateHint />
    </div>
  );
}

function CompactRuleSwitch({
  label,
  description,
  checked,
  expanded,
  onToggleExpand,
  onChange,
}: {
  label: string;
  description: string;
  checked: boolean;
  expanded: boolean;
  onToggleExpand: () => void;
  onChange: (next: boolean) => void;
}) {
  return (
    <div className="py-1">
      <div className="min-h-[44px] flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onToggleExpand}
          className="flex-1 min-h-[44px] text-left text-sm font-semibold text-black cursor-pointer"
        >
          {label}
        </button>
        <button
          type="button"
          role="switch"
          aria-checked={checked}
          aria-label={label}
          onClick={() => onChange(!checked)}
          className="min-w-[48px] min-h-[44px] flex items-center justify-end cursor-pointer shrink-0"
        >
          <span
            className={`w-11 h-6 rounded-full p-0.5 transition-colors flex items-center ${
              checked ? 'bg-[#4CBA63] justify-end' : 'bg-slate-300 justify-start'
            }`}
          >
            <span className="w-5 h-5 rounded-full bg-white shadow" />
          </span>
        </button>
      </div>
      {expanded && <p className="text-xs font-medium text-slate-600 pb-1.5 pr-12">{description}</p>}
    </div>
  );
}
