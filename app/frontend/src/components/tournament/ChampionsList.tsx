/**
 * Completed tournaments of the season on /tournaments, newest first: one
 * line each with the champion and its stable; the player's own titles are marked.
 */
import { Link } from 'react-router-dom';
import type { CompletedTournament } from '@shared/types';

function finishedOn(iso: string | null): string {
  return iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '—';
}

interface ChampionsListProps {
  tournaments: readonly CompletedTournament[];
  userId: number;
}

export function ChampionsList({ tournaments, userId }: ChampionsListProps) {
  if (tournaments.length === 0) {
    return <p className="rounded-lg bg-surface px-4 py-3 text-sm text-secondary">No tournament has finished yet this season.</p>;
  }
  return (
    <ol className="divide-y divide-white/5 rounded-lg border border-white/10 bg-surface text-sm">
      {tournaments.map((t) => {
        const { champion } = t;
        // A robot champion opens its profile; a team champion its stable.
        const championHref = champion
          ? t.participantType === 'robot' ? `/robots/${champion.id}` : champion.stable ? `/stables/${champion.stable.id}` : null
          : null;
        return (
          <li key={t.id} className="flex items-center gap-3 px-4 py-2">
            <Link to={`/tournaments/${t.id}`} className="w-24 shrink-0 font-semibold text-white hover:text-primary sm:w-36" title={t.name}>
              {t.name.replace(' Tournament', '')}
            </Link>
            <span className="flex min-w-0 flex-1 items-center gap-1.5">
              <span aria-hidden="true">👑</span>
              {champion ? (
                <span className="min-w-0 truncate">
                  {championHref
                    ? <Link to={championHref} className="font-semibold text-warning hover:underline">{champion.name}</Link>
                    : <span className="font-semibold text-warning">{champion.name}</span>}
                  {champion.stable && <span className="text-secondary"> of {champion.stable.name}</span>}
                </span>
              ) : (
                <span className="text-secondary">No champion</span>
              )}
              {champion?.stable?.id === userId && (
                <span className="shrink-0 rounded-full bg-warning/20 px-2 py-0.5 text-xs font-semibold text-warning">Yours</span>
              )}
            </span>
            <span className="hidden shrink-0 text-xs text-secondary sm:block">
              {t.totalParticipants.toLocaleString()} entrants · {finishedOn(t.completedAt)}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
