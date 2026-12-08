/**
 * Unit tests for teamBattleOrchestrator.ts and teamBattleAdapter.ts
 *
 * Tests the full execution flow (fetch → simulate → persist → reward → audit),
 * single-match failure handling, transaction rollback on reward failure,
 * audit log emission per robot, adapter promotion/demotion logic, and
 * league history recording.
 *
 * _Requirements: R1.4, R1.5, R7.10, R7.11, R8.2–R8.8, R10.4, R10.5_
 */

// ── Mocks ────────────────────────────────────────────────────────────────────

const mockTransaction = jest.fn();
const mockPrisma = {
  scheduledTeamBattleMatch: {
    findMany: jest.fn(),
    update: jest.fn(),
  },
  scheduledMatch: {
    findMany: jest.fn(),
    update: jest.fn(),
    updateMany: jest.fn().mockResolvedValue({ count: 1 }),
  },
  robot: {
    findMany: jest.fn(),
    findUnique: jest.fn(),
    update: jest.fn(),
  },
  battle: {
    create: jest.fn(),
    update: jest.fn().mockResolvedValue({}),
  },
  battleParticipant: {
    createMany: jest.fn(),
    updateMany: jest.fn(),
  },
  teamBattle: {
    findUnique: jest.fn(),
    findMany: jest.fn(),
    update: jest.fn(),
    count: jest.fn(),
    groupBy: jest.fn(),
  },
  standing: {
    findMany: jest.fn(),
    count: jest.fn(),
    updateMany: jest.fn(),
    update: jest.fn(),
    groupBy: jest.fn(),
  },
  scheduledMatchParticipant: {
    findMany: jest.fn().mockResolvedValue([]),
  },
  battleSummary: {
    create: jest.fn().mockResolvedValue({}),
  },
  $transaction: mockTransaction,
  $executeRaw: jest.fn(),
};

jest.mock('../../../src/lib/prisma', () => ({
  __esModule: true,
  default: mockPrisma,
}));

jest.mock('../../../src/config/logger', () => ({
  __esModule: true,
  default: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
}));

const mockSimulateTeamBattle = jest.fn();
jest.mock('../../../src/services/team-battle/teamBattleEngine', () => ({
  __esModule: true,
  simulateTeamBattle: (...args: unknown[]) => mockSimulateTeamBattle(...args),
}));

const mockCalculateTeamBattleReward = jest.fn();
const mockDistributeTeamCredits = jest.fn();
const mockCalculateTeamBattleFame = jest.fn();
const mockCalculateTeamBattlePrestige = jest.fn();
const mockCalculateTeamBattleELOChanges = jest.fn();
const mockCalculateTeamBattleLPDelta = jest.fn();
const mockGetByeTeamELO = jest.fn();

// Spec #49: a bye leaves the fought path entirely and is resolved by the
// Bye_Reward_Module, so the orchestrator's bye branch is asserted by what it
// delegates to rather than by what it simulates.
const mockResolveByeEvent = jest.fn();
jest.mock('../../../src/services/battle/byeResolutionService', () => ({
  __esModule: true,
  resolveByeEvent: (...args: unknown[]) => mockResolveByeEvent(...args),
  BYE_BATTLE_DURATION_SECONDS: 15,
}));

const mockResolveForfeitEvent = jest.fn();
jest.mock('../../../src/services/battle/forfeitResolutionService', () => ({
  __esModule: true,
  resolveForfeitEvent: (...args: unknown[]) => mockResolveForfeitEvent(...args),
}));
jest.mock('../../../src/services/team-battle/teamBattleRewardService', () => ({
  __esModule: true,
  calculateTeamBattleReward: (...args: unknown[]) => mockCalculateTeamBattleReward(...args),
  distributeTeamCredits: (...args: unknown[]) => mockDistributeTeamCredits(...args),
  calculateTeamBattleFame: (...args: unknown[]) => mockCalculateTeamBattleFame(...args),
  calculateTeamBattlePrestige: (...args: unknown[]) => mockCalculateTeamBattlePrestige(...args),
  calculateTeamBattleELOChanges: (...args: unknown[]) => mockCalculateTeamBattleELOChanges(...args),
  calculateTeamBattleLPDelta: (...args: unknown[]) => mockCalculateTeamBattleLPDelta(...args),
  getByeTeamELO: (...args: unknown[]) => mockGetByeTeamELO(...args),
}));

const mockLogBattleAuditEvent = jest.fn();
const mockAwardCreditsWithLedger = jest.fn();
const mockAwardPrestigeToUser = jest.fn();
const mockAwardStreamingRevenueForParticipant = jest.fn();
const mockCheckAndAwardAchievements = jest.fn();
const mockDidRobotLosePreviousBattle = jest.fn();
const mockUpdateRobotCombatStats = jest.fn();

jest.mock('../../../src/services/battle/battlePostCombat', () => ({
  __esModule: true,
  logBattleAuditEvent: (...args: unknown[]) => mockLogBattleAuditEvent(...args),
  awardCreditsWithLedger: (...args: unknown[]) => mockAwardCreditsWithLedger(...args),
  awardPrestigeToUser: (...args: unknown[]) => mockAwardPrestigeToUser(...args),
  awardStreamingRevenueForParticipant: (...args: unknown[]) => mockAwardStreamingRevenueForParticipant(...args),
  checkAndAwardAchievements: (...args: unknown[]) => mockCheckAndAwardAchievements(...args),
  didRobotLosePreviousBattle: (...args: unknown[]) => mockDidRobotLosePreviousBattle(...args),
  updateRobotCombatStats: (...args: unknown[]) => mockUpdateRobotCombatStats(...args),
}));

const mockGetCurrentCycleNumber = jest.fn();
jest.mock('../../../src/services/battle/baseOrchestrator', () => ({
  __esModule: true,
  getCurrentCycleNumber: () => mockGetCurrentCycleNumber(),
}));

jest.mock('../../../src/utils/robotCalculations', () => ({
  __esModule: true,
  prepareRobotForCombat: jest.fn(),
}));

jest.mock('../../../src/services/battle/battleSummaryComputer', () => ({
  __esModule: true,
  computeBattleSummary: jest.fn().mockReturnValue(null),
}));

jest.mock('../../../src/services/tuning-pool', () => ({
  __esModule: true,
  getTuningBonusesBatch: jest.fn().mockResolvedValue(new Map()),
}));

// Mock standingsService for LP/streak updates (Spec #40 — unified standings)
const mockRecordBattleResult = jest.fn().mockResolvedValue(undefined);
jest.mock('../../../src/services/standings/standingsService', () => ({
  __esModule: true,
  default: {
    recordBattleResult: (...args: unknown[]) => mockRecordBattleResult(...args),
  },
}));

