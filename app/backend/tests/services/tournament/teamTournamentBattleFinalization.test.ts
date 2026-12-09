const mockBattleFindUnique = jest.fn();
const mockTeamBattleFindUnique = jest.fn();
const mockRobotFindMany = jest.fn();
const mockScheduledMatchFindMany = jest.fn();
const mockScheduledMatchUpdate = jest.fn();
const mockBattleParticipantUpdate = jest.fn();
const mockParticipantBuildFindMany = jest.fn();
const mockBattleUpdate = jest.fn();
const mockSimulateTeamBattle = jest.fn();
const mockAwardCreditsWithLedger = jest.fn();
const mockAwardStreamingRevenue = jest.fn();
const mockAwardPrestigeToUser = jest.fn();
const mockCheckAndAwardAchievements = jest.fn();
const mockDidRobotLosePreviousBattle = jest.fn();
const mockTuningAllocationFindMany = jest.fn();

jest.mock('../../../src/lib/prisma', () => ({
  __esModule: true,
  default: {
    battle: {
      findUnique: (...args: unknown[]) => mockBattleFindUnique(...args),
      update: (...args: unknown[]) => mockBattleUpdate(...args),
    },
    teamBattle: { findUnique: (...args: unknown[]) => mockTeamBattleFindUnique(...args) },
    robot: { findMany: (...args: unknown[]) => mockRobotFindMany(...args) },
    scheduledTournamentMatch: {
      findMany: (...args: unknown[]) => mockScheduledMatchFindMany(...args),
      update: (...args: unknown[]) => mockScheduledMatchUpdate(...args),
    },
    battleParticipant: { update: (...args: unknown[]) => mockBattleParticipantUpdate(...args) },
    battleParticipantBuild: { findMany: (...args: unknown[]) => mockParticipantBuildFindMany(...args) },
    tuningAllocation: { findMany: (...args: unknown[]) => mockTuningAllocationFindMany(...args) },
  },
}));

jest.mock('../../../src/config/logger', () => ({
  __esModule: true,
  default: { info: jest.fn(), warn: jest.fn(), error: jest.fn() },
}));

jest.mock('../../../src/services/team-battle/teamBattleEngine', () => ({
  simulateTeamBattle: (...args: unknown[]) => mockSimulateTeamBattle(...args),
}));

jest.mock('../../../src/services/battle/baseOrchestrator', () => ({
  getCurrentCycleNumber: jest.fn().mockResolvedValue(7),
}));

jest.mock('../../../src/services/battle/battlePostCombat', () => ({
  awardCreditsWithLedger: (...args: unknown[]) => mockAwardCreditsWithLedger(...args),
  awardStreamingRevenueForParticipant: (...args: unknown[]) => mockAwardStreamingRevenue(...args),
  awardPrestigeToUser: (...args: unknown[]) => mockAwardPrestigeToUser(...args),
  checkAndAwardAchievements: (...args: unknown[]) => mockCheckAndAwardAchievements(...args),
  didRobotLosePreviousBattle: (...args: unknown[]) => mockDidRobotLosePreviousBattle(...args),
  updateRobotCombatStats: jest.fn(),
}));

import type { ScheduledTournamentMatch, Tournament } from '../../../generated/prisma';
import { processTeamTournamentBattle } from '../../../src/services/tournament/teamTournamentBattleOrchestrator';

const team1Robots = [
  { id: 101, name: 'A', userId: 11110, elo: 1500, maxHP: 1000, currentHP: 800, mainWeaponId: 1, loadoutType: 'single', stance: 'balanced', yieldThreshold: 0 },
  { id: 102, name: 'B', userId: 11110, elo: 1490, maxHP: 1000, currentHP: 700, mainWeaponId: 2, loadoutType: 'dual_wield', stance: 'offensive', yieldThreshold: 15 },
];
const team2Robots = [
  { id: 201, name: 'C', userId: 11110, elo: 1480, maxHP: 1000, currentHP: 0, mainWeaponId: 3, loadoutType: 'single', stance: 'balanced', yieldThreshold: 0 },
  { id: 202, name: 'D', userId: 11110, elo: 1470, maxHP: 1000, currentHP: 0, mainWeaponId: 4, loadoutType: 'single', stance: 'balanced', yieldThreshold: 0 },
];

