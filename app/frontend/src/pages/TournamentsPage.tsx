/**
 * Tournaments (/tournaments): the running 1v1, 2v2 and 3v3 tournaments with
 * the player's entries in each, then this season's champions. Compact, so
 * the whole page fits a desktop screen.
 */
import { useAuth } from '../contexts/AuthContext';
import { useApiQuery } from '../hooks/useApiQuery';
import { getTournamentOverview } from '../utils/tournamentApi';
import { TOURNAMENT_KIND_ORDER, TOURNAMENT_TYPE_LABELS } from '../utils/tournamentFormat';
import { RunningTournamentCard } from '../components/tournament/RunningTournamentCard';
import { ChampionsList } from '../components/tournament/ChampionsList';

function TournamentsPage() {
  const { user } = useAuth();
  // A 401 ends the session in the API client; this page only reports other failures.
  const query = useApiQuery((signal) => getTournamentOverview(signal), []);

  if (!user) return null;
  const overview = query.data;

  return (
    <div className="min-h-screen bg-background text-white">
      <div className="container mx-auto space-y-5 px-4 py-6 pb-24 lg:pb-8">
        <header>
          <h1 className="text-2xl font-bold sm:text-3xl">🏆 Tournaments</h1>
          <p className="mt-1 text-sm text-secondary">
            Booked robots and teams are entered at the draw · one round a day · lose once and you&apos;re out
          </p>
        </header>

        {query.loading && !overview && <p className="rounded-lg bg-surface px-4 py-3 text-sm text-secondary">Loading tournaments…</p>}
        {query.error !== null && !query.loading && (
          <div className="rounded-lg border border-error/50 bg-error/10 px-4 py-3 text-sm">
            <p className="text-error">Failed to load tournaments</p>
            <button type="button" onClick={query.refetch} className="mt-2 min-h-[44px] rounded bg-surface-elevated px-4">Retry</button>
          </div>
        )}

        {overview && (
          <>
            <section aria-labelledby="running-heading">
              <h2 id="running-heading" className="mb-2 text-lg font-bold">Running now</h2>
              <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
                {TOURNAMENT_KIND_ORDER.map((kind) => {
                  const tournament = overview.running.find((t) => t.participantType === kind);
                  return tournament ? (
                    <RunningTournamentCard key={kind} tournament={tournament} />
                  ) : (
                    <section key={kind} className="rounded-lg border border-dashed border-white/10 px-4 py-3 text-xs text-secondary">
                      <span className="rounded bg-warning/20 px-1.5 py-0.5 font-semibold text-warning">{TOURNAMENT_TYPE_LABELS[kind]}</span>
                      <p className="mt-2">None running; the next one is drawn at the next tournament round.</p>
                    </section>
                  );
                })}
              </div>
            </section>

            <section aria-labelledby="champions-heading">
              <h2 id="champions-heading" className="mb-2 text-lg font-bold">Champions this season</h2>
              <ChampionsList tournaments={overview.completed} userId={user.id} />
            </section>
          </>
        )}
      </div>
    </div>
  );
}

export default TournamentsPage;