// Mock leagueEngine for adapter tests
const mockRebalanceAllTiers = jest.fn();

jest.mock('../../../src/services/league/leagueEngine', () => ({
  __esModule: true,
  rebalanceAllTiers: (...args: unknown[]) => mockRebalanceAllTiers(...args),
}));

jest.mock('../../../src/services/league/leaguePromotionThresholds', () => ({
  __esModule: true,
  getMinLPForPromotion: jest.fn().mockReturnValue(50),
}));

jest.mock('../../../src/services/league/leagueHistoryService', () => ({
  __esModule: true,
  recordTierChange: jest.fn().mockResolvedValue(undefined),
  getCurrentCycleNumber: jest.fn().mockResolvedValue(1),
}));

// ── Import under test ────────────────────────────────────────────────────────

import { executeScheduledTeamBattles } from '../../../src/services/team-battle/teamBattleOrchestrator';
import {
  teamBattle2v2Adapter,
  TEAM_BATTLE_LEAGUE_CONFIG,
  TEAM_BATTLE_LEAGUE_TIERS,
  rebalanceTeamBattleLeagues,
} from '../../../src/services/team-battle/teamBattleAdapter';
import { TeamBattleResult } from '../../../src/types/teamBattleLogTypes';
import { prepareRobotForCombat } from '../../../src/utils/robotCalculations';
import { getTuningBonusesBatch } from '../../../src/services/tuning-pool';
import logger from '../../../src/config/logger';

// ── Helpers ──────────────────────────────────────────────────────────────────

function makeRobotWithWeapons(id: number, elo: number = 1000) {
  // Armed by default: a robot without a main weapon forfeits its team at battle time.
  return {
    id,
    userId: 100,
    name: `Robot ${id}`,
    elo,
    loadoutType: 'single',
    mainWeapon: { id: id * 1000, weapon: { id: 1, name: 'Test Blade', handsRequired: 'one' } },
    offhandWeapon: null,
    mainWeaponId: id * 1000,
    offhandWeaponId: null,
    currentHP: 100,
    maxHP: 100,
    currentShield: 20,
    maxShield: 20,
  };
}

function makeScheduledMatch(
  id: number,
  teamSize: 2 | 3 = 2,
  opts: { isBye?: boolean; team1Id?: number; team2Id?: number | null } = {},
) {
  const team1Id = opts.team1Id ?? 1;
  const team2Id = opts.isBye ? null : (opts.team2Id ?? 2);
  const memberCount = teamSize;

  const team1Members = Array.from({ length: memberCount }, (_, i) => ({
    id: team1Id * 100 + i,
    teamId: team1Id,
    robotId: team1Id * 10 + i,
    slotIndex: i,
    robot: makeRobotWithWeapons(team1Id * 10 + i, 1000),
  }));

  const team2Members = team2Id
    ? Array.from({ length: memberCount }, (_, i) => ({
        id: team2Id * 100 + i,
        teamId: team2Id,
        robotId: team2Id * 10 + i,
        slotIndex: i,
        robot: makeRobotWithWeapons(team2Id * 10 + i, 1000),
      }))
    : [];

  return {
    id,
    team1Id,
    team2Id,
    teamSize,
    teamBattleLeague: 'bronze',
    teamBattleLeagueId: 'bronze_1',
    scheduledFor: new Date('2024-06-15T09:00:00Z'),
    status: 'scheduled',
    cancelReason: null,
    team1: {
      id: team1Id,
      stableId: 100,
      teamSize,
      teamName: `Team ${team1Id}`,
      members: team1Members,
      stable: { id: 100 },
    },
    team2: team2Id
      ? {
          id: team2Id,
          stableId: 200,
          teamSize,
          teamName: `Team ${team2Id}`,
          members: team2Members,
          stable: { id: 200 },
        }
      : null,
  };
}

function makeBattleResult(teamSize: 2 | 3, winningSide: 1 | 2 | null = 1): TeamBattleResult {
  const participants = [];
  for (let i = 0; i < teamSize; i++) {
    participants.push({
      robotId: 10 + i,
      team: 1 as const,
      damageDealt: 50 + i * 10,
      damageTaken: 30 + i * 5,
      finalHP: winningSide === 1 ? 40 : 0,
      survivalSeconds: 120,
    });
  }
  for (let i = 0; i < teamSize; i++) {
    participants.push({
      robotId: 20 + i,
      team: 2 as const,
      damageDealt: 30 + i * 5,
      damageTaken: 50 + i * 10,
      finalHP: winningSide === 2 ? 40 : 0,
      survivalSeconds: winningSide === 2 ? 120 : 80,
    });
  }

  return {
    winningSide,
    winnerRobotId: winningSide === 1 ? 10 : winningSide === 2 ? 20 : null,
    isDraw: winningSide === null,
    isByeMatch: false,
    durationSeconds: 120.5,
    participants,
    battleLog: [],
    focusFireEvents: [],
    focusFireMetrics: { team1: 2, team2: 1 },
    allySupportMetrics: { team1: 5, team2: 3 },
    formationDefenceMetrics: { team1: 3, team2: 2 },
    detailedCombatEvents: [],
    arenaRadius: 20,
    startingPositions: {},
    endingPositions: {},
  };
}

function setupDefaultMocks(teamSize: 2 | 3 = 2) {
  mockGetCurrentCycleNumber.mockResolvedValue(42);
  mockSimulateTeamBattle.mockReturnValue(makeBattleResult(teamSize));
  mockCalculateTeamBattleReward.mockReturnValue(18000);
  mockDistributeTeamCredits.mockImplementation((_reward, participants) =>
    participants.map((p: { robotId: number }) => ({ robotId: p.robotId, credits: 9000 })),
  );
  mockCalculateTeamBattleFame.mockReturnValue(5);
  mockCalculateTeamBattlePrestige.mockReturnValue(10);
  mockCalculateTeamBattleELOChanges.mockReturnValue({ team1Change: 16, team2Change: -16 });
  mockCalculateTeamBattleLPDelta.mockReturnValue(3);
  mockGetByeTeamELO.mockReturnValue(2000);
  mockResolveByeEvent.mockResolvedValue({
    battleId: 99,
    creditsPaid: 3000,
    alreadyResolved: false,
  });
  mockResolveForfeitEvent.mockResolvedValue({
    battleId: 77,
    creditsPaid: 3000,
    outcome: 'forfeit_win',
    alreadyResolved: false,
  });
  mockLogBattleAuditEvent.mockResolvedValue(undefined);
  mockAwardCreditsWithLedger.mockResolvedValue(undefined);
  mockAwardPrestigeToUser.mockResolvedValue(undefined);
  mockAwardStreamingRevenueForParticipant.mockResolvedValue(undefined);
  mockCheckAndAwardAchievements.mockResolvedValue(undefined);
  mockDidRobotLosePreviousBattle.mockResolvedValue(false);
  mockUpdateRobotCombatStats.mockResolvedValue(undefined);

  // Mock robot findMany for loadTeamRobotsWithWeapons
  mockPrisma.robot.findMany.mockImplementation(({ where }: { where: { id: { in: number[] } } }) => {
    const ids: number[] = where.id.in;
    return Promise.resolve(ids.map(id => makeRobotWithWeapons(id)));
  });

  // Mock teamBattle.findUnique for unified orchestrator team loading
  mockPrisma.teamBattle.findUnique.mockImplementation(({ where }: { where: { id: number } }) => {
    const teamId = where.id;
    const memberCount = teamSize;
    return Promise.resolve({
      id: teamId,
      stableId: teamId * 100,
      teamSize,
      teamName: `Team ${teamId}`,
      members: Array.from({ length: memberCount }, (_, i) => ({
        id: teamId * 100 + i,
        teamId,
        robotId: teamId * 10 + i,
        slotIndex: i,
        robot: makeRobotWithWeapons(teamId * 10 + i, 1000),
      })),
      stable: { id: teamId * 100, stableName: `Stable ${teamId}` },
    });
  });
}

