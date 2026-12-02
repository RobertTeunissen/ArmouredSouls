import { getRoundLabel } from './bracketUtils';
import type { RunningTournament, TournamentEntry, TournamentKind } from '@shared/types';

/** Event names, matching the battle history badges ("1v1 Tournament"). */
export const TOURNAMENT_TYPE_LABELS: Readonly<Record<TournamentKind, string>> = {
  robot: '1v1 Tournament',
  team_2v2: '2v2 Tournament',
  team_3v3: '3v3 Tournament',
};

/** Running tournaments in a fixed order: 1v1, 2v2, 3v3. */
export const TOURNAMENT_KIND_ORDER: readonly TournamentKind[] = ['robot', 'team_2v2', 'team_3v3'];

/** "#2" from "1v1 Tournament #2"; any other name is kept whole. */
export function tournamentNumber(t: { name: string; participantType: TournamentKind }): string {
  const prefix = `${TOURNAMENT_TYPE_LABELS[t.participantType]} `;
  return t.name.startsWith(prefix) ? t.name.slice(prefix.length) : t.name;
}

/** "Round 2 of 9 · final in 7 days"; rounds run once a day, the current one at the next run. */
export function roundText(t: Pick<RunningTournament, 'currentRound' | 'maxRounds'>): string {
  const { currentRound, maxRounds } = t;
  const label = getRoundLabel(currentRound, maxRounds);
  const where = label.startsWith('Round') ? `Round ${currentRound} of ${maxRounds}` : `${label} (round ${currentRound} of ${maxRounds})`;
  const days = maxRounds - currentRound;
  return days <= 0 ? where : `${where} · final in ${days} ${days === 1 ? 'day' : 'days'}`;
}

/** Share of rounds already played, 0–100. */
export function playedPercent(t: Pick<RunningTournament, 'currentRound' | 'maxRounds'>): number {
  return t.maxRounds > 0 ? Math.round(((t.currentRound - 1) / t.maxRounds) * 100) : 0;
}

/** "vs Crusher", "bye this round" or "opponent not drawn yet". */
export function nextText(entry: TournamentEntry): string {
  if (entry.status === 'bye') return 'bye this round';
  return entry.nextOpponent ? `vs ${entry.nextOpponent}` : 'opponent not drawn yet';
}

/** "Spark (round 1)" for a knocked-out entry. */
export function outText(entry: TournamentEntry, maxRounds: number): string {
  return entry.eliminatedInRound ? `${entry.name} (${getRoundLabel(entry.eliminatedInRound, maxRounds).toLowerCase()})` : entry.name;
}
