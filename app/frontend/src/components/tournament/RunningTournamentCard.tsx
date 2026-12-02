/**
 * One running tournament on /tournaments, kept compact: the round and when
 * the final is due, each of the player's entries still in with its next
 * opponent, and the knocked-out ones on a single line.
 */
import { Link } from 'react-router-dom';
import { TOURNAMENT_TYPE_LABELS, nextText, outText, playedPercent, roundText, tournamentNumber } from '../../utils/tournamentFormat';
import type { RunningTournament } from '@shared/types';

export function RunningTournamentCard({ tournament }: { tournament: RunningTournament }) {
  const stillIn = tournament.entries.filter((e) => e.status !== 'out');
  const out = tournament.entries.filter((e) => e.status === 'out');
  const outLine = out.map((e) => outText(e, tournament.maxRounds)).join(', ');
  const noun = tournament.participantType === 'robot' ? 'robots' : 'teams';

  return (
    <section className="rounded-lg border border-white/10 bg-surface px-4 py-3" aria-labelledby={`tournament-${tournament.id}`}>
      <div className="flex items-center justify-between gap-2">
        <h3 id={`tournament-${tournament.id}`} className="flex min-w-0 items-center gap-2">
          <span className="shrink-0 rounded bg-warning/20 px-1.5 py-0.5 text-xs font-semibold text-warning">{TOURNAMENT_TYPE_LABELS[tournament.participantType]}</span>
          <span className="truncate font-semibold text-white">{tournamentNumber(tournament)}</span>
          <span className="shrink-0 text-xs text-secondary">{tournament.totalParticipants.toLocaleString()} entrants</span>
        </h3>
        <Link
          to={`/tournaments/${tournament.id}`}
          className="-my-2 flex min-h-[44px] shrink-0 items-center px-1 text-sm font-semibold text-primary hover:underline"
          aria-label={`${tournament.name} bracket`}
        >
          Bracket →
        </Link>
      </div>

      <p className="text-xs text-secondary">{roundText(tournament)}</p>
      <div className="mt-1.5 h-1 rounded-full bg-surface-elevated" aria-hidden="true">
        <div className="h-1 rounded-full bg-warning" style={{ width: `${playedPercent(tournament)}%` }} />
      </div>

      <div className="mt-2.5 space-y-1 text-sm">
        {tournament.entries.length === 0 ? (
          <p className="text-xs text-secondary">
            None of your {noun} entered. Book them in the{' '}
            <Link to="/booking-office" className="text-primary hover:underline">Booking Office</Link> for the next draw.
          </p>
        ) : (
          <>
            {stillIn.map((entry) => (
              <p key={entry.id} className="flex items-center gap-2">
                <span className="w-7 shrink-0 rounded bg-success/15 text-center text-xs font-semibold text-success">In</span>
                <span className="min-w-0 truncate text-white">{entry.name}</span>
                <span className="min-w-0 flex-1 truncate text-right text-xs text-secondary">{nextText(entry)}</span>
              </p>
            ))}
            {out.length > 0 && (
              <p className="flex items-center gap-2 text-xs text-tertiary">
                <span className="w-7 shrink-0 rounded bg-error/15 text-center font-semibold text-error">Out</span>
                <span className="min-w-0 truncate" title={outLine}>{outLine}</span>
              </p>
            )}
          </>
        )}
      </div>
    </section>
  );
}