/**
 * Helper: set up scheduledMatch.findMany mock from old-style match data.
 * Converts makeScheduledMatch output to the unified format the orchestrator now expects.
 */
function mockUnifiedScheduledMatches(matches: ReturnType<typeof makeScheduledMatch>[], teamSize: 2 | 3 = 2) {
  const unified = matches.map(m => ({
    id: m.id,
    matchType: teamSize === 2 ? 'league_2v2' : 'league_3v3',
    status: 'scheduled',
    scheduledFor: m.scheduledFor,
    leagueType: m.teamBattleLeague,
    leagueInstanceId: m.teamBattleLeagueId,
    cancelReason: null,
    createdAt: m.scheduledFor,
    battleId: null,
    participants: [
      { id: 1, participantType: 'team', participantId: m.team1Id, slot: 1 },
      ...(m.team2Id ? [{ id: 2, participantType: 'team', participantId: m.team2Id, slot: 2 }] : []),
    ],
  }));
  mockPrisma.scheduledMatch.findMany.mockResolvedValue(unified);
}

// ── Tests: Orchestrator ──────────────────────────────────────────────────────

describe('teamBattleOrchestrator', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    setupDefaultMocks();
  });

  describe('executeScheduledTeamBattles — full execution flow', () => {
    it('should fetch scheduled matches, simulate, persist, reward, and audit (R1.4)', async () => {
      const match = makeScheduledMatch(1, 2);
      mockUnifiedScheduledMatches([match]);

      // Transaction mock: execute the callback and return a battle record
      mockTransaction.mockImplementation(async (cb: (...args: unknown[]) => unknown) => {
        const tx = {
          $executeRaw: jest.fn().mockResolvedValue(0),
          cycleMetadata: {
            findUnique: jest.fn().mockResolvedValue({ totalCycles: 41, featureFlags: {} }),
          },
          season: { findFirst: jest.fn().mockResolvedValue(null) },
          battle: { create: jest.fn().mockResolvedValue({ id: 99 }), update: jest.fn() },
          battleParticipant: { createMany: jest.fn(), updateMany: jest.fn() },
          robot: { update: jest.fn() },
          scheduledMatch: { update: jest.fn() },
        };
        return cb(tx);
      });

      const result = await executeScheduledTeamBattles(2);

      expect(result.matchesCompleted).toBe(1);
      expect(result.matchesCancelled).toBe(0);
      expect(result.results).toHaveLength(1);
      expect(result.results[0].status).toBe('completed');
      expect(result.results[0].battleId).toBe(99);
      expect(mockTransaction).toHaveBeenCalledWith(
        expect.any(Function),
        { timeout: 30_000 },
      );

      // Verify simulation was called
      expect(mockSimulateTeamBattle).toHaveBeenCalledTimes(1);

      // Verify reward calculation was called
      expect(mockCalculateTeamBattleReward).toHaveBeenCalled();

      // Verify audit logs emitted per robot (2 robots per team × 2 teams = 4)
      expect(mockLogBattleAuditEvent).toHaveBeenCalledTimes(4);
    });

    // #517: each team member is prepared exactly once, with its own tuning, before simulation.
    it('should prepare every robot exactly once with its tuning before simulating', async () => {
      const match = makeScheduledMatch(1, 2);
      mockUnifiedScheduledMatches([match]);
      (getTuningBonusesBatch as jest.Mock).mockResolvedValueOnce(new Map([[21, { shieldCapacity: 3 }]]));
      mockTransaction.mockImplementation(async (cb: (...args: unknown[]) => unknown) => cb({
        $executeRaw: jest.fn().mockResolvedValue(0),
        cycleMetadata: { findUnique: jest.fn().mockResolvedValue({ totalCycles: 41, featureFlags: {} }) },
        season: { findFirst: jest.fn().mockResolvedValue(null) },
        battle: { create: jest.fn().mockResolvedValue({ id: 99 }), update: jest.fn() },
        battleParticipant: { createMany: jest.fn(), updateMany: jest.fn() },
        robot: { update: jest.fn() },
        scheduledMatch: { update: jest.fn() },
      }));

      await executeScheduledTeamBattles(2);

      const prepareMock = prepareRobotForCombat as jest.Mock;
      const preparedIds = prepareMock.mock.calls.map(([robot]) => (robot as { id: number }).id).sort();
      expect(preparedIds).toEqual([10, 11, 20, 21]);
      expect(prepareMock).toHaveBeenCalledWith(expect.objectContaining({ id: 21 }), { shieldCapacity: 3 });
      expect(prepareMock).toHaveBeenCalledWith(expect.objectContaining({ id: 10 }), {});
      expect(Math.max(...prepareMock.mock.invocationCallOrder))
        .toBeLessThan(mockSimulateTeamBattle.mock.invocationCallOrder[0]);
    });

    it('should set battleType to league_2v2 for 2v2 matches', async () => {
      const match = makeScheduledMatch(1, 2);
      mockUnifiedScheduledMatches([match]);

      let createdBattleData: { battleType?: string } | null = null;
      mockTransaction.mockImplementation(async (cb: (...args: unknown[]) => unknown) => {
        const tx = {
          $executeRaw: jest.fn().mockResolvedValue(0),
          cycleMetadata: {
            findUnique: jest.fn().mockResolvedValue({ totalCycles: 41, featureFlags: {} }),
          },
          season: { findFirst: jest.fn().mockResolvedValue(null) },
          battle: {
            create: jest.fn().mockImplementation(({ data }) => {
              createdBattleData = data;
              return { id: 99 };
            }),
            update: jest.fn(),
          },
          battleParticipant: { createMany: jest.fn(), updateMany: jest.fn() },
          robot: { update: jest.fn() },
          scheduledMatch: { update: jest.fn() },
        };
        return cb(tx);
      });

      await executeScheduledTeamBattles(2);

      expect(createdBattleData!.battleType).toBe('league_2v2');
    });

    // #453: winningSide used to be written by a post-create update whose errors
    // were swallowed. It must be part of the create inside the transaction.
    it.each([
      [1, 1],
      [2, 2],
      [null, null],
    ] as const)(
      'should write winningSide=%p atomically with the battle row (simulated side %p)',
      async (simulatedSide, expectedSide) => {
        mockSimulateTeamBattle.mockReturnValue(makeBattleResult(2, simulatedSide));
        const match = makeScheduledMatch(1, 2);
        mockUnifiedScheduledMatches([match]);

        let createdBattleData: { winningSide?: number | null } | null = null;
        mockTransaction.mockImplementation(async (cb: (...args: unknown[]) => unknown) => {
          const tx = {
            $executeRaw: jest.fn().mockResolvedValue(0),
            cycleMetadata: {
              findUnique: jest.fn().mockResolvedValue({ totalCycles: 41, featureFlags: {} }),
            },
            season: { findFirst: jest.fn().mockResolvedValue(null) },
            battle: {
              create: jest.fn().mockImplementation(({ data }) => {
                createdBattleData = data;
                return { id: 99 };
              }),
              update: jest.fn(),
            },
            battleParticipant: { createMany: jest.fn(), updateMany: jest.fn() },
            robot: { update: jest.fn() },
            scheduledMatch: { update: jest.fn() },
          };
          return cb(tx);
        });

        await executeScheduledTeamBattles(2);

        expect(createdBattleData).not.toBeNull();
        expect(createdBattleData!.winningSide).toBe(expectedSide);
        const postCreateWinningSideWrites = mockPrisma.battle.update.mock.calls.filter(
          ([args]: [{ data?: Record<string, unknown> }]) => args?.data && 'winningSide' in args.data,
        );
        expect(postCreateWinningSideWrites).toHaveLength(0);
      },
    );

    it('should set battleType to league_3v3 for 3v3 matches', async () => {
      setupDefaultMocks(3);
      const match = makeScheduledMatch(1, 3);
      mockUnifiedScheduledMatches([match]);

      let createdBattleData: { battleType?: string } | null = null;
      mockTransaction.mockImplementation(async (cb: (...args: unknown[]) => unknown) => {
        const tx = {
          $executeRaw: jest.fn().mockResolvedValue(0),
          cycleMetadata: {
            findUnique: jest.fn().mockResolvedValue({ totalCycles: 41, featureFlags: {} }),
          },
          season: { findFirst: jest.fn().mockResolvedValue(null) },
          battle: {
            create: jest.fn().mockImplementation(({ data }) => {
              createdBattleData = data;
              return { id: 99 };
            }),
            update: jest.fn(),
          },
          battleParticipant: { createMany: jest.fn(), updateMany: jest.fn() },
          robot: { update: jest.fn() },
          scheduledMatch: { update: jest.fn() },
        };
        return cb(tx);
      });

      await executeScheduledTeamBattles(3);

      expect(createdBattleData!.battleType).toBe('league_3v3');
    });

    it('should persist exactly 2N BattleParticipant rows (R1.5)', async () => {
      const match = makeScheduledMatch(1, 2);
      mockUnifiedScheduledMatches([match]);

      let participantData: { team: number }[] = [];
      mockTransaction.mockImplementation(async (cb: (...args: unknown[]) => unknown) => {
        const tx = {
          $executeRaw: jest.fn().mockResolvedValue(0),
          cycleMetadata: {
            findUnique: jest.fn().mockResolvedValue({ totalCycles: 41, featureFlags: {} }),
          },
          season: { findFirst: jest.fn().mockResolvedValue(null) },
          battle: { create: jest.fn().mockResolvedValue({ id: 99 }), update: jest.fn() },
          battleParticipant: {
            createMany: jest.fn().mockImplementation(({ data }) => {
              participantData = data;
            }),
            updateMany: jest.fn(),
          },
          robot: { update: jest.fn() },
          scheduledMatch: { update: jest.fn() },
        };
        return cb(tx);
      });

      await executeScheduledTeamBattles(2);

      // 2v2 = 4 participants (2 per team)
      expect(participantData).toHaveLength(4);
      const team1Participants = participantData.filter((p) => p.team === 1);
      const team2Participants = participantData.filter((p) => p.team === 2);
      expect(team1Participants).toHaveLength(2);
      expect(team2Participants).toHaveLength(2);
    });

    it('records a yield on the participant row, the audit event and the achievement context', async () => {
      const match = makeScheduledMatch(1, 2);
      mockUnifiedScheduledMatches([match]);
      // Team 2 loses: robot 20 yields with HP left, robot 21 is destroyed.
      const result = makeBattleResult(2, 1);
      result.participants = result.participants.map((p) =>
        p.robotId === 20 ? { ...p, finalHP: 8, yielded: true } : { ...p, yielded: false });
      mockSimulateTeamBattle.mockReturnValue(result);

      let participantData: { robotId: number; yielded: boolean; destroyed: boolean }[] = [];
      mockTransaction.mockImplementation(async (cb: (...args: unknown[]) => unknown) => cb({
        $executeRaw: jest.fn().mockResolvedValue(0),
        cycleMetadata: { findUnique: jest.fn().mockResolvedValue({ totalCycles: 41, featureFlags: {} }) },
        season: { findFirst: jest.fn().mockResolvedValue(null) },
        battle: { create: jest.fn().mockResolvedValue({ id: 99 }), update: jest.fn() },
        battleParticipant: {
          createMany: jest.fn().mockImplementation(({ data }) => { participantData = data; }),
          updateMany: jest.fn(),
        },
        robot: { update: jest.fn() },
        scheduledMatch: { update: jest.fn() },
      }));

      await executeScheduledTeamBattles(2);

      const row = (id: number) => participantData.find((p) => p.robotId === id);
      expect(row(20)).toMatchObject({ yielded: true, destroyed: false });
      expect(row(21)).toMatchObject({ yielded: false, destroyed: true });
      expect(row(10)).toMatchObject({ yielded: false, destroyed: false });

      const audit = (id: number) => mockLogBattleAuditEvent.mock.calls
        .map((call) => call[0] as { robotId: number; yielded: boolean })
        .find((p) => p.robotId === id);
      expect(audit(20)?.yielded).toBe(true);
      expect(audit(21)?.yielded).toBe(false);

      const context = (id: number) => mockCheckAndAwardAchievements.mock.calls
        .find((call) => call[1] === id)?.[2] as { yielded: boolean; opponentYielded: boolean } | undefined;
      expect(context(20)).toMatchObject({ yielded: true, opponentYielded: false });
      // The winners forced a yield (C14 "Do You Yield?")
      expect(context(10)).toMatchObject({ yielded: false, opponentYielded: true });
    });

    it('a winning team with a yielded robot is not "all still standing" (L41)', async () => {
      mockUnifiedScheduledMatches([makeScheduledMatch(1, 2)]);
      const result = makeBattleResult(2, 1);
      result.participants = result.participants.map((p) =>
        p.robotId === 11 ? { ...p, yielded: true } : { ...p, yielded: false });
      mockSimulateTeamBattle.mockReturnValue(result);

      await executeScheduledTeamBattles(2);

      const context = (id: number) => mockCheckAndAwardAchievements.mock.calls
        .find((call) => call[1] === id)?.[2] as { teamAllSurvived: boolean } | undefined;
      expect(context(10)?.teamAllSurvived).toBe(false);
      expect(context(11)?.teamAllSurvived).toBe(false);
    });

    it('should return empty results when no scheduled matches exist', async () => {
      mockUnifiedScheduledMatches([]);

      const result = await executeScheduledTeamBattles(2);

      expect(result.matchesCompleted).toBe(0);
      expect(result.matchesCancelled).toBe(0);
      expect(result.results).toHaveLength(0);
    });
  });

  describe('single-match failure handling (R10.5)', () => {
    it('should mark failed match as cancelled and continue remaining', async () => {
      const match1 = makeScheduledMatch(1, 2);
      const match2 = makeScheduledMatch(2, 2, { team1Id: 3, team2Id: 4 });
      mockUnifiedScheduledMatches([match1, match2]);

      let callCount = 0;
      mockTransaction.mockImplementation(async (cb: (...args: unknown[]) => unknown) => {
        callCount++;
        if (callCount === 1) {
          throw new Error('Simulation failed for match 1');
        }
        const tx = {
          $executeRaw: jest.fn().mockResolvedValue(0),
          cycleMetadata: {
            findUnique: jest.fn().mockResolvedValue({ totalCycles: 41, featureFlags: {} }),
          },
          season: { findFirst: jest.fn().mockResolvedValue(null) },
          battle: { create: jest.fn().mockResolvedValue({ id: 100 }), update: jest.fn() },
          battleParticipant: { createMany: jest.fn(), updateMany: jest.fn() },
          robot: { update: jest.fn() },
          scheduledMatch: { update: jest.fn() },
        };
        return cb(tx);
      });

      mockPrisma.scheduledMatch.update.mockResolvedValue({});

      const result = await executeScheduledTeamBattles(2);

      expect(result.matchesCompleted).toBe(1);
      expect(result.matchesCancelled).toBe(1);
      expect(result.results[0].status).toBe('cancelled');
      expect(result.results[0].error).toContain('Simulation failed');
      expect(result.results[1].status).toBe('completed');

      // Verify the failed match was cancelled through the shared failure
      // policy's conditional write (only a still-queued row is cancelled)
      expect(mockPrisma.scheduledMatch.updateMany).toHaveBeenCalledWith({
        where: { id: 1, status: { in: ['scheduled', 'error'] } },
        data: {
          status: 'cancelled',
          cancelReason: expect.stringContaining('Simulation failed'),
        },
      });
    });

    it('should handle all matches failing gracefully', async () => {
      const match1 = makeScheduledMatch(1, 2);
      const match2 = makeScheduledMatch(2, 2, { team1Id: 3, team2Id: 4 });
      mockUnifiedScheduledMatches([match1, match2]);

      mockTransaction.mockRejectedValue(new Error('DB connection lost'));
      mockPrisma.scheduledMatch.update.mockResolvedValue({});

      const result = await executeScheduledTeamBattles(2);

      expect(result.matchesCompleted).toBe(0);
      expect(result.matchesCancelled).toBe(2);
    });
  });

  describe('transaction rollback on reward failure (R7.11)', () => {
    it('should rollback entire transaction when reward distribution fails', async () => {
      const match = makeScheduledMatch(1, 2);
      mockUnifiedScheduledMatches([match]);

      // Transaction throws (simulating rollback)
      mockTransaction.mockRejectedValue(new Error('Credit distribution failed'));
      mockPrisma.scheduledMatch.update.mockResolvedValue({});

      const result = await executeScheduledTeamBattles(2);

      expect(result.matchesCompleted).toBe(0);
      expect(result.matchesCancelled).toBe(1);
      expect(result.results[0].error).toContain('Credit distribution failed');
    });

    it('should not emit audit logs when transaction rolls back', async () => {
      const match = makeScheduledMatch(1, 2);
      mockUnifiedScheduledMatches([match]);

      mockTransaction.mockRejectedValue(new Error('Transaction failed'));
      mockPrisma.scheduledMatch.update.mockResolvedValue({});

      await executeScheduledTeamBattles(2);

      // Audit logs are emitted AFTER the transaction, so they should not fire
      expect(mockLogBattleAuditEvent).not.toHaveBeenCalled();
    });
  });

  describe('audit log emission per robot (R10.4)', () => {
    it('should emit one audit log per participating robot in 2v2', async () => {
      const match = makeScheduledMatch(1, 2);
      mockUnifiedScheduledMatches([match]);

      mockTransaction.mockImplementation(async (cb: (...args: unknown[]) => unknown) => {
        const tx = {
          $executeRaw: jest.fn().mockResolvedValue(0),
          cycleMetadata: {
            findUnique: jest.fn().mockResolvedValue({ totalCycles: 41, featureFlags: {} }),
          },
          season: { findFirst: jest.fn().mockResolvedValue(null) },
          battle: { create: jest.fn().mockResolvedValue({ id: 99 }), update: jest.fn() },
          battleParticipant: { createMany: jest.fn(), updateMany: jest.fn() },
          robot: { update: jest.fn() },
          scheduledMatch: { update: jest.fn() },
        };
        return cb(tx);
      });

      await executeScheduledTeamBattles(2);

      // 2 robots per team × 2 teams = 4 audit log calls
      expect(mockLogBattleAuditEvent).toHaveBeenCalledTimes(4);
    });

    it('should emit one audit log per participating robot in 3v3', async () => {
      setupDefaultMocks(3);
      const match = makeScheduledMatch(1, 3);
      mockUnifiedScheduledMatches([match]);

      mockTransaction.mockImplementation(async (cb: (...args: unknown[]) => unknown) => {
        const tx = {
          $executeRaw: jest.fn().mockResolvedValue(0),
          cycleMetadata: {
            findUnique: jest.fn().mockResolvedValue({ totalCycles: 41, featureFlags: {} }),
          },
          season: { findFirst: jest.fn().mockResolvedValue(null) },
          battle: { create: jest.fn().mockResolvedValue({ id: 99 }), update: jest.fn() },
          battleParticipant: { createMany: jest.fn(), updateMany: jest.fn() },
          robot: { update: jest.fn() },
          scheduledMatch: { update: jest.fn() },
        };
        return cb(tx);
      });

      await executeScheduledTeamBattles(3);

      // 3 robots per team × 2 teams = 6 audit log calls
      expect(mockLogBattleAuditEvent).toHaveBeenCalledTimes(6);
    });

    it('should include team battle metadata in audit log extras', async () => {
      const match = makeScheduledMatch(1, 2);
      mockUnifiedScheduledMatches([match]);

      mockTransaction.mockImplementation(async (cb: (...args: unknown[]) => unknown) => {
        const tx = {
          $executeRaw: jest.fn().mockResolvedValue(0),
          cycleMetadata: {
            findUnique: jest.fn().mockResolvedValue({ totalCycles: 41, featureFlags: {} }),
          },
          season: { findFirst: jest.fn().mockResolvedValue(null) },
          battle: { create: jest.fn().mockResolvedValue({ id: 99 }), update: jest.fn() },
          battleParticipant: { createMany: jest.fn(), updateMany: jest.fn() },
          robot: { update: jest.fn() },
          scheduledMatch: { update: jest.fn() },
        };
        return cb(tx);
      });

      await executeScheduledTeamBattles(2);

      // Check that the extras include team battle metadata
      const lastCall = mockLogBattleAuditEvent.mock.calls[0];
      const extras = lastCall[5]; // 6th argument is extras
      expect(extras).toEqual(expect.objectContaining({
        isTeamBattle: true,
        teamSize: 2,
        teamId: 1,
      }));
    });

    it('should include opponent team name and LP delta in audit log extras (R9.7)', async () => {
      const match = makeScheduledMatch(1, 2);
      mockUnifiedScheduledMatches([match]);
      mockCalculateTeamBattleLPDelta.mockReturnValue(3);

      mockTransaction.mockImplementation(async (cb: (...args: unknown[]) => unknown) => {
        const tx = {
          $executeRaw: jest.fn().mockResolvedValue(0),
          cycleMetadata: {
            findUnique: jest.fn().mockResolvedValue({ totalCycles: 41, featureFlags: {} }),
          },
          season: { findFirst: jest.fn().mockResolvedValue(null) },
          battle: { create: jest.fn().mockResolvedValue({ id: 99 }), update: jest.fn() },
          battleParticipant: { createMany: jest.fn(), updateMany: jest.fn() },
          robot: { update: jest.fn() },
          scheduledMatch: { update: jest.fn() },
        };
        return cb(tx);
      });

      await executeScheduledTeamBattles(2);

      // Team 1 robots should have opponent team name = "Team 2" and LP delta = 3 (win)
      const team1Call = mockLogBattleAuditEvent.mock.calls[0];
      const team1Extras = team1Call[5];
      expect(team1Extras).toEqual(expect.objectContaining({
        isTeamBattle: true,
        teamSize: 2,
        teamId: 1,
        opponentTeamId: 2,
        opponentTeamName: 'Team 2',
        teamLpDelta: 3,
      }));

      // Team 2 robots should have opponent team name = "Team 1" and LP delta = 3 (loss returns same mock value)
      const team2CallIndex = 2; // First 2 calls are for team1 robots
      const team2Call = mockLogBattleAuditEvent.mock.calls[team2CallIndex];
      const team2Extras = team2Call[5];
      expect(team2Extras).toEqual(expect.objectContaining({
        isTeamBattle: true,
        teamSize: 2,
        teamId: 2,
        opponentTeamId: 1,
        opponentTeamName: 'Team 1',
        teamLpDelta: 3,
      }));
    });

    // Spec #49: a bye no longer travels the fought-battle audit path, so the
    // orchestrator emits no `opponentTeamName: 'Bye'` extras for one. The bye's
    // audit rows come from the Bye_Resolution_Writer instead, which is asserted
    // in the bye-match handling block below and in the integration tier.
    it('should not emit fought-battle audit extras for a bye match', async () => {
      const match = makeScheduledMatch(1, 2, { isBye: true });
      mockUnifiedScheduledMatches([match]);

      await executeScheduledTeamBattles(2);

      const byeExtras = mockLogBattleAuditEvent.mock.calls.map(c => c[5]);
      for (const extras of byeExtras) {
        expect(extras).not.toEqual(
          expect.objectContaining({ opponentTeamName: 'Bye' }),
        );
      }
    });

    it('should continue execution even if audit log fails for one robot', async () => {
      const match = makeScheduledMatch(1, 2);
      mockUnifiedScheduledMatches([match]);

      mockTransaction.mockImplementation(async (cb: (...args: unknown[]) => unknown) => {
        const tx = {
          $executeRaw: jest.fn().mockResolvedValue(0),
          cycleMetadata: {
            findUnique: jest.fn().mockResolvedValue({ totalCycles: 41, featureFlags: {} }),
          },
          season: { findFirst: jest.fn().mockResolvedValue(null) },
          battle: { create: jest.fn().mockResolvedValue({ id: 99 }), update: jest.fn() },
          battleParticipant: { createMany: jest.fn(), updateMany: jest.fn() },
          robot: { update: jest.fn() },
          scheduledMatch: { update: jest.fn() },
        };
        return cb(tx);
      });

      // First audit log call fails, rest succeed
      mockLogBattleAuditEvent
        .mockRejectedValueOnce(new Error('Audit log DB error'))
        .mockResolvedValue(undefined);

      const result = await executeScheduledTeamBattles(2);

      // Match should still be completed despite audit log failure
      expect(result.matchesCompleted).toBe(1);
      expect(result.matchesCancelled).toBe(0);
      // All 4 audit log calls should still be attempted
      expect(mockLogBattleAuditEvent).toHaveBeenCalledTimes(4);
    });
  });

  describe('bye-match handling', () => {
    // Spec #49 R12.1: a bye is never simulated. This assertion was inverted —
    // it previously required `toHaveBeenCalledTimes(1)` with the comment
    // "Simulation should still be called". That simulation ran against
    // weaponless Bye_Placeholders which, via a weaponless fallback and the
    // `!weaponLike` range bypass, dealt real damage that was then persisted to
    // the real team. A walkover was billing players for repairs.
    it('should never simulate combat for a bye match', async () => {
      const match = makeScheduledMatch(1, 2, { isBye: true });
      mockUnifiedScheduledMatches([match]);

      await executeScheduledTeamBattles(2);

      expect(mockSimulateTeamBattle).not.toHaveBeenCalled();
    });

    it('should delegate a bye to the Bye_Reward_Module rather than the fought path', async () => {
      const match = makeScheduledMatch(1, 2, { isBye: true });
      mockUnifiedScheduledMatches([match]);

      await executeScheduledTeamBattles(2);

      expect(mockResolveByeEvent).toHaveBeenCalledTimes(1);
      const call = mockResolveByeEvent.mock.calls[0][0] as { mode: string };
      expect(call.mode).toBe('league_2v2');
    });
  });

  describe('battle-time readiness (rules 1, 2, 6)', () => {
    function robotsWith(overrides: Record<number, Record<string, unknown>>) {
      mockPrisma.robot.findMany.mockImplementation(({ where }: { where: { id: { in: number[] } } }) => {
        const ids: number[] = where.id.in;
        return Promise.resolve(ids.map(id => ({ ...makeRobotWithWeapons(id), ...(overrides[id] ?? {}) })));
      });
    }

    it('should forfeit the whole team when any member has no main weapon', async () => {
      mockUnifiedScheduledMatches([makeScheduledMatch(1, 2)]);
      robotsWith({ 11: { mainWeapon: null, mainWeaponId: null } });

      const result = await executeScheduledTeamBattles(2);

      expect(mockSimulateTeamBattle).not.toHaveBeenCalled();
      expect(mockTransaction).not.toHaveBeenCalled();
      expect(result.matchesForfeited).toBe(1);
      expect(result.matchesCompleted).toBe(0);
      expect(result.results[0]).toMatchObject({ matchId: 1, status: 'forfeit', battleId: 77 });
      expect(mockResolveForfeitEvent).toHaveBeenCalledTimes(1);
      const input = mockResolveForfeitEvent.mock.calls[0][0];
      expect(input).toMatchObject({
        mode: 'league_2v2',
        context: { mode: 'league_2v2', tier: 'bronze' },
        claim: { source: 'scheduled_match', scheduledMatchId: 1 },
        standingMode: 'league_2v2',
        battle: { battleType: 'league_2v2', winnerId: 2, winningSide: 2 },
      });
      expect(input.sides[0]).toMatchObject({ side: 1, forfeited: true, standingEntity: { entityType: 'team', entityId: 1 } });
      expect(input.sides[1]).toMatchObject({ side: 2, forfeited: false, standingEntity: { entityType: 'team', entityId: 2 } });
      expect(input.sides[0].robots.map((r: { id: number }) => r.id)).toEqual([10, 11]);
    });

    it('should resolve a double forfeit as a draw', async () => {
      mockUnifiedScheduledMatches([makeScheduledMatch(1, 2)]);
      robotsWith({ 10: { mainWeapon: null }, 21: { mainWeapon: null } });
      mockResolveForfeitEvent.mockResolvedValue({ battleId: 78, creditsPaid: 0, outcome: 'double_forfeit', alreadyResolved: false });

      await executeScheduledTeamBattles(2);

      const input = mockResolveForfeitEvent.mock.calls[0][0];
      expect(input.sides.map((s: { forfeited: boolean }) => s.forfeited)).toEqual([true, true]);
      expect(input.battle).toMatchObject({ winnerId: null, winningSide: null });
      expect(mockCalculateTeamBattleELOChanges).toHaveBeenCalledWith(2000, 2000, false, true);
    });

    it('should fight an incomplete loadout as single and log one warning', async () => {
      mockUnifiedScheduledMatches([makeScheduledMatch(1, 2)]);
      robotsWith({ 10: { loadoutType: 'dual_wield' } });
      mockTransaction.mockImplementation(async (cb: (...args: unknown[]) => unknown) => cb({
        battle: { create: jest.fn().mockResolvedValue({ id: 99 }), update: jest.fn() },
        battleParticipant: { createMany: jest.fn(), updateMany: jest.fn() },
        scheduledMatch: { update: jest.fn() },
      }));

      await executeScheduledTeamBattles(2);

      expect(mockResolveForfeitEvent).not.toHaveBeenCalled();
      const team1 = mockSimulateTeamBattle.mock.calls[0][0] as Array<{ id: number; loadoutType: string }>;
      expect(team1.find(r => r.id === 10)!.loadoutType).toBe('single');
      const warns = (logger.warn as jest.Mock).mock.calls.filter(c => c[0] === '[Battle] Loadout fallback');
      expect(warns).toHaveLength(1);
      expect(warns[0][1]).toMatchObject({ matchId: 1, robotId: 10, storedLoadout: 'dual_wield', battleLoadout: 'single' });
    });
  });
});

