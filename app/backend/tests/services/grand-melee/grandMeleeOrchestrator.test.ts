/**
 * Unit tests for Grand Melee Battle Orchestrator.
 *
 * Tests the executeScheduledGrandMeleeBattles entry point and
 * processGrandMeleeBattle flow with mocked dependencies.
 */

// ─── Mocks ───────────────────────────────────────────────────────────────────

const mockPrisma = {
  scheduledMatch: {
    count: jest.fn().mockResolvedValue(0),
    findFirst: jest.fn().mockResolvedValue(null),
    update: jest.fn().mockResolvedValue({}),
    updateMany: jest.fn().mockResolvedValue({ count: 0 }),
  },
  robot: {
    findMany: jest.fn().mockResolvedValue([]),
    update: jest.fn().mockResolvedValue({}),
  },
  standing: {
    findMany: jest.fn().mockResolvedValue([]),
  },
  battle: {
    create: jest.fn().mockResolvedValue({ id: 100 }),
  },
  battleParticipant: {
    createMany: jest.fn().mockResolvedValue({ count: 20 }),
    update: jest.fn().mockResolvedValue({}),
    findMany: jest.fn().mockResolvedValue([]),
  },
  battleSummary: {
    create: jest.fn().mockResolvedValue({}),
  },
  user: {
    update: jest.fn().mockResolvedValue({}),
  },
  cycleMetadata: {
    findUnique: jest.fn().mockResolvedValue({ totalCycles: 4, featureFlags: {} }),
  },
  season: {
    findFirst: jest.fn().mockResolvedValue(null),
  },
  $executeRaw: jest.fn().mockResolvedValue(0),
  $transaction: jest.fn(),
};

mockPrisma.$transaction.mockImplementation(
  async (callback: (tx: typeof mockPrisma) => Promise<unknown>) => callback(mockPrisma),
);

jest.mock('../../../src/lib/prisma', () => ({
  __esModule: true,
  default: mockPrisma,
}));

jest.mock('../../../src/config/logger', () => ({
  __esModule: true,
  default: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
}));

jest.mock('../../../src/services/battle/combatSimulator', () => ({
  simulateBattleMulti: jest.fn(),
}));

jest.mock('../../../src/services/battle/combatMessageGenerator', () => ({
  CombatMessageGenerator: {
    buildKothBattleLog: jest.fn().mockReturnValue({ events: [], placements: [] }),
  },
}));

