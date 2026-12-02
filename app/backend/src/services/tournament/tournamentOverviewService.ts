/**
 * The season's tournaments from one player's side (`GET /api/tournaments/overview`),
 * for the /tournaments page and the dashboard tournament card.
 *
 * Running tournaments come with the player's entries already resolved (still
 * in with the next opponent, a bye, or out in round N), so the client never
 * downloads a whole bracket: only the bracket rows of the player's own robots
 * and teams are read. Tournaments are cleared at season rollover, so every
 * row here is this season's.
 */
import prisma from '../../lib/prisma';
import { loadWinners, winnerOf } from './tournamentQueryService';
import type { CompletedTournament, RunningTournament, TournamentEntry, TournamentKind, PlayerTournamentOverview } from '../../shared/types';

/** Far above a season's count (about one tournament per type every 8–12 days). */
const OVERVIEW_LIMIT = 60;

/** Bracket rows whose result is final: a win, a forfeit or a cancelled (unfought) match. */
const DECIDED_STATUSES: ReadonlySet<string> = new Set(['completed', 'forfeit', 'cancelled']);

interface BracketRow {
  tournamentId: number;
  round: number;
  matchNumber: number;
  status: string;
  participant1Id: number | null;
  participant2Id: number | null;
  winnerId: number | null;
  isByeMatch: boolean;
}

function opponentIn(row: BracketRow, id: number): number | null {
  return row.participant1Id === id ? row.participant2Id : row.participant1Id;
}

/**
 * One entry's state from its own bracket rows: out when a decided match with
 * two participants has another winner; otherwise in, with the current
 * round's opponent (a bye row means no opponent this round).
 */
export function entryState(
  id: number,
  name: string,
  rows: readonly BracketRow[],
  currentRound: number,
  names: ReadonlyMap<number, string>,
): TournamentEntry {
  const lost = rows.find((r) => DECIDED_STATUSES.has(r.status)
    && r.winnerId !== null && r.winnerId !== id
    && r.participant1Id !== null && r.participant2Id !== null);
  if (lost) return { id, name, status: 'out', nextOpponent: null, eliminatedInRound: lost.round };

  const current = rows.find((r) => r.round === currentRound);
  if (current?.isByeMatch) return { id, name, status: 'bye', nextOpponent: null, eliminatedInRound: null };
  const opponent = current ? opponentIn(current, id) : null;
  return {
    id,
    name,
    status: 'in',
    nextOpponent: opponent === null ? null : names.get(opponent) ?? null,
    eliminatedInRound: null,
  };
}

function isTeamKind(kind: TournamentKind): boolean {
  return kind === 'team_2v2' || kind === 'team_3v3';
}

