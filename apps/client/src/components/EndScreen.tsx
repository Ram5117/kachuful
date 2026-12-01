import { ClipboardList, Crown, LogOut, RotateCcw, Trophy } from 'lucide-react';
import { useGameStore } from '../store/useGameStore';
import { VersionBanner } from './VersionBanner';

export function EndScreen() {
  const { roomState, playAgain, leaveRoom, setScorecardOpen } = useGameStore();
  if (!roomState || !roomState.game) return null;

  const { players, selfPlayerId, game, settings } = roomState;
  const self = players.find((p) => p.id === selfPlayerId);
  const isAdmin = Boolean(self?.isAdmin);
  const leaderboard = game.leaderboard;
  const topWinnersCount = leaderboard.filter((e) => e.rank === 1).length;

  const scoringLabel =
    settings.scoringModel === 'ten_plus_tricks'
      ? 'Add 10 (10 + tricks won)'
      : `Multiply by 10 (tricks × 10${settings.zeroBidBonusTen ? ', 0 bid = 10' : ''})`;

  return (
    <div className="relative min-h-[100dvh] flex items-center justify-center px-4 py-8">
      <div className="w-full max-w-lg rounded-[36px] bg-white text-black shadow-2xl p-6 space-y-5">
        <div className="text-center space-y-1.5">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-[#15224F] flex items-center justify-center">
            <Trophy className="w-8 h-8 text-amber-400" />
          </div>
          <h1 className="text-2xl font-bold text-black">Match Complete!</h1>
          {leaderboard.length > 0 && (
            <p className="text-sm font-semibold text-slate-700">
              {topWinnersCount > 1
                ? `Tie at the top! ${leaderboard
                    .filter((e) => e.rank === 1)
                    .map((e) => e.name)
                    .join(' & ')} share 1st place`
                : `${leaderboard[0].name} wins with ${leaderboard[0].totalScore} points!`}
            </p>
          )}
          <p className="text-xs font-medium text-slate-500">Scoring: {scoringLabel}</p>
        </div>

        <VersionBanner compact />

        <div className="space-y-2">
          {leaderboard.map((entry) => {
            const isSelf = entry.playerId === selfPlayerId;
            const isFirst = entry.rank === 1;
            return (
              <div
                key={entry.playerId}
                className={`flex items-center justify-between rounded-2xl px-4 py-3 border ${
                  isFirst
                    ? 'bg-amber-50 border-amber-400'
                    : isSelf
                      ? 'bg-slate-100 border-[#15224F]/40'
                      : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div className="flex items-center gap-3">
                  <span
                    className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-sm ${
                      isFirst ? 'bg-amber-400 text-black' : 'bg-[#15224F] text-white'
                    }`}
                  >
                    #{entry.rank}
                  </span>
                  <div>
                    <div className="font-bold text-black flex items-center gap-1.5">
                      {entry.name}
                      {isSelf && <span className="text-xs text-slate-500">(You)</span>}
                      {isFirst && <Crown className="w-4 h-4 text-amber-500" />}
                    </div>
                    <div className="text-xs font-medium text-slate-600">
                      {entry.roundsHit} exact prediction{entry.roundsHit === 1 ? '' : 's'}
                    </div>
                  </div>
                </div>
                <div className="text-xl font-bold text-[#15224F]">{entry.totalScore}</div>
              </div>
            );
          })}
        </div>

        <div className="space-y-2.5">
          <button
            type="button"
            onClick={() => setScorecardOpen(true)}
            className="w-full min-h-[44px] flex items-center justify-center gap-2 rounded-xl bg-[#000A3D] hover:brightness-110 py-2.5 px-4 text-sm font-bold text-white cursor-pointer"
          >
            <ClipboardList className="w-4 h-4 text-[#4CBA63]" />
            View Full Round-by-Round Scorecard
          </button>

          <div className="flex gap-2.5">
            {isAdmin ? (
              <button
                type="button"
                onClick={() => void playAgain()}
                style={{ backgroundColor: 'var(--orange-btn)' }}
                className="flex-1 min-h-[48px] flex items-center justify-center gap-2 rounded-xl text-white font-bold py-3 px-4 cursor-pointer hover:brightness-110"
              >
                <RotateCcw className="w-4 h-4" />
                Play Again
              </button>
            ) : (
              <div className="flex-1 min-h-[48px] flex items-center justify-center rounded-xl bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-600 px-3 py-3 text-center">
                Waiting for admin to start a rematch…
              </div>
            )}

            <button
              type="button"
              onClick={() => void leaveRoom()}
              className="min-h-[48px] flex items-center justify-center gap-1.5 rounded-xl bg-[#E4002B] hover:brightness-110 text-white font-bold px-4 py-3 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              Leave
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
