/**
 * /tournaments overview: the player's entries in each running tournament
 * (in with the next opponent, bye, out in round N, not entered) and the
 * season's champions, without sending whole brackets.
 */
const mockTournamentFindMany = jest.fn();
const mockRobotFindMany = jest.fn();
const mockTeamFindMany = jest.fn();
const mockMatchFindMany = jest.fn();
const mockLoadWinners = jest.fn();

jest.mock('../../../lib/prisma', () => ({
  __esModule: true,
  default: {
    tournament: { findMany: (...a: unknown[]) => mockTournamentFindMany(...a) },
    robot: { findMany: (...a: unknown[]) => mockRobotFindMany(...a) },
    teamBattle: { findMany: (...a: unknown[]) => mockTeamFindMany(...a) },
    scheduledTournamentMatch: { findMany: (...a: unknown[]) => mockMatchFindMany(...a) },
  },
}));
jest.mock('../tournamentQueryService', () => ({
  loadWinners: (...a: unknown[]) => mockLoadWinners(...a),
  winnerOf: (t: { winnerId: number | null; participantType: string }, w: { robots: Map<number, unknown>; teams: Map<number, unknown> }) =>
    t.winnerId === null ? null : (t.participantType === 'robot' ? w.robots : w.teams).get(t.winnerId) ?? null,
}));

import { entryState, getTournamentOverview } from '../tournamentOverviewService';

const USER = 7;
const tournament = (over: Record<string, unknown>) => ({
  id: 1, name: '1v1 Tournament #2', participantType: 'robot', status: 'active', currentRound: 2, maxRounds: 4,
  totalParticipants: 16, winnerId: null, completedAt: null, ...over,
});
const row = (over: Record<string, unknown>) => ({
  tournamentId: 1, round: 1, matchNumber: 1, status: 'completed', participant1Id: null, participant2Id: null, winnerId: null, isByeMatch: false, ...over,
});

beforeEach(() => {
  jest.clearAllMocks();
  mockLoadWinners.mockResolvedValue({ robots: new Map(), teams: new Map() });
  mockMatchFindMany.mockResolvedValue([]);
  mockTeamFindMany.mockImplementation(async (args: { where: { stableId?: number } }) => (args.where.stableId === USER ? [] : []));
});

describe('entryState', () => {
  const names = new Map([[20, 'Crusher']]);

  it('is out in the round it lost, also by forfeit or a cancelled match', () => {
    for (const status of ['completed', 'forfeit', 'cancelled']) {
      expect(entryState(10, 'Bolt', [row({ participant1Id: 10, participant2Id: 20, winnerId: 20, status })], 2, names))
        .toEqual({ id: 10, name: 'Bolt', status: 'out', nextOpponent: null, eliminatedInRound: 1 });
    }
  });

  it('is in with the current opponent after winning', () => {
    const rows = [row({ participant1Id: 10, participant2Id: 30, winnerId: 10 }), row({ round: 2, status: 'pending', participant1Id: 20, participant2Id: 10 })];
    expect(entryState(10, 'Bolt', rows, 2, names)).toMatchObject({ status: 'in', nextOpponent: 'Crusher' });
  });

  it('reports a bye this round, and an opponent not drawn yet', () => {
    expect(entryState(10, 'Bolt', [row({ round: 2, status: 'pending', participant1Id: 10, isByeMatch: true })], 2, names)).toMatchObject({ status: 'bye' });
    expect(entryState(10, 'Bolt', [row({ participant1Id: 10, participant2Id: 30, winnerId: 10 })], 2, names)).toMatchObject({ status: 'in', nextOpponent: null });
  });

  it('does not count a won bye as a loss', () => {
    expect(entryState(10, 'Bolt', [row({ participant1Id: 10, winnerId: 10, isByeMatch: true })], 2, names)).toMatchObject({ status: 'in' });
  });
});

describe('getTournamentOverview', () => {
  it("resolves the player's entries per kind, still-in first, and lists unentered robots", async () => {
    mockTournamentFindMany.mockResolvedValue([
      tournament({}),
      tournament({ id: 2, name: '2v2 Tournament #1', participantType: 'team_2v2', currentRound: 1 }),
    ]);
    mockRobotFindMany.mockImplementation(async (args: { where: { userId?: number; id?: { in: number[] } } }) => (
      args.where.userId === USER
        ? [{ id: 10, name: 'Bolt' }, { id: 11, name: 'Spark' }, { id: 12, name: 'Idle' }]
        : [{ id: 20, name: 'Crusher' }]
    ));
    mockTeamFindMany.mockImplementation(async (args: { where: { stableId?: number } }) => (
      args.where.stableId === USER ? [{ id: 10, teamName: 'Duo', teamSize: 2 }, { id: 40, teamName: 'Trio', teamSize: 3 }] : [{ id: 50, teamName: 'Rivals' }]
    ));
    mockMatchFindMany.mockResolvedValue([
      row({ participant1Id: 10, participant2Id: 30, winnerId: 10 }),
      row({ round: 2, status: 'pending', participant1Id: 10, participant2Id: 20 }),
      row({ matchNumber: 2, participant1Id: 11, participant2Id: 31, winnerId: 31 }),
      // Team 10 shares robot 10's id: only read for the 2v2 tournament.
      row({ tournamentId: 2, status: 'pending', participant1Id: 10, participant2Id: 50 }),
    ]);

    const overview = await getTournamentOverview(USER);

    expect(mockMatchFindMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ tournamentId: { in: [1, 2] } }),
    }));
    const [solo, duo] = overview.running;
    expect(solo.entries).toEqual([
      { id: 10, name: 'Bolt', status: 'in', nextOpponent: 'Crusher', eliminatedInRound: null },
      { id: 11, name: 'Spark', status: 'out', nextOpponent: null, eliminatedInRound: 1 },
    ]);
    expect(solo.notEntered).toEqual([{ id: 12, name: 'Idle' }]);
    expect(duo.entries).toEqual([{ id: 10, name: 'Duo', status: 'in', nextOpponent: 'Rivals', eliminatedInRound: null }]);
    expect(duo.notEntered).toEqual([]);
  });

  it('lists completed tournaments newest first with the champion and its stable', async () => {
    mockTournamentFindMany.mockResolvedValue([
      tournament({ id: 3, status: 'completed', winnerId: 20, completedAt: new Date('2026-11-20T10:30:00Z') }),
      tournament({ id: 4, status: 'completed', winnerId: null, completedAt: new Date('2026-11-25T10:30:00Z') }),
    ]);
    mockRobotFindMany.mockResolvedValue([]);
    mockLoadWinners.mockResolvedValue({
      robots: new Map([[20, { id: 20, name: 'Crusher', user: { id: 9, username: 'crush', stableName: null } }]]),
      teams: new Map(),
    });

    const overview = await getTournamentOverview(USER);

    expect(overview.running).toEqual([]);
    expect(overview.completed.map((t) => t.id)).toEqual([4, 3]);
    expect(overview.completed[0].champion).toBeNull();
    expect(overview.completed[1].champion).toEqual({ id: 20, name: 'Crusher', stable: { id: 9, name: 'crush' } });
    expect(mockMatchFindMany).not.toHaveBeenCalled();
  });
});