// ── Tests: Adapter ───────────────────────────────────────────────────────────

describe('teamBattle2v2Adapter', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('configuration', () => {
    it('should have correct promotion/demotion percentages', () => {
      expect(TEAM_BATTLE_LEAGUE_CONFIG.promotionPercentage).toBe(0.10);
      expect(TEAM_BATTLE_LEAGUE_CONFIG.demotionPercentage).toBe(0.10);
    });

    it('should require 5 minimum cycles for rebalancing', () => {
      expect(TEAM_BATTLE_LEAGUE_CONFIG.minCyclesForRebalancing).toBe(5);
    });

    it('should require the canonical 10-entity minimum for rebalancing', () => {
      expect(TEAM_BATTLE_LEAGUE_CONFIG.minEntitiesForRebalancing).toBe(10);
    });

    it('should require 3 minimum cohort for new tier', () => {
      expect(TEAM_BATTLE_LEAGUE_CONFIG.minCohortForNewTier).toBe(3);
    });

    it('should use team_battle entity type', () => {
      expect(TEAM_BATTLE_LEAGUE_CONFIG.logPrefix).toBe('TeamBattleRebalancing');
      expect(teamBattle2v2Adapter.entityType).toBe('team_battle');
    });

    it('should have six-tier structure matching 1v1', () => {
      expect(TEAM_BATTLE_LEAGUE_TIERS).toEqual([
        'bronze', 'silver', 'gold', 'platinum', 'diamond', 'champion',
      ]);
    });
  });

  describe('adapter entity accessors', () => {
    // Mock entity as a standings record (unified Spec #40 shape)
    const mockStanding = {
      id: 1,
      entityId: 100,
      entityType: 'team',
      mode: 'league_2v2',
      tier: 'silver',
      leagueInstanceId: 'silver_2',
      leaguePoints: 75,
      cyclesInTier: 10,
      wins: 5,
      losses: 3,
      draws: 1,
    };

    it('should return correct current tier', () => {
      expect(teamBattle2v2Adapter.getEntityCurrentTier(mockStanding as never)).toBe('silver');
    });

    it('should return correct league ID', () => {
      expect(teamBattle2v2Adapter.getEntityLeagueId(mockStanding as never)).toBe('silver_2');
    });

    it('should return correct league points', () => {
      expect(teamBattle2v2Adapter.getEntityLeaguePoints(mockStanding as never)).toBe(75);
    });

    it('should return correct owner ID (entityId)', () => {
      expect(teamBattle2v2Adapter.getEntityOwnerId(mockStanding as never)).toBe(100);
    });

    it('should return descriptive display name', () => {
      const name = teamBattle2v2Adapter.getEntityDisplayName(mockStanding as never);
      expect(name).toContain('team');
      expect(name).toContain('100');
    });
  });

  describe('adapter Prisma queries', () => {
    it('should query the complete instance population without LP or residency filters', async () => {
      const standings = [
        { id: 1, entityId: 10, leaguePoints: 80, cyclesInTier: 2 },
        { id: 2, entityId: 20, leaguePoints: 10, cyclesInTier: 8 },
      ];
      mockPrisma.standing.findMany.mockResolvedValue(standings);

      const result = await teamBattle2v2Adapter.getEntitiesInInstance(
        'bronze_1',
        new Set([99]),
      );

      expect(mockPrisma.standing.findMany).toHaveBeenCalledWith({
        where: {
          mode: 'league_2v2',
          leagueInstanceId: 'bronze_1',
          NOT: { entityId: { in: [99] } },
        },
      });
      expect(result).toEqual(standings);
    });

    it('should expose cycles in tier for planner-side residency filtering', () => {
      expect(teamBattle2v2Adapter.getEntityCyclesInTier({ cyclesInTier: 7 } as never)).toBe(7);
    });

    it('should get instances for a tier', async () => {
      mockPrisma.standing.findMany.mockResolvedValue([
        { leagueInstanceId: 'bronze_1' },
        { leagueInstanceId: 'bronze_2' },
      ]);

      const result = await teamBattle2v2Adapter.getInstancesForTier('bronze');

      expect(mockPrisma.standing.findMany).toHaveBeenCalledWith({
        where: { mode: 'league_2v2', tier: 'bronze' },
        distinct: ['leagueInstanceId'],
        select: { leagueInstanceId: true },
      });
      expect(result).toEqual([
        { leagueId: 'bronze_1' },
        { leagueId: 'bronze_2' },
      ]);
    });

    it('should count entities in tier', async () => {
      mockPrisma.standing.count.mockResolvedValue(45);

      const result = await teamBattle2v2Adapter.countEntitiesInTier('diamond');

      expect(mockPrisma.standing.count).toHaveBeenCalledWith({
        where: { mode: 'league_2v2', tier: 'diamond' },
      });
      expect(result).toBe(45);
    });

    it('should update entity league on promotion/demotion', async () => {
      mockPrisma.standing.updateMany.mockResolvedValue({ count: 1 });

      await teamBattle2v2Adapter.updateEntityLeague(5, 'gold', 'gold_1');

      expect(mockPrisma.standing.updateMany).toHaveBeenCalledWith({
        where: { entityType: 'team', entityId: 5, mode: 'league_2v2' },
        data: {
          tier: 'gold',
          leagueInstanceId: 'gold_1',
          cyclesInTier: 0,
        },
      });
    });
  });

  describe('promotion/demotion logic (R8.2–R8.8)', () => {

  });

  describe('league history recording via rebalanceTeamBattleLeagues', () => {
    it('should delegate to rebalanceAllTiers with correct config and adapter', async () => {
      mockRebalanceAllTiers.mockResolvedValue({
        totalEntities: 100,
        totalPromoted: 5,
        totalDemoted: 5,
        tierSummaries: [
          { tier: 'bronze', entitiesInTier: 50, promoted: 3, demoted: 0, eligibleEntities: 40 },
          { tier: 'silver', entitiesInTier: 30, promoted: 2, demoted: 3, eligibleEntities: 25 },
          { tier: 'gold', entitiesInTier: 20, promoted: 0, demoted: 2, eligibleEntities: 15 },
        ],
        errors: [],
      });

      const result = await rebalanceTeamBattleLeagues();

      expect(mockRebalanceAllTiers).toHaveBeenCalledWith(
        TEAM_BATTLE_LEAGUE_CONFIG,
        teamBattle2v2Adapter,
      );
      expect(result.totalTeams).toBe(100);
      expect(result.totalPromoted).toBe(5);
      expect(result.totalDemoted).toBe(5);
      expect(result.tierSummaries).toHaveLength(3);
      expect(result.tierSummaries[0].tier).toBe('bronze');
      expect(result.tierSummaries[0].teamsInTier).toBe(50);
      expect(result.errors).toHaveLength(0);
    });

    it('should propagate errors from rebalanceAllTiers', async () => {
      mockRebalanceAllTiers.mockResolvedValue({
        totalEntities: 50,
        totalPromoted: 0,
        totalDemoted: 0,
        tierSummaries: [],
        errors: ['Failed to process gold tier'],
      });

      const result = await rebalanceTeamBattleLeagues();

      expect(result.errors).toContain('Failed to process gold tier');
    });
  });

  describe('instance assignment', () => {
    it('should assign to first instance when tier is empty', async () => {
      mockTransaction.mockImplementation(async (cb: (...args: unknown[]) => unknown) => {
        const tx = {
          $executeRaw: jest.fn(),
          standing: {
            groupBy: jest.fn().mockResolvedValue([]),
          },
        };
        return cb(tx);
      });

      const result = await teamBattle2v2Adapter.assignInstance('bronze');

      expect(result).toBe('bronze_1');
    });

    it('should assign to least-full instance when space available', async () => {
      mockTransaction.mockImplementation(async (cb: (...args: unknown[]) => unknown) => {
        const tx = {
          $executeRaw: jest.fn(),
          standing: {
            groupBy: jest.fn().mockResolvedValue([
              { leagueInstanceId: 'bronze_1', _count: { id: 40 } },
              { leagueInstanceId: 'bronze_2', _count: { id: 20 } },
            ]),
          },
        };
        return cb(tx);
      });

      const result = await teamBattle2v2Adapter.assignInstance('bronze');

      expect(result).toBe('bronze_2');
    });

    it('should create new instance when all are full (100 teams)', async () => {
      mockTransaction.mockImplementation(async (cb: (...args: unknown[]) => unknown) => {
        const tx = {
          $executeRaw: jest.fn(),
          standing: {
            groupBy: jest.fn().mockResolvedValue([
              { leagueInstanceId: 'bronze_1', _count: { id: 100 } },
              { leagueInstanceId: 'bronze_2', _count: { id: 100 } },
            ]),
          },
        };
        return cb(tx);
      });

      const result = await teamBattle2v2Adapter.assignInstance('bronze');

      expect(result).toBe('bronze_3');
    });
  });
});