const persistedBattle = {
  id: 501,
  winnerId: 11,
  winningSide: 1,
  durationSeconds: 60,
  participants: [
    { battleId: 501, robotId: 101, team: 1, damageDealt: 600, finalHP: 800, yielded: false, eloBefore: 1500, eloAfter: 1516 },
    { battleId: 501, robotId: 102, team: 1, damageDealt: 500, finalHP: 700, yielded: false, eloBefore: 1490, eloAfter: 1506 },
    { battleId: 501, robotId: 201, team: 2, damageDealt: 250, finalHP: 0, yielded: false, eloBefore: 1480, eloAfter: 1464 },
    // Robot 202 left the fight by yielding with HP left.
    { battleId: 501, robotId: 202, team: 2, damageDealt: 300, finalHP: 80, yielded: true, eloBefore: 1470, eloAfter: 1454 },
  ],
};

describe('processTeamTournamentBattle persisted-battle finalization', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockTeamBattleFindUnique
      .mockResolvedValueOnce({ id: 11, stableId: 11110, teamName: 'First', members: team1Robots.map(robot => ({ robotId: robot.id })) })
      .mockResolvedValueOnce({ id: 12, stableId: 11110, teamName: 'Second', members: team2Robots.map(robot => ({ robotId: robot.id })) });
    mockRobotFindMany
      .mockResolvedValueOnce(team1Robots)
      .mockResolvedValueOnce(team2Robots);
    mockBattleFindUnique.mockResolvedValue(persistedBattle);
    mockScheduledMatchFindMany.mockResolvedValue([{ isByeMatch: false }]);
    mockAwardStreamingRevenue.mockResolvedValue({ totalRevenue: 500 });
    mockCheckAndAwardAchievements.mockResolvedValue([]);
    mockDidRobotLosePreviousBattle.mockResolvedValue(false);
    // Only robot 102 has tuning points allocated.
    mockTuningAllocationFindMany.mockResolvedValue([{ robotId: 102, combatPower: 5 }]);
    mockScheduledMatchUpdate.mockResolvedValue({});
    mockBattleParticipantUpdate.mockResolvedValue({});
    mockParticipantBuildFindMany.mockResolvedValue([]);
    mockBattleUpdate.mockResolvedValue({});
  });

  it('should finalize all four same-stable recipients without a second team simulation', async () => {
    const match = {
      id: 88,
      tournamentId: 9,
      participant1Id: 11,
      participant2Id: 12,
      battleId: 501,
      status: 'scheduled',
      isByeMatch: false,
    } as unknown as ScheduledTournamentMatch;
    const tournament = {
      id: 9,
      participantType: 'team_2v2',
      totalParticipants: 8,
      currentRound: 2,
      maxRounds: 3,
    } as unknown as Tournament;

    const result = await processTeamTournamentBattle(match, tournament);

    expect(mockSimulateTeamBattle).not.toHaveBeenCalled();
    expect(mockAwardCreditsWithLedger).toHaveBeenCalledTimes(4);
    expect(mockAwardCreditsWithLedger.mock.calls.map((call) => call[5])).toEqual([101, 102, 201, 202]);
    expect(mockCheckAndAwardAchievements).toHaveBeenCalledTimes(4);
    // Each robot's own yield, tuning, loadout and HP reach the triggers. These
    // were placeholders (yield 0, no tuning, 0% HP), which unlocked S8, C17,
    // C10 and C19 on every team tournament win.
    expect(mockCheckAndAwardAchievements.mock.calls).toEqual(expect.arrayContaining([
      [11110, 101, expect.objectContaining({
        won: true,
        finalHpPercent: 80,
        eloChange: 16,
        opponentElo: 2950,
        loadoutType: 'single',
        stance: 'balanced',
        yieldThreshold: 0,
        hasTuning: false,
        hasMainWeapon: true,
        // An opposing robot yielded (C14 "Do You Yield?")
        yielded: false,
        opponentYielded: true,
      })],
      [11110, 102, expect.objectContaining({
        won: true,
        finalHpPercent: 70,
        loadoutType: 'dual_wield',
        stance: 'offensive',
        yieldThreshold: 15,
        hasTuning: true,
      })],
      [11110, 201, expect.objectContaining({
        won: false,
        finalHpPercent: 0,
        yielded: false,
        opponentYielded: false,
      })],
      [11110, 202, expect.objectContaining({
        won: false,
        yielded: true,
        opponentYielded: false,
        // 202 yielded with HP left: its team is not all still standing (L41)
        teamAllSurvived: false,
      })],
    ]));
    expect(mockScheduledMatchUpdate).toHaveBeenCalledWith({
      where: { id: 88 },
      data: {
        winnerId: 11,
        battleId: 501,
        status: 'completed',
        completedAt: expect.any(Date),
      },
    });
    expect(result).toMatchObject({ battleId: 501, winnerId: 11 });
  });

  // Season 2 (#527): owner pools are round solo amount × teamSize × 0.75, rounded
  // once and split with deterministic remainders; nothing multiplies by teamSize
  // again (the pre-Spec #49 N² payment).
  describe('team credit pools (#527)', () => {
    const match = {
      id: 89,
      tournamentId: 10,
      participant1Id: 11,
      participant2Id: 12,
      battleId: 501,
      status: 'scheduled',
      isByeMatch: false,
    } as unknown as ScheduledTournamentMatch;
    // 10 participants → size multiplier 1; round 1 of 3 → 20,000 / 3 = 6,666.67
    // → win reward 6,667; participation round(6,667 × 0.3) = 2,000.
    const tournament = {
      id: 10,
      participantType: 'team_2v2',
      totalParticipants: 10,
      currentRound: 1,
      maxRounds: 3,
    } as unknown as Tournament;

    const creditCalls = (): Array<{ robotId: unknown; amount: unknown; outcome: unknown }> =>
      mockAwardCreditsWithLedger.mock.calls.map((call) => ({
        robotId: call[5],
        amount: call[1],
        outcome: (call[7] as { outcome: string }).outcome,
      }));

    it('pays round(6,667 × 2 × 0.75) = 10,001 to the winner and 2,000 × 1.5 = 3,000 to the loser, split exactly', async () => {
      await processTeamTournamentBattle(match, tournament);

      // 10,000.5 rounds once to 10,001; the odd credit goes to the first robot.
      expect(creditCalls()).toEqual([
        { robotId: 101, amount: 5001, outcome: 'win' },
        { robotId: 102, amount: 5000, outcome: 'win' },
        { robotId: 201, amount: 1500, outcome: 'loss' },
        { robotId: 202, amount: 1500, outcome: 'loss' },
      ]);
      expect(mockBattleUpdate).toHaveBeenCalledWith({
        where: { id: 501 },
        data: { winnerReward: 10001, loserReward: 3000 },
      });
      // Not the N² payment (6,667 × 2² = 26,668) and not the pre-#527 pool (13,334).
      const winnerTotal = creditCalls().filter((c) => c.outcome === 'win').reduce((s, c) => s + (c.amount as number), 0);
      expect(winnerTotal).toBe(10001);
      expect(winnerTotal).not.toBe(26668);
      expect(winnerTotal).not.toBe(13334);
    });

    it('a retry of the same persisted battle issues identical, idempotently keyed awards', async () => {
      await processTeamTournamentBattle(match, tournament);
      const first = mockAwardCreditsWithLedger.mock.calls.map((call) => [...call]);

      jest.clearAllMocks();
      mockTeamBattleFindUnique
        .mockResolvedValueOnce({ id: 11, stableId: 11110, teamName: 'First', members: team1Robots.map(robot => ({ robotId: robot.id })) })
        .mockResolvedValueOnce({ id: 12, stableId: 11110, teamName: 'Second', members: team2Robots.map(robot => ({ robotId: robot.id })) });
      mockRobotFindMany.mockResolvedValueOnce(team1Robots).mockResolvedValueOnce(team2Robots);
      mockBattleFindUnique.mockResolvedValue(persistedBattle);
      mockScheduledMatchFindMany.mockResolvedValue([{ isByeMatch: false }]);
      mockAwardStreamingRevenue.mockResolvedValue({ totalRevenue: 500 });
      mockCheckAndAwardAchievements.mockResolvedValue([]);
      mockDidRobotLosePreviousBattle.mockResolvedValue(false);

      await processTeamTournamentBattle(match, tournament);
      const second = mockAwardCreditsWithLedger.mock.calls.map((call) => [...call]);

      // Same battle, same robot, same amount and metadata: the ledger writer's
      // battle/robot event identity turns the retry into a no-op, never a second
      // or rescaled payment.
      expect(second).toEqual(first);
      expect(second.map((call) => call[1])).toEqual([5001, 5000, 1500, 1500]);
    });
  });
});
