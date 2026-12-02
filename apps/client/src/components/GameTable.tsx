import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AlertTriangle, ClipboardList, SkipForward, UserX } from 'lucide-react';
import type { Card, PublicPlayer, Suit, TrickPlay } from '@kachuful/shared';
import { useGameStore } from '../store/useGameStore';
import { useChatStore } from '../store/useChatStore';
import { SUIT_META } from '../lib/suits';
import { preloadAllCardImages } from '../lib/cards';
import {
  animateFlipTranslate,
  animateTrickSweep,
  prefersReducedMotion,
} from '../lib/cardAnimations';
import { PLAY_ON_SINGLE_TAP, PlayingCard } from './PlayingCard';
import { PlayerAvatar } from './PlayerAvatar';
import { RoundTrumpBadge } from './RoundTrumpBadge';
import { BiddingModal } from './BiddingModal';
import { SuitIcon } from './SuitIcon';
import { FloatingBackButton } from './FloatingBackButton';

interface OptimisticPlay {
  card: Card;
  playerId: string;
  fromRect: DOMRect | null;
}

interface RejectedReturn {
  cardId: string;
  fromRect: DOMRect | null;
  error: string;
}

interface TrickEndVisual {
  trickKey: string;
  trick: TrickPlay[];
  winnerId: string | null;
  winningCardId: string | null;
  stage: 'arriving' | 'holding' | 'sweeping';
}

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
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const [optimisticPlay, setOptimisticPlay] = useState<OptimisticPlay | null>(null);
  const [pendingPlayCardId, setPendingPlayCardId] = useState<string | null>(null);
  const [rejectedReturn, setRejectedReturn] = useState<RejectedReturn | null>(null);
  const [shakingCardId, setShakingCardId] = useState<string | null>(null);
  const [inlinePlayError, setInlinePlayError] = useState<string | null>(null);
  const [trickEndVisual, setTrickEndVisual] = useState<TrickEndVisual | null>(null);
  const [ringPulsePlayerId, setRingPulsePlayerId] = useState<string | null>(null);
  const [badgePulsePlayerId, setBadgePulsePlayerId] = useState<string | null>(null);
  const [winnerNotice, setWinnerNotice] = useState<{
    playerId: string;
    text: string;
  } | null>(null);

  const handTrackRef = useRef<HTMLDivElement | null>(null);
  const trickRowRef = useRef<HTMLDivElement | null>(null);
  const [handMetrics, setHandMetrics] = useState<{ availableWidth: number; cardWidth: number }>({
    availableWidth: 300,
    cardWidth: 90,
  });
  const [trickMetrics, setTrickMetrics] = useState<{ availableWidth: number; cardWidth: number }>({
    availableWidth: 300,
    cardWidth: 68,
  });

  // DOM registries for FLIP/WAAPI targeting (no full-table re-render per frame)
  const handWrapperRefs = useRef(new Map<string, HTMLDivElement>());
  const trickCardRefs = useRef(new Map<string, HTMLButtonElement>());
  const avatarRefs = useRef(new Map<string, HTMLDivElement[]>());

  // State/animation guards & active timers
  const prevHandRectsRef = useRef(new Map<string, DOMRect>());
  const prevHandCountRef = useRef(0);
  const prevHandRoundRef = useRef(0);
  const initializedTableRef = useRef(false);
  const animatedCardIdsRef = useRef(new Set<string>());
  const playedInTurnSetRef = useRef(new Set<string>());
  const pendingPlayCardIdRef = useRef<string | null>(null);
  const lastProcessedTrickEndKeyRef = useRef<string | null>(null);
  const trickEndVisualRef = useRef<TrickEndVisual | null>(null);
  trickEndVisualRef.current = trickEndVisual;
  const activeSweepAnimsRef = useRef<Animation[]>([]);
  const trickTimersRef = useRef<number[]>([]);
  const pulseTimerRef = useRef<number | null>(null);
  const badgeTimerRef = useRef<number | null>(null);
  const winnerNoticeTimerRef = useRef<number | null>(null);
  const inlineErrorTimerRef = useRef<number | null>(null);
  const shakeTimerRef = useRef<number | null>(null);

  const clearTrickTimers = useCallback(() => {
    for (const id of trickTimersRef.current) {
      window.clearTimeout(id);
    }
    trickTimersRef.current = [];
  }, []);

  const cancelSweepAnimations = useCallback(() => {
    for (const anim of activeSweepAnimsRef.current) {
      try {
        anim.cancel();
      } catch {
        // ignore already finished animation
      }
    }
    activeSweepAnimsRef.current = [];
  }, []);

  const getVisibleAvatarRect = useCallback((playerId: string | null): DOMRect | null => {
    if (!playerId) return null;
    const candidates = avatarRefs.current.get(playerId) ?? [];
    for (const el of candidates) {
      if (el && el.offsetParent !== null) {
        return el.getBoundingClientRect();
      }
    }
    return candidates[0]?.getBoundingClientRect() ?? null;
  }, []);

  const registerAvatarRef = useCallback(
    (playerId: string) => (el: HTMLDivElement | null) => {
      const existing = avatarRefs.current.get(playerId) ?? [];
      if (el) {
        if (!existing.includes(el)) {
          avatarRefs.current.set(playerId, [...existing, el]);
        }
      } else {
        avatarRefs.current.set(
          playerId,
          existing.filter((node) => node.isConnected)
        );
      }
    },
    []
  );

  const playersList = roomState?.players ?? [];
  const finishTrickSweep = useCallback(
    (showWinnerFeedback: boolean, explicitWinnerId?: string | null) => {
      clearTrickTimers();
      cancelSweepAnimations();
      setTrickEndVisual((current) => {
        const wId = explicitWinnerId ?? current?.winnerId ?? null;
        if (showWinnerFeedback && wId) {
          const winner = playersList.find((p) => p.id === wId);
          setBadgePulsePlayerId(wId);
          if (badgeTimerRef.current !== null) window.clearTimeout(badgeTimerRef.current);
          badgeTimerRef.current = window.setTimeout(() => setBadgePulsePlayerId(null), 650);

          if (winner) {
            setWinnerNotice({ playerId: wId, text: `${winner.name} wins the trick` });
            if (winnerNoticeTimerRef.current !== null) {
              window.clearTimeout(winnerNoticeTimerRef.current);
            }
            winnerNoticeTimerRef.current = window.setTimeout(() => setWinnerNotice(null), 1500);
          }
        }
        return null;
      });
    },
    [clearTrickTimers, cancelSweepAnimations, playersList]
  );

  useEffect(() => {
    preloadAllCardImages();
    return () => {
      clearTrickTimers();
      cancelSweepAnimations();
      if (pulseTimerRef.current !== null) window.clearTimeout(pulseTimerRef.current);
      if (badgeTimerRef.current !== null) window.clearTimeout(badgeTimerRef.current);
      if (winnerNoticeTimerRef.current !== null) window.clearTimeout(winnerNoticeTimerRef.current);
      if (inlineErrorTimerRef.current !== null) window.clearTimeout(inlineErrorTimerRef.current);
      if (shakeTimerRef.current !== null) window.clearTimeout(shakeTimerRef.current);
    };
  }, [clearTrickTimers, cancelSweepAnimations]);

  useEffect(() => {
    const deadline = roomState?.game?.turnDeadline;
    if (!deadline) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [roomState?.game?.turnDeadline]);

  const game = roomState?.game ?? null;
  const selfPlayerId = roomState?.selfPlayerId ?? '';
  const handLength = roomState?.myHand.length ?? 0;
  const activeTurnId = game?.currentTurnPlayerId ?? null;
  const activePhase = game?.phase ?? null;
  const activeTrick = game?.trickNumber ?? 0;
  const activeRound = game?.roundNumber ?? 0;
  const currentTrickKey = game
    ? `${game.roundNumber}-${game.trickNumber}-${game.currentTrick.map((p) => p.card.id).join(',')}`
    : '';

  // Reset turn-specific UI selection when turn/phase changes
  useEffect(() => {
    setSelectedCardId(null);
    playedInTurnSetRef.current.clear();
  }, [activeTurnId, activePhase, activeTrick]);

  // Clear optimistic wrapper once server ack completed and room:state reflects the move
  useEffect(() => {
    if (!optimisticPlay || pendingPlayCardId === optimisticPlay.card.id) return;
    const echoedInServer =
      game?.currentTrick.some((p) => p.card.id === optimisticPlay.card.id) ||
      !roomState?.myHand.some((c) => c.id === optimisticPlay.card.id);
    if (echoedInServer) {
      setOptimisticPlay(null);
    }
  }, [game, optimisticPlay, pendingPlayCardId, roomState?.myHand]);

  // Measure hand track & trick row geometry via ResizeObserver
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
  }, [handLength, activeRound]);

  const displayedHand = useMemo(() => {
    const base = roomState?.myHand ?? [];
    if (!optimisticPlay) return base;
    return base.filter((c) => c.id !== optimisticPlay.card.id);
  }, [roomState?.myHand, optimisticPlay]);

  const displayedHandKey = displayedHand.map((c) => c.id).join(',');

  // Remaining cards in hand smoothly close gap via FLIP (220ms, translate only)
  useLayoutEffect(() => {
    const nextRects = new Map<string, DOMRect>();
    for (const card of displayedHand) {
      const el = handWrapperRefs.current.get(card.id);
      if (el) nextRects.set(card.id, el.getBoundingClientRect());
    }

    const sameRound = prevHandRoundRef.current === activeRound;
    const shrank = sameRound && prevHandCountRef.current > displayedHand.length;

    if (initializedTableRef.current && shrank) {
      for (const card of displayedHand) {
        const prevRect = prevHandRectsRef.current.get(card.id);
        const el = handWrapperRefs.current.get(card.id);
        if (prevRect && el) {
          animateFlipTranslate(el, prevRect, 220, 'cubic-bezier(0.22, 1, 0.36, 1)');
        }
      }
    }

    prevHandRectsRef.current = nextRects;
    prevHandCountRef.current = displayedHand.length;
    prevHandRoundRef.current = activeRound;
  }, [displayedHandKey, displayedHand, activeRound]);

  // Animate optimistic my-card flight from hand to trick slot (300ms ease-out)
  useLayoutEffect(() => {
    if (!optimisticPlay) return;
    const trickEl = trickCardRefs.current.get(optimisticPlay.card.id);
    if (trickEl && optimisticPlay.fromRect) {
      animatedCardIdsRef.current.add(optimisticPlay.card.id);
      animateFlipTranslate(
        trickEl,
        optimisticPlay.fromRect,
        300,
        'cubic-bezier(0.22, 1, 0.36, 1)'
      );
    }
  }, [optimisticPlay]);

  // Animate rejected card back into hand + short horizontal shake
  useLayoutEffect(() => {
    if (!rejectedReturn) return;
    const cardEl = handWrapperRefs.current.get(rejectedReturn.cardId);
    if (cardEl && rejectedReturn.fromRect) {
      animateFlipTranslate(
        cardEl,
        rejectedReturn.fromRect,
        240,
        'cubic-bezier(0.22, 1, 0.36, 1)'
      );
    }
    setShakingCardId(rejectedReturn.cardId);
    if (shakeTimerRef.current !== null) window.clearTimeout(shakeTimerRef.current);
    shakeTimerRef.current = window.setTimeout(() => setShakingCardId(null), 320);

    setInlinePlayError(rejectedReturn.error);
    if (inlineErrorTimerRef.current !== null) window.clearTimeout(inlineErrorTimerRef.current);
    inlineErrorTimerRef.current = window.setTimeout(() => setInlinePlayError(null), 2600);
    setRejectedReturn(null);
  }, [rejectedReturn]);

  // Sync incoming server states -> opponent arrival animation (400ms) + trick_end queue/jump
  useEffect(() => {
    if (!game) {
      initializedTableRef.current = false;
      animatedCardIdsRef.current.clear();
      return;
    }

    // On initial mount / reconnect / refresh: snapshot existing trick without animating
    if (!initializedTableRef.current) {
      initializedTableRef.current = true;
      for (const play of game.currentTrick) {
        animatedCardIdsRef.current.add(play.card.id);
      }
      if (game.phase === 'trick_end') {
        lastProcessedTrickEndKeyRef.current = currentTrickKey;
      }
      return;
    }

    // Clear animated cache when trick resets cleanly
    if (game.phase === 'playing' && game.currentTrick.length === 0) {
      animatedCardIdsRef.current.clear();
      lastProcessedTrickEndKeyRef.current = null;
    }

    // If round ended or game ended or a new lead card arrived while a sweep was still running,
    // jump any active visual sweep directly to its end state
    if (
      trickEndVisualRef.current &&
      (game.phase === 'round_end' ||
        game.phase === 'game_end' ||
        game.phase === 'bidding' ||
        (game.phase === 'playing' && game.currentTrick.length > 0))
    ) {
      finishTrickSweep(true);
    }

    // Trigger opponent arrival pulse & flight for new server cards not played optimistically by self
    const newlyArrived = game.currentTrick.filter(
      (play) => !animatedCardIdsRef.current.has(play.card.id)
    );
    if (newlyArrived.length > 0) {
      const latest = newlyArrived[newlyArrived.length - 1];
      if (latest.playerId !== selfPlayerId) {
        setRingPulsePlayerId(latest.playerId);
        if (pulseTimerRef.current !== null) window.clearTimeout(pulseTimerRef.current);
        pulseTimerRef.current = window.setTimeout(() => setRingPulsePlayerId(null), 480);
      }

      // Run WAAPI arrival after DOM paints the new trick slot
      window.requestAnimationFrame(() => {
        for (const play of newlyArrived) {
          animatedCardIdsRef.current.add(play.card.id);
          const el = trickCardRefs.current.get(play.card.id);
          const fromRect = getVisibleAvatarRect(play.playerId);
          if (el && fromRect) {
            animateFlipTranslate(
              el,
              fromRect,
              400,
              'cubic-bezier(0.22, 1, 0.36, 1)',
              0.85
            );
          }
        }
      });
    }

    // Start end-of-trick hold -> sweep sequence once per trick_end
    if (
      game.phase === 'trick_end' &&
      game.currentTrick.length > 0 &&
      lastProcessedTrickEndKeyRef.current !== currentTrickKey
    ) {
      lastProcessedTrickEndKeyRef.current = currentTrickKey;
      clearTrickTimers();
      cancelSweepAnimations();

      const snapshot: TrickEndVisual = {
        trickKey: currentTrickKey,
        trick: [...game.currentTrick],
        winnerId: game.lastTrickWinnerId,
        winningCardId: game.lastTrickWinningCardId,
        stage: 'arriving',
      };
      setTrickEndVisual(snapshot);

      const reduced = prefersReducedMotion();
      const arrivalDelay = reduced ? 40 : newlyArrived.length > 0 ? 360 : 80;
      const holdDuration = reduced ? 140 : 1200;
      const sweepDuration = reduced ? 110 : 850;

      const t1 = window.setTimeout(() => {
        setTrickEndVisual((curr) =>
          curr && curr.trickKey === snapshot.trickKey ? { ...curr, stage: 'holding' } : curr
        );

        const t2 = window.setTimeout(() => {
          setTrickEndVisual((curr) =>
            curr && curr.trickKey === snapshot.trickKey ? { ...curr, stage: 'sweeping' } : curr
          );

          const t3 = window.setTimeout(() => {
            finishTrickSweep(true, snapshot.winnerId);
          }, sweepDuration);
          trickTimersRef.current.push(t3);
        }, holdDuration);
        trickTimersRef.current.push(t2);
      }, arrivalDelay);
      trickTimersRef.current.push(t1);
    }
  }, [
    game,
    currentTrickKey,
    selfPlayerId,
    clearTrickTimers,
    cancelSweepAnimations,
    finishTrickSweep,
    getVisibleAvatarRect,
  ]);

  // Execute the WAAPI sweep when trickEndVisual enters 'sweeping'
  useLayoutEffect(() => {
    if (!trickEndVisual || trickEndVisual.stage !== 'sweeping') return;
    const cardEls: HTMLElement[] = [];
    for (const play of trickEndVisual.trick) {
      const el = trickCardRefs.current.get(play.card.id);
      if (el) cardEls.push(el);
    }
    const targetRect = getVisibleAvatarRect(trickEndVisual.winnerId);
    activeSweepAnimsRef.current = animateTrickSweep(cardEls, targetRect, 850);
  }, [trickEndVisual, getVisibleAvatarRect]);

  // Displayed trick combines active trickEndVisual snapshot or server currentTrick + optimistic card
  const displayedTrick: TrickPlay[] = useMemo(() => {
    if (trickEndVisual) return trickEndVisual.trick;
    const serverTrick = game?.currentTrick ?? [];
    if (
      optimisticPlay &&
      !serverTrick.some((p) => p.card.id === optimisticPlay.card.id)
    ) {
      return [...serverTrick, { playerId: optimisticPlay.playerId, card: optimisticPlay.card }];
    }
    return serverTrick;
  }, [trickEndVisual, game?.currentTrick, optimisticPlay]);

  // Measure trick row width to keep up to 6 cards in one single row on 320px without resizing cards
  useLayoutEffect(() => {
    const row = trickRowRef.current;
    if (!row) return;

    const measure = () => {
      const availableWidth = row.clientWidth;
      const firstCardEl = row.querySelector<HTMLElement>('[data-trick-card="true"]');
      const cardWidth = firstCardEl ? firstCardEl.getBoundingClientRect().width : 64;
      if (availableWidth > 0 && cardWidth > 0) {
        setTrickMetrics((prev) =>
          Math.abs(prev.availableWidth - availableWidth) < 0.5 &&
          Math.abs(prev.cardWidth - cardWidth) < 0.5
            ? prev
            : { availableWidth, cardWidth }
        );
      }
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(row);
    window.addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [displayedTrick.length, activeRound]);

  if (!roomState || !game) return null;

  const { players, legalCardIds, waitingForDisconnectedPlayerId } = roomState;
  const self = players.find((p) => p.id === selfPlayerId);
  if (!self) return null;

  const isAdmin = self.isAdmin;
  const isMyTurn = game.currentTurnPlayerId === selfPlayerId;
  const isHandRaised =
    isMyTurn &&
    (game.phase === 'playing' || game.phase === 'bidding' || game.phase === 'choosing_trump');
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

  // Hand overlap math: flat row; tighter centered translateX stack when not my turn,
  // with corner rank & suit always >= max(20px, 20% of card width)
  const n = displayedHand.length;
  let cardMarginLeft = 0;
  let baseStep = handMetrics.cardWidth;
  let tuckedStep = handMetrics.cardWidth;
  if (n > 1) {
    const minVisibleStrip = Math.max(20, handMetrics.cardWidth * 0.2);
    const needed = n * handMetrics.cardWidth;
    if (needed > handMetrics.availableWidth) {
      const rawStep = (handMetrics.availableWidth - handMetrics.cardWidth) / (n - 1);
      baseStep = Math.max(minVisibleStrip, rawStep);
      cardMarginLeft = baseStep - handMetrics.cardWidth;
    } else {
      const extraGap = Math.min(8, (handMetrics.availableWidth - needed) / (n - 1));
      baseStep = handMetrics.cardWidth + extraGap;
      cardMarginLeft = extraGap;
    }
    const desiredTucked = Math.max(minVisibleStrip, Math.min(baseStep * 0.65, handMetrics.cardWidth * 0.42));
    tuckedStep = Math.min(baseStep, desiredTucked);
  }

  // Trick row overlap math: keep up to 6 cards in one single row even at 320px width
  const m = displayedTrick.length;
  let trickMarginLeft = 0;
  if (m > 1) {
    const desiredGap = 8;
    const totalWithGap = m * trickMetrics.cardWidth + (m - 1) * desiredGap;
    if (totalWithGap > trickMetrics.availableWidth) {
      const tightMargin = (trickMetrics.availableWidth - m * trickMetrics.cardWidth) / (m - 1);
      trickMarginLeft = Math.max(-(trickMetrics.cardWidth * 0.72), tightMargin);
    } else {
      trickMarginLeft = desiredGap;
    }
  }

  const triggerPlayCard = async (card: Card) => {
    if (game.phase !== 'playing' || !isMyTurn) return;
    if (pendingPlayCardIdRef.current || playedInTurnSetRef.current.has(card.id)) return;

    // Never make the player wait for an ongoing trick-end hold or sweep
    if (trickEndVisual) {
      finishTrickSweep(true);
    }

    const wrapperEl = handWrapperRefs.current.get(card.id);
    const fromRect = wrapperEl ? wrapperEl.getBoundingClientRect() : null;

    pendingPlayCardIdRef.current = card.id;
    setPendingPlayCardId(card.id);
    playedInTurnSetRef.current.add(card.id);
    setSelectedCardId(null);
    setInlinePlayError(null);
    setOptimisticPlay({ card, playerId: selfPlayerId, fromRect });

    const res = await playCard(card.id);
    pendingPlayCardIdRef.current = null;
    setPendingPlayCardId(null);

    if (!res.ok) {
      const trickEl = trickCardRefs.current.get(card.id);
      const rejectRect = trickEl ? trickEl.getBoundingClientRect() : null;
      playedInTurnSetRef.current.delete(card.id);
      animatedCardIdsRef.current.delete(card.id);
      setOptimisticPlay(null);
      setRejectedReturn({
        cardId: card.id,
        fromRect: rejectRect,
        error: res.error || 'Cannot play that card right now.',
      });
    }
  };

  const renderAvatar = (
    player: PublicPlayer,
    options: {
      isMe?: boolean;
      bubblePlacement: 'below' | 'side';
      trickWinPlacement: 'below' | 'right' | 'left';
    }
  ) => (
    <PlayerAvatar
      key={player.id}
      player={player}
      isMe={options.isMe}
      isTurn={game.currentTurnPlayerId === player.id}
      isDealer={game.dealerIndex === player.seatIndex}
      pulseRing={ringPulsePlayerId === player.id}
      pulseWonBid={badgePulsePlayerId === player.id}
      trickWinText={winnerNotice?.playerId === player.id ? winnerNotice.text : null}
      trickWinPlacement={options.trickWinPlacement}
      bubbleText={bubblesByPlayerId[player.id]?.text ?? null}
      bubblePlacement={options.bubblePlacement}
      avatarRef={registerAvatarRef(player.id)}
    />
  );

  const isWinningHighlightStage =
    trickEndVisual?.stage === 'holding' || trickEndVisual?.stage === 'sweeping';

  return (
    <div
      data-player-group={players.length >= 5 ? '5-6' : '2-4'}
      onClick={() => {
        setSelectedCardId(null);
        closeChat();
      }}
      className="game-viewport relative w-full flex flex-col justify-between overflow-hidden select-none"
    >
      {/* Floating top-left Back button */}
      <FloatingBackButton onConfirmLeave={() => void leaveRoom()} label="Leave game?" />

      {/* Floating top-right transparent controls (Scorecard + Chat) */}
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
          className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full bg-[#0B164D]/75 border border-white/25 backdrop-blur-sm text-white shadow-lg cursor-pointer"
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
          className="relative min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full bg-[#0B164D]/75 border border-white/25 backdrop-blur-sm shadow-lg cursor-pointer"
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

      {/* Portrait Mobile Opponents Row */}
      <div className="table-portrait-flex flex-wrap items-start justify-center gap-2.5 px-2 pt-[58px] z-10 shrink-0">
        {orderedOpponents.map((opp) =>
          renderAvatar(opp, { bubblePlacement: 'below', trickWinPlacement: 'below' })
        )}
      </div>

      {/* Landscape / Desktop Top Opponents Row */}
      <div className="table-landscape-flex items-start justify-evenly gap-3 px-[108px] pt-1 z-10 shrink-0">
        {seats.top.map((opp) =>
          renderAvatar(opp, { bubblePlacement: 'below', trickWinPlacement: 'below' })
        )}
      </div>

      {/* Middle Arena: Left Opponents + Center Trick / Bidding + Right Opponents */}
      <main className="relative flex-1 flex items-center justify-between px-1.5 sm:px-4 md:px-8 min-h-0">
        {/* Left Edge Opponents */}
        <div className="table-landscape-flex flex-col items-center justify-center gap-2 min-w-[66px] z-10 shrink-0">
          {seats.left.map((opp) =>
            renderAvatar(opp, { bubblePlacement: 'side', trickWinPlacement: 'right' })
          )}
        </div>

        {/* Center Trick Pile, Top-Centre Status Chip & Compact Bidding Row */}
        <div className="relative flex-1 h-full flex flex-col items-center justify-between py-1 px-1 min-w-0 min-h-0">
          {/* Top-centre non-blocking status chip when waiting on another player */}
          <div className="w-full flex flex-col items-center gap-1 shrink-0 pointer-events-none">
            {!isMyTurn && turnPlayer && game.phase !== 'trick_end' && (
              <div
                data-testid="waiting-status-chip"
                className="px-3 py-0.5 rounded-full bg-[#0B164D]/90 border border-white/25 text-white text-[11px] sm:text-xs font-medium shadow truncate max-w-full"
              >
                Waiting for <strong>{turnPlayer.name}</strong>…
              </div>
            )}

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
          </div>

          {/* Center Trick Row OR Highest Bidder Trump Chooser */}
          <div className="flex-1 w-full flex flex-col items-center justify-center min-h-0">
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
                      className="min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-xl bg-slate-100 border border-black/15 py-1.5 shadow cursor-pointer"
                    >
                      <SuitIcon suit={suit} className="w-5 h-5 sm:w-6 sm:h-6" />
                      <span className="text-[10px] font-bold text-black">
                        {SUIT_META[suit].name}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {(game.phase === 'playing' || game.phase === 'trick_end' || trickEndVisual !== null) && (
              <div
                ref={trickRowRef}
                data-testid="trick-row"
                className="w-full flex flex-nowrap items-center justify-center px-1 py-0.5 min-h-[64px]"
              >
                {displayedTrick.length === 0 ? (
                  <div className="text-[11px] sm:text-xs text-white/90 font-medium bg-[#0B164D]/90 px-3 py-1 rounded-full border border-white/25 text-center">
                    Trick {game.trickNumber}/{game.cardsInRound} — lead a card
                  </div>
                ) : (
                  displayedTrick.map((play, idx) => {
                    const owner = players.find((p) => p.id === play.playerId);
                    const isWinnerCard =
                      isWinningHighlightStage &&
                      trickEndVisual?.winningCardId === play.card.id;
                    const isDimmed = isWinningHighlightStage && !isWinnerCard;

                    return (
                      <div
                        key={play.card.id}
                        data-trick-card="true"
                        style={{
                          marginLeft: idx === 0 ? 0 : `${trickMarginLeft}px`,
                          zIndex: isWinnerCard ? 30 : 10 + idx,
                        }}
                        className="relative flex flex-col items-center gap-0.5 shrink-0"
                      >
                        <PlayingCard
                          card={play.card}
                          variant="trick"
                          compact
                          winningHighlighted={isWinnerCard}
                          dimmedInTrick={isDimmed}
                          elementRef={(el) => {
                            if (el) trickCardRefs.current.set(play.card.id, el);
                            else trickCardRefs.current.delete(play.card.id);
                          }}
                        />
                        <span
                          className={`max-w-[48px] truncate text-[9.5px] font-bold px-1.5 py-[1px] rounded-full shadow ${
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

          {/* Compact Bidding Panel seated just above my hand, centred */}
          {game.phase === 'bidding' && isMyTurn && (
            <div className="w-full flex justify-center shrink-0 pt-1">
              <BiddingModal
                cardsInRound={game.cardsInRound}
                forbiddenBid={game.forbiddenBid}
                onSelectBid={(bid) => void placeBid(bid)}
              />
            </div>
          )}

          {/* Small inline play-error notice when a move is rejected */}
          {inlinePlayError && (
            <div
              role="alert"
              data-testid="inline-play-error"
              className="px-3 py-1 rounded-full bg-[#E4002B] text-white text-xs font-bold shadow-lg shrink-0"
            >
              {inlinePlayError}
            </div>
          )}
        </div>

        {/* Right Edge Opponents */}
        <div className="table-landscape-flex flex-col items-center justify-center gap-2 min-w-[66px] z-10 shrink-0">
          {seats.right.map((opp) =>
            renderAvatar(opp, { bubblePlacement: 'below', trickWinPlacement: 'left' })
          )}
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

        {/* Portrait helper bar for Self Avatar + Round/Trump */}
        <div className="table-portrait-flex items-end justify-between mb-1 px-3">
          {renderAvatar(self, {
            isMe: true,
            bubblePlacement: 'side',
            trickWinPlacement: 'right',
          })}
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
            {renderAvatar(self, {
              isMe: true,
              bubblePlacement: 'side',
              trickWinPlacement: 'right',
            })}
          </div>

          {/* Flat centered hand track: tucked down and stacked closer via translateX when not my turn */}
          <div className="w-full hand-lane-pad overflow-hidden">
            <div
              ref={handTrackRef}
              data-testid="player-hand"
              data-hand-raised={isHandRaised ? 'true' : 'false'}
              style={{
                transform: isHandRaised ? 'translateY(0)' : 'translateY(54%)',
                transition: 'transform 250ms ease-out',
              }}
              className={`hand-dock-safe w-full flex items-end justify-center pt-4 ${
                isHandRaised ? '' : 'pointer-events-none'
              }`}
            >
              {displayedHand.map((card, idx) => {
                const canPlayPhase =
                  game.phase === 'playing' && isMyTurn && !optimisticPlay && !pendingPlayCardIdRef.current;
                const isLegal = canPlayPhase && legalSet.has(card.id);
                const isVisuallyDisabled = game.phase === 'playing' && isMyTurn && !isLegal;
                const stackShiftX =
                  !isHandRaised && n > 1 ? (idx - (n - 1) / 2) * (tuckedStep - baseStep) : 0;

                return (
                  <div
                    key={`${dealNonce}-${card.id}`}
                    ref={(el) => {
                      if (el) handWrapperRefs.current.set(card.id, el);
                      else handWrapperRefs.current.delete(card.id);
                    }}
                    data-hand-card="true"
                    style={{
                      marginLeft: idx === 0 ? 0 : `${cardMarginLeft}px`,
                      transform: `translateX(${stackShiftX}px)`,
                      transition: 'transform 250ms ease-out',
                    }}
                    className="shrink-0"
                  >
                    <PlayingCard
                      card={card}
                      variant="hand"
                      playable={isLegal}
                      selected={isLegal && selectedCardId === card.id}
                      disabled={isVisuallyDisabled}
                      shaking={shakingCardId === card.id}
                      onSwipePlay={() => {
                        if (!isLegal) return;
                        closeChat();
                        void triggerPlayCard(card);
                      }}
                      onClick={() => {
                        if (!isLegal) return;
                        closeChat();
                        if (PLAY_ON_SINGLE_TAP || selectedCardId === card.id) {
                          void triggerPlayCard(card);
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
