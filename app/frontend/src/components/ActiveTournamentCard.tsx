/**
 * ActiveTournamentCard — the player's robots and teams in each running
 * tournament, on the Dashboard: still in with the next opponent, a bye,
 * eliminated, or (1v1) not entered. Links to the tournament's bracket.
 *
 * Reads the same overview as /tournaments (`GET /api/tournaments/overview`),
 * which resolves the entries on the server.
 */

import { Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useApiQuery } from '../hooks/useApiQuery';
import { getTournamentOverview } from '../utils/tournamentApi';
import type { TournamentKind } from '@shared/types';

const KIND_BADGES: Record<TournamentKind, { label: string; className: string }> = {
  robot: { label: '1v1', className: 'bg-blue-400/20 text-blue-400' },
  team_2v2: { label: '2v2', className: 'bg-emerald-400/20 text-emerald-400' },
  team_3v3: { label: '3v3', className: 'bg-violet-400/20 text-violet-400' },
};

function ActiveTournamentCard() {
  const { user } = useAuth();
  const query = useApiQuery((signal) => getTournamentOverview(signal), [], { enabled: Boolean(user) });
  // Only tournaments with at least one of the player's entries.
  const tournaments = (query.data?.running ?? []).filter((t) => t.entries.length > 0);

  if (query.error) {
    return (
      <div className="bg-surface border border-white/10 rounded-lg p-4">
        <div className="flex items-center justify-between">
          <span className="text-error text-sm">Failed to load tournament status</span>
          <button
            onClick={query.refetch}
            className="text-primary text-sm hover:underline min-h-[44px] min-w-[44px] flex items-center"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  if (query.loading || tournaments.length === 0) {
    return null;
  }

  return (
    <div className="space-y-3">
      {tournaments.map((tournament) => {
        const activeCount = tournament.entries.filter((e) => e.status !== 'out').length;
        const eliminatedCount = tournament.entries.length - activeCount;
        const badge = KIND_BADGES[tournament.participantType];

        return (
          <Link
            key={tournament.id}
            to={`/tournaments/${tournament.id}`}
            className="block bg-surface border border-white/10 rounded-lg p-4 hover:border-primary/50 transition-colors min-h-[44px]"
          >
            <div className="flex items-center gap-3 mb-2">
              <span className="text-xl" aria-hidden="true">🏆</span>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="font-semibold text-white truncate">{tournament.name}</h3>
                  <span className={`text-xs px-2 py-0.5 rounded font-semibold ${badge.className}`}>{badge.label}</span>
                </div>
                <div className="text-sm text-secondary mt-1">
                  Round {tournament.currentRound} / {tournament.maxRounds}
                  {eliminatedCount > 0 && (
                    <span className="text-tertiary ml-2">
                      • {activeCount} active, {eliminatedCount} eliminated
                    </span>
                  )}
                </div>
              </div>
              <span className="text-primary text-sm flex-shrink-0">View →</span>
            </div>

            <div className="space-y-1 mt-2">
              {tournament.entries.map((entry) => (
                <div key={entry.id} className="flex items-center gap-2 text-xs">
                  {entry.status === 'out' ? (
                    <>
                      <span className="text-red-400">✗</span>
                      <span className="text-tertiary line-through">{entry.name}</span>
                      <span className="text-tertiary italic">eliminated</span>
                    </>
                  ) : (
                    <>
                      <span className="text-green-400">⚔</span>
                      <span className="text-white">{entry.name}</span>
                      <span className="text-tertiary">vs</span>
                      <span className="text-secondary">{entry.status === 'bye' ? 'Bye' : entry.nextOpponent ?? 'TBD'}</span>
                    </>
                  )}
                </div>
              ))}
              {tournament.notEntered.map((robot) => (
                <div key={`not-${robot.id}`} className="flex items-center gap-2 text-xs">
                  <span className="text-tertiary">—</span>
                  <span className="text-tertiary">{robot.name}</span>
                  <span className="text-tertiary italic">not registered</span>
                </div>
              ))}
            </div>
          </Link>
        );
      })}
    </div>
  );
}

export default ActiveTournamentCard;