export async function getTournamentOverview(userId: number): Promise<PlayerTournamentOverview> {
  const [tournaments, robots, teams] = await Promise.all([
    prisma.tournament.findMany({
      orderBy: { createdAt: 'desc' },
      take: OVERVIEW_LIMIT,
      select: {
        id: true, name: true, participantType: true, status: true, currentRound: true, maxRounds: true,
        totalParticipants: true, winnerId: true, completedAt: true,
      },
    }),
    prisma.robot.findMany({ where: { userId }, select: { id: true, name: true }, orderBy: { id: 'asc' } }),
    prisma.teamBattle.findMany({ where: { stableId: userId }, select: { id: true, teamName: true, teamSize: true }, orderBy: { id: 'asc' } }),
  ]);

  const running = tournaments.filter((t) => t.status === 'active' || t.status === 'pending');
  const completed = tournaments.filter((t) => t.status === 'completed');

  // Robot and team ids share no id space, so each tournament reads only its own kind.
  const mineByKind = (kind: TournamentKind): Array<{ id: number; name: string }> => {
    if (kind === 'robot') return robots;
    const size = kind === 'team_2v2' ? 2 : 3;
    return teams.filter((t) => t.teamSize === size).map((t) => ({ id: t.id, name: t.teamName }));
  };
  const myIds = [...new Set([...robots.map((r) => r.id), ...teams.map((t) => t.id)])];

  const [rows, winners] = await Promise.all([
    running.length > 0 && myIds.length > 0
      ? prisma.scheduledTournamentMatch.findMany({
          where: {
            tournamentId: { in: running.map((t) => t.id) },
            OR: [{ participant1Id: { in: myIds } }, { participant2Id: { in: myIds } }],
          },
          select: {
            tournamentId: true, round: true, matchNumber: true, status: true,
            participant1Id: true, participant2Id: true, winnerId: true, isByeMatch: true,
          },
          orderBy: [{ round: 'asc' }, { matchNumber: 'asc' }],
        })
      : Promise.resolve([] as BracketRow[]),
    loadWinners(completed),
  ]);

  // Names of this round's opponents, by kind.
  const opponentIds = { robot: new Set<number>(), team: new Set<number>() };
  const kindOf = new Map(running.map((t) => [t.id, t.participantType as TournamentKind]));
  const roundOf = new Map(running.map((t) => [t.id, t.currentRound]));
  for (const row of rows) {
    if (row.round !== roundOf.get(row.tournamentId)) continue;
    const bucket = isTeamKind(kindOf.get(row.tournamentId) ?? 'robot') ? opponentIds.team : opponentIds.robot;
    for (const id of [row.participant1Id, row.participant2Id]) if (id !== null) bucket.add(id);
  }
  const [robotNames, teamNames] = await Promise.all([
    opponentIds.robot.size > 0
      ? prisma.robot.findMany({ where: { id: { in: [...opponentIds.robot] } }, select: { id: true, name: true } })
      : Promise.resolve([] as Array<{ id: number; name: string }>),
    opponentIds.team.size > 0
      ? prisma.teamBattle.findMany({ where: { id: { in: [...opponentIds.team] } }, select: { id: true, teamName: true } })
      : Promise.resolve([] as Array<{ id: number; teamName: string }>),
  ]);
  const names = {
    robot: new Map(robotNames.map((r) => [r.id, r.name])),
    team: new Map(teamNames.map((t) => [t.id, t.teamName])),
  };

  const runningOut: RunningTournament[] = running.map((t) => {
    const kind = t.participantType as TournamentKind;
    const tournamentRows = rows.filter((r) => r.tournamentId === t.id);
    const entries: TournamentEntry[] = [];
    const notEntered: Array<{ id: number; name: string }> = [];
    for (const mine of mineByKind(kind)) {
      const ownRows = tournamentRows.filter((r) => r.participant1Id === mine.id || r.participant2Id === mine.id);
      if (ownRows.length === 0) {
        if (kind === 'robot') notEntered.push(mine);
        continue;
      }
      entries.push(entryState(mine.id, mine.name, ownRows, t.currentRound, isTeamKind(kind) ? names.team : names.robot));
    }
    // Still in first; order within each group stays by id.
    entries.sort((a, b) => Number(a.status === 'out') - Number(b.status === 'out'));
    return {
      id: t.id,
      name: t.name,
      participantType: kind,
      status: t.status as RunningTournament['status'],
      currentRound: t.currentRound,
      maxRounds: t.maxRounds,
      totalParticipants: t.totalParticipants,
      entries,
      notEntered,
    };
  });

  const completedOut: CompletedTournament[] = completed.map((t) => {
    const winner = winnerOf(t, winners);
    return {
      id: t.id,
      name: t.name,
      participantType: t.participantType as TournamentKind,
      totalParticipants: t.totalParticipants,
      completedAt: t.completedAt?.toISOString() ?? null,
      champion: winner
        ? {
            id: winner.id,
            name: winner.name,
            stable: winner.user ? { id: winner.user.id, name: winner.user.stableName || winner.user.username } : null,
          }
        : null,
    };
  }).sort((a, b) => (b.completedAt ?? '').localeCompare(a.completedAt ?? ''));

  return { running: runningOut, completed: completedOut };
}
