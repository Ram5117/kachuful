import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AlertTriangle, ClipboardList, SkipForward, UserX } from 'lucide-react';
import type { PublicPlayer, Suit } from '@kachuful/shared';
import { useGameStore } from '../store/useGameStore';
import { useChatStore } from '../store/useChatStore';
import { SUIT_META } from '../lib/suits';
import { preloadAllCardImages } from '../lib/cards';
import { PlayingCard } from './PlayingCard';
import { PlayerAvatar } from './PlayerAvatar';
import { RoundTrumpBadge } from './RoundTrumpBadge';
import { BiddingModal } from './BiddingModal';
import { SuitIcon } from './SuitIcon';
import { FloatingBackButton } from './FloatingBackButton';

function distributeOpponents(opponents: PublicPlayer[]): {
  left: PublicPlayer[];
  top: PublicPlayer[];
  right: PublicPlayer[];
} {
  const n = opponents.length;
  if (n === 1) return { left: [], top: [opponents[0]], right: [] };
  if (n === 2) return { left: [], top: opponents, right: [] };
  if (n === 3) return { left: [opponents[0]], top: [opponents[1]], right: [opponents[2]] };
  if (n === 4) {
    return { left: [opponents[0]], top: [opponents[1], opponents[2]], right: [opponents[3]] };
  }
  if (n === 5) {
    return {
      left: [opponents[0]],
      top: [opponents[1], opponents[2], opponents[3]],
      right: [opponents[4]],
    };
  }
  if (n === 6) {
    return {
      left: [opponents[1], opponents[0]],
      top: [opponents[2], opponents[3]],
      right: [opponents[4], opponents[5]],
    };
  }
  return {
    left: [opponents[1], opponents[0]],
    top: [opponents[2], opponents[3], opponents[4]],
    right: [opponents[5], opponents[6]],
  };
}