jest.mock('../../../src/services/battle/battlePostCombat', () => ({
  logBattleAuditEvent: jest.fn().mockResolvedValue(undefined),
  checkAndAwardAchievements: jest.fn().mockResolvedValue(undefined),
  updateRobotCombatStats: jest.fn().mockResolvedValue(undefined),
  awardCreditsWithLedger: jest.fn().mockResolvedValue(undefined),
  awardPrestigeToUser: jest.fn().mockResolvedValue(undefined),
  awardBattleStreamingRevenue: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('../../../src/services/standings/standingsService', () => ({
  __esModule: true,
  default: { awardGrandMeleePoints: jest.fn().mockResolvedValue({}) },
}));

jest.mock('../../../src/services/economy/streamingRevenueService', () => ({
  calculateStreamingRevenueBatch: jest.fn().mockResolvedValue(new Map()),
}));

jest.mock('../../../src/services/battle/baseOrchestrator', () => ({
  getCurrentCycleNumber: jest.fn().mockResolvedValue(5),
}));

jest.mock('../../../src/utils/robotCalculations', () => ({
  prepareRobotForCombat: jest.fn(),
}));

jest.mock('../../../src/services/tuning-pool', () => ({
  getTuningBonusesBatch: jest.fn().mockResolvedValue(new Map()),
}));

jest.mock('../../../src/services/grand-melee/grandMeleeRewards', () => ({
  GRAND_MELEE_BASE_MULTIPLIER: 2.5,
  GRAND_MELEE_CREDIT_MULTIPLIER: { 1: 1, 2: 0.8, 3: 0.65, 4: 0.55, 5: 0.45, 6: 0.38, 7: 0.32, 8: 0.28, 9: 0.24, 10: 0.22 },
  calculateGrandMeleeRewards: jest.fn().mockReturnValue({ credits: 500, fame: 5, prestige: 10, lpDelta: 25 }),
}));

jest.mock('../../../src/services/scheduling/schedulingService', () => ({
  __esModule: true,
  default: { completeMatch: jest.fn().mockResolvedValue(undefined) },
}));

jest.mock('../../../src/services/battle/battleSummaryComputer', () => ({
  computeBattleSummary: jest.fn().mockReturnValue({ perRobotStats: {}, damageFlows: {} }),
}));

jest.mock('../../../src/services/scheduling/thinInstanceByes', () => ({
  resolvePlacementBye: jest.fn().mockResolvedValue(undefined),
  resolveBelowMinimumField: jest.fn().mockResolvedValue({ forfeitBattleId: 200, byeMatchIds: [], alreadyResolved: false }),
}));

import { executeScheduledGrandMeleeBattles } from '../../../src/services/grand-melee/grandMeleeBattleOrchestrator';
import { simulateBattleMulti } from '../../../src/services/battle/combatSimulator';
import { prepareRobotForCombat } from '../../../src/utils/robotCalculations';
import { getTuningBonusesBatch } from '../../../src/services/tuning-pool';
import {
  awardBattleStreamingRevenue,
  awardCreditsWithLedger,
  updateRobotCombatStats,
} from '../../../src/services/battle/battlePostCombat';
import { calculateStreamingRevenueBatch } from '../../../src/services/economy/streamingRevenueService';
import standingsService from '../../../src/services/standings/standingsService';
import schedulingService from '../../../src/services/scheduling/schedulingService';
import * as matchFailurePolicy from '../../../src/services/battle/matchFailurePolicy';
import { calculateGrandMeleeRewards } from '../../../src/services/grand-melee/grandMeleeRewards';
import { resolveBelowMinimumField } from '../../../src/services/scheduling/thinInstanceByes';

// ─── Helpers ─────────────────────────────────────────────────────────────────

function makeRobot(id: number, userId: number = id) {
  return {
    id,
    userId,
    name: `Robot-${id}`,
    elo: 1200 + id,
    maxHP: 100,
    currentHP: 100,
    currentShield: 0,
    maxShield: 0,
    stance: 'balanced',
    loadoutType: 'single',
    mainWeaponId: 1,
    offhandWeaponId: null,
    fame: 10,
    grandMeleeWins: 0,
    grandMeleeTop3: 0,
    mainWeapon: { id: 1, weapon: { id: 1, name: 'Laser', damage: 20, weaponType: 'laser', accuracy: 80, critChance: 5, critMultiplier: 1.5 }, refinements: [] },
    offhandWeapon: null,
  };
}

function makeSimResult(robotCount: number) {
  const finalStates = Array.from({ length: robotCount }, (_, i) => ({
    robot: { id: i + 1, name: `Robot-${i + 1}` },
    isAlive: i === 0,
    currentHP: i === 0 ? 50 : 0,
    maxHP: 100,
    totalDamageDealt: 200 - i * 10,
  }));

  const events = Array.from({ length: robotCount - 1 }, (_, i) => ({
    type: 'destroyed',
    attacker: 'Robot-1',
    defender: `Robot-${i + 2}`,
    timestamp: (i + 1) * 10,
  }));

  return {
    winnerId: 1,
    finalStates,
    events,
    durationSeconds: 180,
    startingPositions: {},
    endingPositions: {},
  };
}

function makeScheduledMatch(id: number, participantCount: number) {
  return {
    id,
    matchType: 'grand_melee',
    status: 'scheduled',
    scheduledFor: new Date(),
    leagueType: 'bronze',
    leagueInstanceId: 'bronze_1',
    isByeMatch: false,
    createdAt: new Date(),
    updatedAt: new Date(),
    participants: Array.from({ length: participantCount }, (_, i) => ({
      id: i + 1,
      scheduledMatchId: id,
      participantType: 'robot',
      participantId: i + 1,
      slot: i + 1,
    })),
  };
}

// ─── Tests ───────────────────────────────────────────────────────────────────

describe('executeScheduledGrandMeleeBattles', () => {
  it('should return empty summary when no matches are scheduled', async () => {
    mockPrisma.scheduledMatch.count.mockResolvedValueOnce(0);

    const summary = await executeScheduledGrandMeleeBattles();

    expect(summary.totalMatches).toBe(0);
    expect(summary.successfulMatches).toBe(0);
    expect(summary.failedMatches).toBe(0);
    expect(summary.matchResults).toHaveLength(0);
  });

  it('should process a match end-to-end successfully', async () => {
    const match = makeScheduledMatch(1, 10);
    const robots = Array.from({ length: 10 }, (_, i) => makeRobot(i + 1));
    const simResult = makeSimResult(10);

    mockPrisma.scheduledMatch.count.mockResolvedValueOnce(1);
    mockPrisma.scheduledMatch.findFirst.mockResolvedValueOnce(match);
    mockPrisma.robot.findMany.mockResolvedValueOnce(robots);
    (simulateBattleMulti as jest.Mock).mockReturnValueOnce(simResult);

    const summary = await executeScheduledGrandMeleeBattles();

    expect(summary.totalMatches).toBe(1);
    expect(summary.successfulMatches).toBe(1);
    expect(summary.failedMatches).toBe(0);
    expect(summary.matchResults).toHaveLength(1);
    expect(summary.matchResults[0].winnerId).toBe(1);
    expect(summary.totalRobotsInvolved).toBe(10);

    // Verify combat was run
    expect(simulateBattleMulti).toHaveBeenCalledTimes(1);
    expect(simulateBattleMulti).toHaveBeenCalledWith(
      expect.any(Array),
      expect.objectContaining({ allowDraws: false, arenaRadius: 16 + (10 - 2) * 3 }),
    );

    // Verify BattleParticipant records created
    expect(mockPrisma.battleParticipant.createMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.arrayContaining([
          expect.objectContaining({ battleId: 100, robotId: 1, placement: 1 }),
        ]),
      }),
    );

    // Verify standings updated for all participants
    expect(standingsService.awardGrandMeleePoints).toHaveBeenCalledTimes(10);

    // Verify robot combat stats updated for all participants
    expect(updateRobotCombatStats).toHaveBeenCalledTimes(10);
    expect(updateRobotCombatStats).toHaveBeenCalledWith(
      expect.objectContaining({
        robotId: 1,
        isWinner: true,
        battleType: 'grand_melee',
        skipBattleCounters: true,
        // Spec #46 R8: placement drives the grandMeleeWins/grandMeleeTop3
        // counters, which the shared helper now owns.
        placement: 1,
      }),
    );

    // Verify match marked as completed
    expect(schedulingService.completeMatch).toHaveBeenCalledWith(1, 100);

    // Spec #46 R8: the mode counters moved out of this orchestrator and into
    // updateRobotCombatStats(), per the unified post-battle update rule. The
    // orchestrator must no longer write them directly.
    expect(mockPrisma.robot.update).not.toHaveBeenCalledWith(
      expect.objectContaining({ data: { grandMeleeWins: { increment: 1 } } }),
    );
    expect(mockPrisma.robot.update).not.toHaveBeenCalledWith(
      expect.objectContaining({ data: { grandMeleeTop3: { increment: 1 } } }),
    );

    // Every participant's placement is forwarded, so top-3 finishers are counted.
    for (const placement of [1, 2, 3]) {
      expect(updateRobotCombatStats).toHaveBeenCalledWith(
        expect.objectContaining({ battleType: 'grand_melee', placement }),
      );
    }
  });

  it('should resolve a ready field below the minimum through resolveBelowMinimumField, without simulating', async () => {
    (simulateBattleMulti as jest.Mock).mockClear();
    (resolveBelowMinimumField as jest.Mock).mockClear();
    const match = makeScheduledMatch(1, 5);
    const robots = Array.from({ length: 5 }, (_, i) => makeRobot(i + 1));

    mockPrisma.scheduledMatch.count.mockResolvedValueOnce(1);
    mockPrisma.scheduledMatch.findFirst.mockResolvedValueOnce(match);
    mockPrisma.robot.findMany.mockResolvedValueOnce(robots);

    const summary = await executeScheduledGrandMeleeBattles();

    expect(summary.belowMinimumMatches).toBe(1);
    expect(summary.failedMatches).toBe(0);
    expect(summary.successfulMatches).toBe(0);
    expect(simulateBattleMulti).not.toHaveBeenCalled();
    expect(resolveBelowMinimumField).toHaveBeenCalledWith(
      expect.objectContaining({ id: 1, leagueType: 'bronze', leagueInstanceId: 'bronze_1', scheduledFor: match.scheduledFor }),
      'grand_melee',
      expect.arrayContaining(robots.map((r) => expect.objectContaining({ id: r.id }))),
      [],
    );
  });

  // Rule 4: an unarmed robot is placed last; it is never prepared or simulated
  // and earns nothing, and the field size N is used for every robot.
  it('should place an unarmed robot last without preparing, simulating or paying it', async () => {
    jest.clearAllMocks();
    const match = makeScheduledMatch(1, 9);
    const robots = [
      ...Array.from({ length: 8 }, (_, i) => makeRobot(i + 1)),
      { ...makeRobot(9), currentHP: 40, mainWeaponId: null, mainWeapon: null },
    ];
    mockPrisma.scheduledMatch.count.mockResolvedValueOnce(1);
    mockPrisma.scheduledMatch.findFirst.mockResolvedValueOnce(match);
    mockPrisma.robot.findMany.mockResolvedValueOnce(robots);
    (simulateBattleMulti as jest.Mock).mockReturnValueOnce(makeSimResult(8));

    const summary = await executeScheduledGrandMeleeBattles();

    expect(summary.successfulMatches).toBe(1);
    expect(summary.forfeitedRobots).toBe(1);
    const preparedIds = (prepareRobotForCombat as jest.Mock).mock.calls.map(([r]) => (r as { id: number }).id);
    expect(preparedIds).not.toContain(9);
    const [simulated, config] = (simulateBattleMulti as jest.Mock).mock.calls[0] as [Array<{ id: number }>, { arenaRadius: number }];
    expect(simulated.map((r) => r.id)).not.toContain(9);
    expect(config.arenaRadius).toBe(16 + (8 - 2) * 3);
    expect(mockPrisma.battleParticipant.createMany).toHaveBeenCalledWith({
      data: expect.arrayContaining([
        expect.objectContaining({ robotId: 9, placement: 9, forfeited: true, credits: 0, finalHP: 40, damageDealt: 0 }),
      ]),
    });
    expect(updateRobotCombatStats).not.toHaveBeenCalledWith(expect.objectContaining({ robotId: 9 }));
    expect(standingsService.awardGrandMeleePoints).toHaveBeenCalledWith({
      robotId: 9, placement: 9, totalParticipants: 9, damageDealt: 0, survivalTime: 0, forfeited: true,
    });
    expect(standingsService.awardGrandMeleePoints).toHaveBeenCalledWith(
      expect.objectContaining({ robotId: 1, placement: 1, totalParticipants: 9 }),
    );
    expect(calculateGrandMeleeRewards).toHaveBeenCalledWith(1, 'bronze', expect.any(Number));
    const rewardedPlacements = (calculateGrandMeleeRewards as jest.Mock).mock.calls.map(([placement]) => placement);
    expect(rewardedPlacements).not.toContain(9);
    const awardedUsers = (awardCreditsWithLedger as jest.Mock).mock.calls.map(([userId]) => userId);
    expect(awardedUsers).not.toContain(9);
    const components = (awardCreditsWithLedger as jest.Mock).mock.calls
      .flatMap((call) => (call[7] as { placementRewardComponents: Array<{ totalParticipants: number }> }).placementRewardComponents);
    expect(components.every((c) => c.totalParticipants === 9)).toBe(true);
  });

  it('should cancel a failed match through the failure policy and never reset it to scheduled', async () => {
    const match = makeScheduledMatch(1, 8);
    mockPrisma.scheduledMatch.count.mockResolvedValueOnce(1);
    mockPrisma.scheduledMatch.findFirst.mockResolvedValueOnce(match);
    mockPrisma.robot.findMany.mockResolvedValueOnce(Array.from({ length: 8 }, (_, i) => makeRobot(i + 1)));
    mockPrisma.scheduledMatch.updateMany.mockResolvedValueOnce({ count: 1 });
    (simulateBattleMulti as jest.Mock).mockImplementationOnce(() => {
      throw new Error('engine exploded');
    });

    const summary = await executeScheduledGrandMeleeBattles();

    expect(summary.failedMatches).toBe(1);
    expect(mockPrisma.scheduledMatch.updateMany).toHaveBeenCalledWith({
      where: { id: 1, status: { in: ['scheduled', 'error'] } },
      data: { status: 'cancelled', cancelReason: expect.stringContaining('engine exploded') },
    });
    expect(mockPrisma.scheduledMatch.update).not.toHaveBeenCalledWith(
      expect.objectContaining({ data: { status: 'error' } }),
    );
    expect(mockPrisma.scheduledMatch.updateMany).not.toHaveBeenCalledWith(
      expect.objectContaining({ data: { status: 'scheduled' } }),
    );
  });

  it('should never re-fetch a match whose cancel write failed in the same run', async () => {
    const rows = [makeScheduledMatch(1, 10), makeScheduledMatch(2, 10)];
    mockPrisma.scheduledMatch.count.mockResolvedValueOnce(2);
    mockPrisma.scheduledMatch.findFirst.mockImplementation(
      (args: { where: { id?: { notIn?: number[] } } }) => {
        const excluded = args.where.id?.notIn ?? [];
        return Promise.resolve(rows.find(r => r.status === 'scheduled' && !excluded.includes(r.id)) ?? null);
      },
    );
    const failureSpy = jest
      .spyOn(matchFailurePolicy, 'handleMatchFailure')
      .mockResolvedValue({ cancelled: false, errorSummary: 'GRAND_MELEE_ERROR: boom' });
    mockPrisma.robot.findMany
      .mockResolvedValueOnce(Array.from({ length: 10 }, (_, i) => makeRobot(i + 1)))
      .mockResolvedValueOnce(Array.from({ length: 10 }, (_, i) => makeRobot(i + 1)));
    (simulateBattleMulti as jest.Mock)
      .mockImplementationOnce(() => {
        throw new Error('boom');
      })
      .mockReturnValueOnce(makeSimResult(10));

    const summary = await executeScheduledGrandMeleeBattles();

    expect(failureSpy).toHaveBeenCalledTimes(1);
    expect(failureSpy).toHaveBeenCalledWith(expect.objectContaining({ ref: { source: 'scheduled_match', id: 1 } }));
    expect(summary.failedMatches).toBe(1);
    expect(summary.successfulMatches).toBe(1);
    expect(mockPrisma.scheduledMatch.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ id: { notIn: [1] } }) }),
    );
    failureSpy.mockRestore();
    mockPrisma.scheduledMatch.findFirst.mockReset();
    mockPrisma.scheduledMatch.findFirst.mockResolvedValue(null);
  });

  it('should use correct arena radius formula: 16 + (N-2) * 3', async () => {
    const match = makeScheduledMatch(1, 20);
    const robots = Array.from({ length: 20 }, (_, i) => makeRobot(i + 1));

    mockPrisma.scheduledMatch.count.mockResolvedValueOnce(1);
    mockPrisma.scheduledMatch.findFirst.mockResolvedValueOnce(match);
    mockPrisma.robot.findMany.mockResolvedValueOnce(robots);
    (simulateBattleMulti as jest.Mock).mockReturnValueOnce(makeSimResult(20));

    await executeScheduledGrandMeleeBattles();

    // 16 + (20 - 2) * 3 = 16 + 54 = 70
    expect(simulateBattleMulti).toHaveBeenCalledWith(
      expect.any(Array),
      expect.objectContaining({ arenaRadius: 70 }),
    );
  });

  it('should create battle with correct type and winning_side', async () => {
    const match = makeScheduledMatch(1, 8);
    const robots = Array.from({ length: 8 }, (_, i) => makeRobot(i + 1));

    mockPrisma.scheduledMatch.count.mockResolvedValueOnce(1);
    mockPrisma.scheduledMatch.findFirst.mockResolvedValueOnce(match);
    mockPrisma.robot.findMany.mockResolvedValueOnce(robots);
    (simulateBattleMulti as jest.Mock).mockReturnValueOnce(makeSimResult(8));

    await executeScheduledGrandMeleeBattles();

    expect(mockPrisma.battle.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          battleType: 'grand_melee',
          winnerId: 1,
        }),
      }),
    );
  });

  // #517: every participant is prepared exactly once, with its own tuning, before simulation.
  it('should prepare each participant exactly once with its tuning before simulating', async () => {
    (prepareRobotForCombat as jest.Mock).mockClear();
    (simulateBattleMulti as jest.Mock).mockClear();
    const match = makeScheduledMatch(1, 8);
    const robots = Array.from({ length: 8 }, (_, i) => makeRobot(i + 1));
    const tuning = new Map([[3, { attackSpeed: 2 }]]);

    mockPrisma.scheduledMatch.count.mockResolvedValueOnce(1);
    mockPrisma.scheduledMatch.findFirst.mockResolvedValueOnce(match);
    mockPrisma.robot.findMany.mockResolvedValueOnce(robots);
    (getTuningBonusesBatch as jest.Mock).mockResolvedValueOnce(tuning);
    (simulateBattleMulti as jest.Mock).mockReturnValueOnce(makeSimResult(8));

    await executeScheduledGrandMeleeBattles();

    const prepareMock = prepareRobotForCombat as jest.Mock;
    expect(prepareMock).toHaveBeenCalledTimes(8);
    const preparedIds = prepareMock.mock.calls.map(([robot]) => (robot as { id: number }).id);
    expect(new Set(preparedIds).size).toBe(8);
    expect(prepareMock).toHaveBeenCalledWith(expect.objectContaining({ id: 3 }), { attackSpeed: 2 });
    expect(prepareMock).toHaveBeenCalledWith(expect.objectContaining({ id: 1 }), {});
    expect(Math.max(...prepareMock.mock.invocationCallOrder))
      .toBeLessThan((simulateBattleMulti as jest.Mock).mock.invocationCallOrder[0]);
  });
});


