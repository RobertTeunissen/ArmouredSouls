/**
 * The detail shown next to the event badge on battle and match cards
 * (Recent Battles, Battle History, Upcoming Matches): the league tier for
 * every league mode, or the tournament number and round.
 */
import { getTournamentRoundName } from './battleFormatters';
import { getTierName, LEAGUE_TIERS, type LeagueTier } from './tierHelpers';

export interface BattleEventFacts {
  /** Battle or match type, e.g. `league_2v2`, `tournament_1v1`, `koth`. */
  type: string | null | undefined;
  /** League tier of the battle or match (`bronze`…); KotH and Grand Melee are tiered leagues too. */
  leagueTier?: string | null;
  tournamentName?: string | null;
  round?: number | null;
  maxRounds?: number | null;
}

/** "Silver", or "#2 • Quarter-finals" for a generated tournament name ("1v1 Tournament #2"). */
export function eventDetailText(facts: BattleEventFacts, eventLabel: string): string {
  const type = facts.type ?? '';
  if (type.startsWith('tournament_')) {
    const roundName = facts.round && facts.maxRounds ? getTournamentRoundName(facts.round, facts.maxRounds) : '';
    // Generated names repeat the badge ("1v1 Tournament #2"): keep only "#2".
    const name = facts.tournamentName?.startsWith(`${eventLabel} `)
      ? facts.tournamentName.slice(eventLabel.length + 1)
      : facts.tournamentName ?? '';
    return [name, roundName].filter(Boolean).join(' • ');
  }
  // Old tag team rows have no league at battle time: Bronze, like the other leagues.
  const tier = facts.leagueTier || (type === 'tag_team' ? 'bronze' : '');
  // Placeholders such as 'koth' or 'tournament' (no tier recorded) show nothing.
  return isLeagueTier(tier) ? getTierName(tier) : '';
}

function isLeagueTier(value: string): value is LeagueTier {
  return (LEAGUE_TIERS as readonly string[]).includes(value.toLowerCase());
}