export function GameTable() {
  const {
    roomState,
    dealNonce,
    setScorecardOpen,
    leaveRoom,
    placeBid,
    chooseTrump,
    playCard,
    skipDisconnected,
    kickPlayer,
  } = useGameStore();

  const { unreadCount, bubblesByPlayerId, openCompose, closeChat } = useChatStore();

  const [now, setNow] = useState(Date.now());
  const [peekingHand, setPeekingHand] = useState(false);
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);

  const handTrackRef = useRef<HTMLDivElement | null>(null);
  const [handMetrics, setHandMetrics] = useState<{ availableWidth: number; cardWidth: number }>({
    availableWidth: 300,
    cardWidth: 90,
  });

  useEffect(() => {
    preloadAllCardImages();
  }, []);

  useEffect(() => {
    const deadline = roomState?.game?.turnDeadline;
    if (!deadline) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [roomState?.game?.turnDeadline]);

  const handLength = roomState?.myHand.length ?? 0;
  const activeTurnId = roomState?.game?.currentTurnPlayerId ?? null;
  const activePhase = roomState?.game?.phase ?? null;
  const activeTrick = roomState?.game?.trickNumber ?? 0;

  useEffect(() => {
    setSelectedCardId(null);
  }, [activeTurnId, activePhase, activeTrick, handLength]);

  useLayoutEffect(() => {
    const track = handTrackRef.current;
    if (!track) return;

    const measure = () => {
      const availableWidth = track.clientWidth;
      const firstCardEl = track.querySelector<HTMLElement>('[data-hand-card="true"]');
      const cardWidth = firstCardEl ? firstCardEl.getBoundingClientRect().width : 90;
      if (availableWidth > 0 && cardWidth > 0) {
        setHandMetrics((prev) =>
          Math.abs(prev.availableWidth - availableWidth) < 0.5 &&
          Math.abs(prev.cardWidth - cardWidth) < 0.5
            ? prev
            : { availableWidth, cardWidth }
        );
      }
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(track);
    window.addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [handLength]);

  if (!roomState || !roomState.game) return null;

  const { game, players, selfPlayerId, myHand, legalCardIds, waitingForDisconnectedPlayerId } =
    roomState;
  const self = players.find((p) => p.id === selfPlayerId);
  if (!self) return null;

  const isAdmin = self.isAdmin;
  const isMyTurn = game.currentTurnPlayerId === selfPlayerId;
  const isHandRaised = isMyTurn || peekingHand;
  const legalSet = new Set(legalCardIds);

  const orderedOpponents: PublicPlayer[] = [];
  for (let offset = 1; offset < players.length; offset++) {
    const idx = (self.seatIndex + offset) % players.length;
    const p = players.find((pl) => pl.seatIndex === idx);
    if (p) orderedOpponents.push(p);
  }

  const seats = distributeOpponents(orderedOpponents);

  const waitingPlayer = waitingForDisconnectedPlayerId
    ? players.find((p) => p.id === waitingForDisconnectedPlayerId)
    : null;

  const turnPlayer = game.currentTurnPlayerId
    ? players.find((p) => p.id === game.currentTurnPlayerId)
    : null;

  const remainingSeconds =
    game.turnDeadline && roomState.settings.turnTimerSeconds > 0
      ? Math.max(0, Math.ceil((game.turnDeadline - now) / 1000))
      : null;

  const timerPct =
    remainingSeconds !== null && roomState.settings.turnTimerSeconds > 0
      ? Math.max(0, Math.min(100, (remainingSeconds / roomState.settings.turnTimerSeconds) * 100))
      : 0;

  const trickWinner = game.lastTrickWinnerId
    ? players.find((p) => p.id === game.lastTrickWinnerId)
    : null;

  const n = myHand.length;
  let cardMarginLeft = 0;
  if (n > 1) {
    const overlap = Math.max(
      0,
      (n * handMetrics.cardWidth - handMetrics.availableWidth) / (n - 1)
    );
    if (overlap > 0) {
      cardMarginLeft = -overlap;
    } else {
      cardMarginLeft = Math.min(
        8,
        Math.max(0, (handMetrics.availableWidth - n * handMetrics.cardWidth) / (n - 1))
      );
    }
  }

  return (
    <div
      data-player-group={players.length >= 5 ? '5-6' : '2-4'}
      onClick={() => {
        setSelectedCardId(null);
        closeChat();
      }}
      className="game-viewport relative w-full flex flex-col justify-between overflow-hidden select-none"
    >
      {/* Floating top-left Back button (outside any bar) */}
      <FloatingBackButton onConfirmLeave={() => void leaveRoom()} label="Leave game?" />

      {/* Floating top-right transparent controls (Scorecard + Chat) — no header bar */}
      <div
        style={{
          top: 'calc(8px + env(safe-area-inset-top, 0px))',
          right: 'calc(8px + env(safe-area-inset-right, 0px))',
        }}
        className="fixed z-30 flex items-center gap-2"
      >
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setScorecardOpen(true);
          }}
          aria-label="Open scoreboard"
          title="Scorecard"
          className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full bg-[#0B164D]/75 border border-white/25 backdrop-blur-sm text-white shadow-lg cursor-pointer active:scale-95"
        >
          <ClipboardList className="w-5 h-5 text-[#F36035]" />
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            openCompose();
          }}
          aria-label="Open chat"
          title="Chat"
          className="relative min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full bg-[#0B164D]/75 border border-white/25 backdrop-blur-sm shadow-lg cursor-pointer active:scale-95"
        >
          <svg
            viewBox="0 0 36 36"
            className="w-6 h-6"
            fill="none"
            stroke="var(--green)"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M6 8.5A3.5 3.5 0 0 1 9.5 5h17A3.5 3.5 0 0 1 30 8.5v13a3.5 3.5 0 0 1-3.5 3.5H15l-6 5v-5H9.5A3.5 3.5 0 0 1 6 21.5v-13z" />
            <line x1="12" y1="11.5" x2="24" y2="11.5" />
            <line x1="12" y1="15.5" x2="24" y2="15.5" />
            <line x1="12" y1="19.5" x2="19.5" y2="19.5" />
          </svg>
          {unreadCount > 0 && (
            <span
              data-testid="chat-unread-badge"
              className="absolute -top-1 -right-1 min-w-[18px] h-[18px] rounded-full bg-[#F36035] text-white text-[10px] font-bold flex items-center justify-center px-1 shadow"
            >
              {unreadCount}
            </span>
          )}
        </button>
      </div>

      {/* Disconnected Player Waiting Banner */}
      {waitingPlayer && (
        <div className="relative z-20 mx-14 sm:mx-auto sm:max-w-md mt-2 rounded-2xl bg-amber-400 text-black px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold shadow-xl shrink-0">
          <div className="flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              Waiting for <strong>{waitingPlayer.name}</strong>…
            </span>
          </div>
          {isAdmin && (
            <div className="flex items-center gap-1.5">
              {game.currentTurnPlayerId === waitingPlayer.id && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    void skipDisconnected(waitingPlayer.id);
                  }}
                  className="min-h-[44px] inline-flex items-center gap-1 rounded-lg bg-[#000A3D] text-white font-bold px-2.5 cursor-pointer"
                >
                  <SkipForward className="w-3.5 h-3.5" />
                  Skip
                </button>
              )}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  void kickPlayer(waitingPlayer.id);
                }}
                className="min-h-[44px] inline-flex items-center gap-1 rounded-lg bg-[#E4002B] text-white font-bold px-2.5 cursor-pointer"
              >
                <UserX className="w-3.5 h-3.5" />
                Kick
              </button>
            </div>
          )}
        </div>
      )}

      {/* Portrait Mobile Opponents Row (sits below top floating controls so 1-5 opponents never overlap them) */}
      <div className="table-portrait-flex flex-wrap items-start justify-center gap-2.5 px-2 pt-[58px] z-10 shrink-0">
        {orderedOpponents.map((opp) => (
          <PlayerAvatar
            key={opp.id}
            player={opp}
            isTurn={game.currentTurnPlayerId === opp.id}
            isDealer={game.dealerIndex === opp.seatIndex}
            bubbleText={bubblesByPlayerId[opp.id]?.text ?? null}
            bubblePlacement="below"
          />
        ))}
      </div>

      {/* Landscape / Desktop Top Opponents Row (clear of left Back/Fullscreen and right Score/Chat buttons) */}
      <div className="table-landscape-flex items-start justify-evenly gap-3 px-[108px] pt-1 z-10 shrink-0">
        {seats.top.map((opp) => (
          <PlayerAvatar
            key={opp.id}
            player={opp}
            isTurn={game.currentTurnPlayerId === opp.id}
            isDealer={game.dealerIndex === opp.seatIndex}
            bubbleText={bubblesByPlayerId[opp.id]?.text ?? null}
            bubblePlacement="below"
          />
        ))}
      </div>

      {/* Middle Arena: Left Opponents + Center Trick / Bidding + Right Opponents */}
      <main className="relative flex-1 flex items-center justify-between px-1.5 sm:px-4 md:px-8 min-h-0">
        {/* Left Edge Opponents (landscape/desktop) */}
        <div className="table-landscape-flex flex-col items-center justify-center gap-2 min-w-[66px] z-10 shrink-0">
          {seats.left.map((opp) => (
            <PlayerAvatar
              key={opp.id}
              player={opp}
              isTurn={game.currentTurnPlayerId === opp.id}
              isDealer={game.dealerIndex === opp.seatIndex}
              bubbleText={bubblesByPlayerId[opp.id]?.text ?? null}
              bubblePlacement="side"
            />
          ))}
        </div>

        {/* Center Trick Pile, Turn Status & Compact Bidding Panel */}
        <div className="relative flex-1 flex flex-col items-center justify-center gap-1 px-1 min-w-0 min-h-0">
          {game.phase === 'trick_end' && trickWinner ? (
            <div className="px-3.5 py-0.5 rounded-full bg-amber-400 text-black font-bold text-xs shadow-xl">
              {trickWinner.id === selfPlayerId
                ? 'You won the trick!'
                : `${trickWinner.name} won the trick!`}
            </div>
          ) : !isMyTurn && turnPlayer ? (
            <div className="px-3 py-0.5 rounded-full bg-[#0B164D]/95 border border-white/25 text-white text-[11px] sm:text-xs font-medium shadow truncate max-w-full">
              Waiting for <strong>{turnPlayer.name}</strong>
              {game.phase === 'bidding'
                ? ' to bid…'
                : game.phase === 'choosing_trump'
                  ? ' to choose trump…'
                  : ' to play…'}
            </div>
          ) : null}

          {remainingSeconds !== null && (
            <div className="w-36 h-1.5 rounded-full bg-[#0B164D] border border-white/25 overflow-hidden shrink-0">
              <div
                className={`h-full transition-all duration-200 ${
                  remainingSeconds <= 5 ? 'bg-[#E4002B]' : 'bg-[#4CBA63]'
                }`}
                style={{ width: `${timerPct}%` }}
              />
            </div>
          )}

          {/* Compact Bidding Panel centered above hand (never covers seats or cards) */}
          {game.phase === 'bidding' && isMyTurn && (
            <BiddingModal
              cardsInRound={game.cardsInRound}
              trumpSuit={game.trumpSuit}
              forbiddenBid={game.forbiddenBid}
              onSelectBid={(bid) => void placeBid(bid)}
            />
          )}

          {/* Highest Bidder Chooses Trump */}
          {game.phase === 'choosing_trump' && isMyTurn && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm rounded-2xl bg-white text-black p-3 sm:p-4 shadow-2xl space-y-2 z-30"
            >
              <h3 className="text-center font-bold text-xs sm:text-sm">
                Highest bidder! Pick Trump:
              </h3>
              <div className="grid grid-cols-4 gap-2">
                {(['S', 'D', 'C', 'H'] as Suit[]).map((suit) => (
                  <button
                    key={suit}
                    type="button"
                    onClick={() => void chooseTrump(suit)}
                    className="min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-xl bg-slate-100 hover:bg-slate-200 border border-black/15 py-1.5 shadow cursor-pointer active:scale-95 transition"
                  >
                    <SuitIcon suit={suit} className="w-5 h-5 sm:w-6 sm:h-6" />
                    <span className="text-[10px] font-bold text-black">{SUIT_META[suit].name}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Current Trick Cards */}
          {(game.phase === 'playing' || game.phase === 'trick_end') && (
            <div className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2.5 px-1 py-0.5">
              {game.currentTrick.length === 0 ? (
                <div className="text-[11px] sm:text-xs text-white/90 font-medium bg-[#0B164D]/90 px-3 py-1 rounded-full border border-white/25 text-center">
                  Trick {game.trickNumber}/{game.cardsInRound} — lead a card
                </div>
              ) : (
                game.currentTrick.map((play) => {
                  const owner = players.find((p) => p.id === play.playerId);
                  const isWinnerCard =
                    game.phase === 'trick_end' &&
                    game.lastTrickWinningCardId === play.card.id;
                  return (
                    <div key={play.card.id} className="flex flex-col items-center gap-0.5">
                      <PlayingCard
                        card={play.card}
                        variant="trick"
                        compact
                        highlighted={isWinnerCard}
                      />
                      <span
                        title={owner?.name}
                        className={`max-w-[52px] truncate text-[10px] font-bold px-1.5 py-[1px] rounded-full shadow ${
                          isWinnerCard
                            ? 'bg-amber-400 text-black'
                            : 'bg-[#0B164D] text-white border border-white/25'
                        }`}
                      >
                        {owner?.id === selfPlayerId ? 'You' : owner?.name ?? 'Player'}
                      </span>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>

        {/* Right Edge Opponents (landscape/desktop) */}
        <div className="table-landscape-flex flex-col items-center justify-center gap-2 min-w-[66px] z-10 shrink-0">
          {seats.right.map((opp) => (
            <PlayerAvatar
              key={opp.id}
              player={opp}
              isTurn={game.currentTurnPlayerId === opp.id}
              isDealer={game.dealerIndex === opp.seatIndex}
              bubbleText={bubblesByPlayerId[opp.id]?.text ?? null}
              bubblePlacement="below"
            />
          ))}
        </div>
      </main>

      {/* Bottom Area: YOUR TURN + Centered Hand + Bottom-left Self Avatar + Bottom-right Round/Trump */}
      <footer className="relative z-20 shrink-0">
        {isMyTurn && game.phase !== 'bidding' && (
          <div className="flex justify-center mb-0.5 px-2">
            <div
              data-testid="your-turn-pill"
              style={{ backgroundColor: 'var(--green)' }}
              className="rounded-full px-4 py-0.5 text-white font-bold text-[11px] sm:text-xs uppercase tracking-wider shadow-lg"
            >
              YOUR TURN
            </div>
          </div>
        )}

        {/* Portrait helper bar for Self Avatar + Round/Trump above hand on narrow portrait screens */}
        <div className="table-portrait-flex items-end justify-between mb-1 px-3">
          <PlayerAvatar
            player={self}
            isMe
            isTurn={isMyTurn}
            isDealer={game.dealerIndex === self.seatIndex}
            bubbleText={bubblesByPlayerId[self.id]?.text ?? null}
            bubblePlacement="side"
          />
          <RoundTrumpBadge
            roundNumber={game.roundNumber}
            totalRounds={game.totalRounds}
            cardsInRound={game.cardsInRound}
            trumpSuit={game.trumpSuit}
          />
        </div>

        {/* Bottom Dock: symmetrically padded hand container with safe-area bottom */}
        <div className="relative w-full">
          {/* Bottom-left Self Avatar (landscape/desktop) */}
          <div className="table-landscape-block absolute left-2 sm:left-3 bottom-1 z-20 hand-dock-safe">
            <PlayerAvatar
              player={self}
              isMe
              isTurn={isMyTurn}
              isDealer={game.dealerIndex === self.seatIndex}
              bubbleText={bubblesByPlayerId[self.id]?.text ?? null}
              bubblePlacement="side"
            />
          </div>

          {/* Symmetrically centered hand track */}
          <div className="w-full hand-lane-pad overflow-hidden">
            <div
              ref={handTrackRef}
              data-testid="player-hand"
              onPointerDown={() => {
                if (!isMyTurn) setPeekingHand(true);
              }}
              onPointerUp={() => setPeekingHand(false)}
              onPointerCancel={() => setPeekingHand(false)}
              onPointerLeave={() => setPeekingHand(false)}
              className={`hand-dock-safe w-full flex items-end justify-center pt-4 transition-transform duration-[250ms] ease-out ${
                isHandRaised ? 'translate-y-0' : 'translate-y-[54%] cursor-pointer'
              }`}
              title={!isMyTurn ? 'Press and hold to peek at your cards' : undefined}
            >
              {myHand.map((card, idx) => {
                const canPlayPhase = game.phase === 'playing' && isMyTurn;
                const isLegal = canPlayPhase && legalSet.has(card.id);
                const isVisuallyDisabled = canPlayPhase && !isLegal;

                return (
                  <div
                    key={`${dealNonce}-${card.id}`}
                    data-hand-card="true"
                    style={{ marginLeft: idx === 0 ? 0 : `${cardMarginLeft}px` }}
                    className="shrink-0"
                  >
                    <PlayingCard
                      card={card}
                      variant="hand"
                      playable={isLegal}
                      selected={isLegal && selectedCardId === card.id}
                      disabled={isVisuallyDisabled}
                      dealDelayMs={Math.min(idx * 30, 240)}
                      onClick={() => {
                        if (!isLegal) return;
                        closeChat();
                        if (selectedCardId === card.id) {
                          setSelectedCardId(null);
                          void playCard(card.id);
                        } else {
                          setSelectedCardId(card.id);
                        }
                      }}
                    />
                  </div>
                );
              })}
            </div>
          </div>

          {/* Bottom-right Round & Trump Pill (landscape/desktop) */}
          <div className="table-landscape-block absolute right-2 sm:right-3 bottom-1 z-[60] hand-dock-safe">
            <RoundTrumpBadge
              roundNumber={game.roundNumber}
              totalRounds={game.totalRounds}
              cardsInRound={game.cardsInRound}
              trumpSuit={game.trumpSuit}
            />
          </div>
        </div>
      </footer>
    </div>
  );
}