describe('Grand Melee placement financial provenance', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPrisma.scheduledMatch.count.mockResolvedValue(0);
    mockPrisma.scheduledMatch.findFirst.mockResolvedValue(null);
    mockPrisma.scheduledMatch.update.mockResolvedValue({});
    mockPrisma.scheduledMatch.updateMany.mockResolvedValue({ count: 0 });
    mockPrisma.robot.findMany.mockResolvedValue([]);
    mockPrisma.standing.findMany.mockResolvedValue([]);
    mockPrisma.battle.create.mockResolvedValue({ id: 100 });
    mockPrisma.battleParticipant.createMany.mockResolvedValue({ count: 20 });
    mockPrisma.battleParticipant.update.mockResolvedValue({});
    mockPrisma.battleParticipant.findMany.mockResolvedValue([]);
    mockPrisma.battleSummary.create.mockResolvedValue({});
  });

  it('should aggregate placement income by stable while retaining every robot award and streaming each robot', async () => {
    const match = makeScheduledMatch(1, 8);
    const robots = Array.from({ length: 8 }, (_, index) => makeRobot(index + 1, index < 2 ? 1 : index + 1));
    const streamCalculations = new Map(robots.map((robot) => [robot.id, { totalRevenue: robot.id * 10 }]));

    mockPrisma.scheduledMatch.count.mockResolvedValueOnce(1);
    mockPrisma.scheduledMatch.findFirst.mockResolvedValueOnce(match);
    mockPrisma.robot.findMany.mockResolvedValueOnce(robots);
    mockPrisma.standing.findMany.mockResolvedValueOnce([
      { entityId: 1, tier: 'gold' },
      { entityId: 2, tier: 'silver' },
    ]);
    (simulateBattleMulti as jest.Mock).mockReturnValueOnce(makeSimResult(8));
    (calculateStreamingRevenueBatch as jest.Mock).mockResolvedValueOnce(streamCalculations);

    await executeScheduledGrandMeleeBattles();

    const stableAward = (awardCreditsWithLedger as jest.Mock).mock.calls.find(([userId]) => userId === 1);
    expect(stableAward).toBeDefined();
    expect(stableAward[1]).toBe(1000);
    expect(stableAward[7]).toMatchObject({
      mode: 'grand_melee',
      tier: 'placement_aggregate',
      placement: null,
      participationFloor: 0,
      placementRewardComponents: [
        expect.objectContaining({ robotId: 1, tier: 'gold', placement: 1, credits: 500, totalParticipants: 8, participationFloorApplied: false }),
        expect.objectContaining({ robotId: 2, tier: 'silver', placement: 8, credits: 500, totalParticipants: 8, participationFloorApplied: false }),
      ],
    });
    expect((stableAward[7].placementRewardComponents as Array<{ credits: number }>).reduce((sum, component) => sum + component.credits, 0))
      .toBe(stableAward[1]);
    // The battle row takes the match's league, not the (gold) winner's standing tier.
    expect(mockPrisma.battle.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ leagueType: 'bronze', leagueInstanceId: 'bronze_1' }),
    }));
    expect(awardCreditsWithLedger).toHaveBeenCalledTimes(7);
    expect(awardBattleStreamingRevenue).toHaveBeenCalledTimes(8);
    expect(awardBattleStreamingRevenue).toHaveBeenCalledWith(1, streamCalculations.get(1), 5, 100, 'grand_melee', mockPrisma);
    expect(awardBattleStreamingRevenue).toHaveBeenCalledWith(1, streamCalculations.get(2), 5, 100, 'grand_melee', mockPrisma);
  });
});