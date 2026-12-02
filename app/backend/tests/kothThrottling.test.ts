/**
 * KotH Orchestrator Throttling Tests
 *
 * Verifies that:
 * 1. Throttle delays are applied between matches in executeScheduledKothBattles
 * 2. Batched DB operations are used (no per-participant throttling needed)
 * 3. The redundant auto-repair loop (step 1b) has been removed — no facility
 *    queries or repair cost calculations happen inside processKothBattle
 * 4. Matches are fetched one at a time (not all at once) to limit memory usage
 * 5. Failed matches are marked as 'failed' so they don't re-enter the loop
 * 
 * PERFORMANCE OPTIMIZATIONS (March 2026):
 * - Match throttle reduced from 2000ms to 500ms
 * - Batch cooldown reduced from 10000ms to 5000ms
 * - Per-participant throttling removed (batched DB operations instead)
 * - BattleParticipant records created via createMany
 * - Currency/prestige/fame updates batched in single transaction
 * - Streaming revenue calculated in parallel
 * - Audit logging moved to setImmediate (non-blocking)
 */

// ─── Mocks (must be before imports) ──────────────────────────────────

// Keeps this file a module rather than a global script. The orchestrator below is
// loaded with `require` (see the note at that import), so without this there is no
// top-level `import`/`export` and TypeScript puts `mockPrisma` in the global scope,
// where it collides with the same name in tests/startup.test.ts.
export {};

// The queue is `scheduled_matches_v2` (`prisma.scheduledMatch`), not the retired
// per-mode `scheduledKothMatch` table. This suite mocked the retired one for as
// long as Spec #40's unification had been in place, so every test here died inside
// `executeScheduledKothBattles` on `prisma.scheduledMatch.count` being undefined
// and none of the throttling or batching behaviour above was actually verified.
const mockPrisma = {
  scheduledMatch: {
    count: jest.fn(),
    findFirst: jest.fn(),
    update: jest.fn().mockResolvedValue({}),
    updateMany: jest.fn().mockResolvedValue({ count: 0 }),
  },
  robot: {
    findMany: jest.fn(),
    findUnique: jest.fn(),
    update: jest.fn().mockResolvedValue({}),
  },
  facility: {
    findMany: jest.fn(),
  },
  user: {
    update: jest.fn().mockResolvedValue({}),
  },
  battle: {
    create: jest.fn(),
  },
  battleParticipant: {
    create: jest.fn().mockResolvedValue({}),
    createMany: jest.fn().mockResolvedValue({ count: 5 }),
    update: jest.fn().mockResolvedValue({}),
    findMany: jest.fn().mockResolvedValue([]),
  },
  battleSummary: {
    create: jest.fn().mockResolvedValue({}),
  },
  standing: {
    findMany: jest.fn().mockResolvedValue([]),
  },
  cycleMetadata: {
    findUnique: jest.fn().mockResolvedValue({ totalCycles: 0, featureFlags: {} }),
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

jest.mock('../src/lib/prisma', () => ({
  __esModule: true,
  default: mockPrisma,
}));

jest.mock('../src/config/logger', () => ({
  __esModule: true,
  default: { info: jest.fn(), error: jest.fn(), warn: jest.fn(), debug: jest.fn() },
}));

jest.mock('../src/services/battle/combatSimulator', () => ({
  simulateBattleMulti: jest.fn().mockReturnValue({
    winnerId: 1,
    events: [],
    finalStates: [
      { robotId: 1, isAlive: true, currentHP: 100 },
      { robotId: 2, isAlive: true, currentHP: 80 },
      { robotId: 3, isAlive: true, currentHP: 60 },
      { robotId: 4, isAlive: false, currentHP: 0 },
      { robotId: 5, isAlive: false, currentHP: 0 },
    ],
    durationSeconds: 120,
    startingPositions: {},
    endingPositions: {},
    kothMetadata: { winReason: 'score_threshold' },
  }),
}));

jest.mock('../src/services/arena/kothEngine', () => ({
  buildKothGameModeConfig: jest.fn().mockReturnValue({}),
  buildKothInitialState: jest.fn().mockReturnValue({
    customData: {
      scoreState: {
        scores: { 1: 100, 2: 80, 3: 60, 4: 30, 5: 10 },
        zoneTimes: { 1: 60, 2: 40, 3: 30, 4: 10, 5: 5 },
        uncontestedScores: { 1: 50, 2: 30, 3: 20, 4: 5, 5: 0 },
        kills: { 1: 2, 2: 1, 3: 0, 4: 0, 5: 0 },
      },
      zoneState: {},
    },
  }),
  buildKothTickHook: jest.fn().mockReturnValue(() => {}),
  buildEnrichedPlacements: jest.fn().mockReturnValue([
    { robotId: 1, robotName: 'Bot1', placement: 1, zoneScore: 100, zoneTime: 60, uncontestedScore: 50, kills: 2, damageDealt: 500, finalHP: 100, destroyed: false },
    { robotId: 2, robotName: 'Bot2', placement: 2, zoneScore: 80, zoneTime: 40, uncontestedScore: 30, kills: 1, damageDealt: 300, finalHP: 80, destroyed: false },
    { robotId: 3, robotName: 'Bot3', placement: 3, zoneScore: 60, zoneTime: 30, uncontestedScore: 20, kills: 0, damageDealt: 200, finalHP: 60, destroyed: false },
    { robotId: 4, robotName: 'Bot4', placement: 4, zoneScore: 30, zoneTime: 10, uncontestedScore: 5, kills: 0, damageDealt: 100, finalHP: 0, destroyed: true },
    { robotId: 5, robotName: 'Bot5', placement: 5, zoneScore: 10, zoneTime: 5, uncontestedScore: 0, kills: 0, damageDealt: 50, finalHP: 0, destroyed: true },
  ]),
  KOTH_MATCH_DEFAULTS: {
    scoreThreshold: 200,
    timeLimit: 150,
    zoneRadius: 50,
    arenaRadius: 200,
  },
}));

jest.mock('../src/services/battle/combatMessageGenerator', () => ({
  CombatMessageGenerator: {
    buildKothBattleLog: jest.fn().mockReturnValue({ events: [] }),
  },
}));

// Real zstd runs on libuv's thread pool, which fake timers cannot fast-forward:
// `runAllTimersAsync` would return while a compression is in flight and the
// throttle delays after it would then elapse in real time.
jest.mock('../src/services/battle/battleLogCodec', () => ({
  encodeBattleLog: jest.fn(async () => ({ battleLogZst: new Uint8Array(), battleLogMeta: {} })),
}));

jest.mock('../src/services/battle/battlePostCombat', () => ({
  logBattleAuditEvent: jest.fn().mockResolvedValue(undefined),
  checkAndAwardAchievements: jest.fn().mockResolvedValue([]),
  updateRobotCombatStats: jest.fn().mockResolvedValue(undefined),
  awardCreditsWithLedger: jest.fn().mockResolvedValue(undefined),
  awardPrestigeToUser: jest.fn().mockResolvedValue(undefined),
  awardBattleStreamingRevenue: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('../src/services/economy/streamingRevenueService', () => ({
  calculateStreamingRevenueBatch: jest.fn().mockResolvedValue(new Map()),
}));

jest.mock('../src/services/standings/standingsService', () => ({
  __esModule: true,
  default: { awardKothPoints: jest.fn().mockResolvedValue(undefined) },
}));

jest.mock('../src/services/tuning-pool', () => ({
  getTuningBonusesBatch: jest.fn().mockResolvedValue(new Map()),
}));

// Combat preparation folds weapons and refinements into effective stats. The
// robot fixtures here are deliberately minimal, so stub it rather than grow them.
jest.mock('../src/utils/robotCalculations', () => ({
  prepareRobotForCombat: jest.fn(),
}));

// Returning null skips the battle_summaries write, which this suite does not assert on.
jest.mock('../src/services/battle/battleSummaryComputer', () => ({
  computeBattleSummary: jest.fn().mockReturnValue(null),
}));

jest.mock('../src/services/battle/baseOrchestrator', () => ({
  getCurrentCycleNumber: jest.fn().mockResolvedValue(1),
}));

// ─── Import after mocks ─────────────────────────────────────────────
//
// Loaded through `require` rather than `import` on purpose. The four throttle
// constants are module-level and gated on production:
//
//   const MATCH_THROTTLE_MS = process.env.NODE_ENV === 'production' ? 500 : 0;
//
// so the delays this suite exists to measure are all 0 under `NODE_ENV=test`.
// An ES import is hoisted above any statement, which is why the environment has
// to be set around a require instead. It is restored on the next line so the
// setting cannot leak to another suite sharing this worker.
const previousNodeEnv = process.env.NODE_ENV;
process.env.NODE_ENV = 'production';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { executeScheduledKothBattles } = require('../src/services/koth/kothBattleOrchestrator') as
  typeof import('../src/services/koth/kothBattleOrchestrator');
const {
  awardBattleStreamingRevenue,
  awardCreditsWithLedger,
} = jest.requireMock('../src/services/battle/battlePostCombat') as {
  awardBattleStreamingRevenue: jest.Mock;
  awardCreditsWithLedger: jest.Mock;
};
const { calculateStreamingRevenueBatch } = jest.requireMock('../src/services/economy/streamingRevenueService') as {
  calculateStreamingRevenueBatch: jest.Mock;
};
const { prepareRobotForCombat } = jest.requireMock('../src/utils/robotCalculations') as {
  prepareRobotForCombat: jest.Mock;
};
const { getTuningBonusesBatch } = jest.requireMock('../src/services/tuning-pool') as {
  getTuningBonusesBatch: jest.Mock;
};
const { simulateBattleMulti } = jest.requireMock('../src/services/battle/combatSimulator') as {
  simulateBattleMulti: jest.Mock;
};
const { buildKothGameModeConfig } = jest.requireMock('../src/services/arena/kothEngine') as {
  buildKothGameModeConfig: jest.Mock;
};
process.env.NODE_ENV = previousNodeEnv;

// ─── Test helpers ────────────────────────────────────────────────────

function makeRobot(id: number, userId: number) {
  return {
    id,
    userId,
    name: `Bot${id}`,
    currentHP: 200,
    maxHP: 200,
    currentShield: 50,
    maxShield: 50,
    elo: 1000,
    mainWeapon: { weapon: { id: 1, name: 'Laser' } },
    offhandWeapon: null,
  };
}

/**
 * A `scheduled_matches_v2` row as the orchestrator reads it: participants carry
 * `participantId`, not `robotId`, and `isByeMatch` must be present because a bye
 * short-circuits combat entirely (Spec #49).
 */
function makeMatch(id: number, robotIds: number[]) {
  return {
    id,
    matchType: 'koth',
    scheduledFor: new Date(),
    status: 'scheduled',
    battleId: null,
    isByeMatch: false,
    scoreThreshold: null,
    timeLimit: null,
    zoneRadius: 7 as number | null,
    leagueType: 'silver',
    leagueInstanceId: 'silver_2',
    createdAt: new Date(),
    participants: robotIds.map((participantId, i) => ({
      id: id * 100 + i,
      participantId,
    })),
  };
}

/** Set up findFirst to return matches from a queue, then null when exhausted */
function setupMatchQueue(matches: ReturnType<typeof makeMatch>[]): void {
  const queue = [...matches];
  mockPrisma.scheduledMatch.count.mockResolvedValue(matches.length);
  mockPrisma.scheduledMatch.findFirst.mockImplementation(() => {
    return Promise.resolve(queue.shift() ?? null);
  });
}

// ─── Tests ───────────────────────────────────────────────────────────

describe('KotH Orchestrator Throttling', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers({ advanceTimers: true });

    const robots = [1, 2, 3, 4, 5].map(id => makeRobot(id, id));

    mockPrisma.robot.findMany.mockResolvedValue(robots);
    mockPrisma.robot.findUnique.mockImplementation(({ where }: { where: { id: number } }) => {
      const r = robots.find(r => r.id === where.id);
      return Promise.resolve(r ?? null);
    });
    mockPrisma.battle.create.mockResolvedValue({ id: 100 });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('writes the match tier and league instance on the battle row', async () => {
    setupMatchQueue([makeMatch(1, [1, 2, 3, 4, 5])]);

    const promise = executeScheduledKothBattles();
    await jest.runAllTimersAsync();
    await promise;

    expect(mockPrisma.battle.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ battleType: 'koth', leagueType: 'silver', leagueInstanceId: 'silver_2' }),
    }));
  });

  it('should apply throttle delay between matches', async () => {
    setupMatchQueue([makeMatch(1, [1, 2, 3, 4, 5]), makeMatch(2, [1, 2, 3, 4, 5])]);

    const timestamps: number[] = [];
    mockPrisma.battle.create.mockImplementation(() => {
      timestamps.push(Date.now());
      return Promise.resolve({ id: 100 + timestamps.length });
    });

    const promise = executeScheduledKothBattles();
    await jest.runAllTimersAsync();
    const summary = await promise;

    expect(summary.successfulMatches).toBe(2);
    expect(summary.failedMatches).toBe(0);
    expect(timestamps).toHaveLength(2);
    // Optimized: 500ms between matches (was 2000ms)
    expect(timestamps[1] - timestamps[0]).toBeGreaterThanOrEqual(500);
  });

  it('should not throttle before the first match', async () => {
    setupMatchQueue([makeMatch(1, [1, 2, 3, 4, 5])]);

    const startTime = Date.now();
    let battleCreateTime = 0;
    mockPrisma.battle.create.mockImplementation(() => {
      battleCreateTime = Date.now();
      return Promise.resolve({ id: 100 });
    });

    const promise = executeScheduledKothBattles();
    await jest.runAllTimersAsync();
    await promise;

    // Should start immediately without throttle
    expect(battleCreateTime - startTime).toBeLessThan(500);
  });

  // #517: each participant is prepared exactly once, with its own tuning, before simulation.
  it('should prepare each participant exactly once with its tuning before simulating', async () => {
    setupMatchQueue([makeMatch(1, [1, 2, 3, 4, 5])]);
    getTuningBonusesBatch.mockResolvedValueOnce(new Map([[4, { armorPlating: 2 }]]));

    const promise = executeScheduledKothBattles();
    await jest.runAllTimersAsync();
    await promise;

    const preparedIds = prepareRobotForCombat.mock.calls.map(([robot]) => (robot as { id: number }).id).sort();
    expect(preparedIds).toEqual([1, 2, 3, 4, 5]);
    expect(prepareRobotForCombat).toHaveBeenCalledWith(expect.objectContaining({ id: 4 }), { armorPlating: 2 });
    expect(prepareRobotForCombat).toHaveBeenCalledWith(expect.objectContaining({ id: 1 }), {});
    expect(Math.max(...prepareRobotForCombat.mock.invocationCallOrder))
      .toBeLessThan(simulateBattleMulti.mock.invocationCallOrder[0]);
  });

  it('should use batched createMany for BattleParticipant records', async () => {
    setupMatchQueue([makeMatch(1, [1, 2, 3, 4, 5])]);
    mockPrisma.battle.create.mockResolvedValue({ id: 100 });

    const promise = executeScheduledKothBattles();
    await jest.runAllTimersAsync();
    await promise;

    // Should use createMany (batched) instead of individual create calls
    expect(mockPrisma.battleParticipant.createMany).toHaveBeenCalledTimes(1);
    expect(mockPrisma.battleParticipant.create).not.toHaveBeenCalled();
  });

  it('should not query facilities or calculate repair costs (redundant repair removed)', async () => {
    setupMatchQueue([makeMatch(1, [1, 2, 3, 4, 5])]);
    mockPrisma.battle.create.mockResolvedValue({ id: 100 });

    const promise = executeScheduledKothBattles();
    await jest.runAllTimersAsync();
    await promise;

    expect(mockPrisma.facility.findMany).not.toHaveBeenCalled();
  });

  it('should use batched transactions for currency updates', async () => {
    setupMatchQueue([makeMatch(1, [1, 2, 3, 4, 5])]);
    mockPrisma.battle.create.mockResolvedValue({ id: 100 });

    const promise = executeScheduledKothBattles();
    await jest.runAllTimersAsync();
    await promise;

    // Should use $transaction for batched updates
    expect(mockPrisma.$transaction).toHaveBeenCalled();
  });

  it('should cancel a failed match through the failure policy and never reset it to scheduled', async () => {
    const matches = [makeMatch(1, [1, 2, 3, 4, 5]), makeMatch(2, [1, 2, 3, 4, 5])];
    const queue = [...matches];
    mockPrisma.scheduledMatch.count.mockResolvedValue(2);
    mockPrisma.scheduledMatch.findFirst.mockImplementation(() => {
      return Promise.resolve(queue.shift() ?? null);
    });
    mockPrisma.scheduledMatch.updateMany.mockResolvedValue({ count: 1 });

    // First match: the engine throws. Second match: normal.
    simulateBattleMulti.mockImplementationOnce(() => {
      throw new Error('engine exploded');
    });
    mockPrisma.battle.create.mockResolvedValue({ id: 100 });

    const promise = executeScheduledKothBattles();
    await jest.runAllTimersAsync();
    const summary = await promise;

    expect(summary.successfulMatches).toBe(1);
    expect(summary.failedMatches).toBe(1);
    expect(summary.errors[0]).toContain('engine exploded');

    // Rule 7: the failed match is cancelled (conditional write), never marked
    // 'error' and never reset to 'scheduled' for a retry.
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

  // #522: the radius is written at scheduling; the orchestrator has no fallback.
  it('should simulate with the scheduled zone radius', async () => {
    setupMatchQueue([makeMatch(1, [1, 2, 3, 4, 5])]);

    const promise = executeScheduledKothBattles();
    await jest.runAllTimersAsync();
    await promise;

    expect(buildKothGameModeConfig).toHaveBeenCalledWith(expect.objectContaining({ zoneRadius: 7 }));
  });

  it('should fail a KotH match without a zone radius before simulating', async () => {
    setupMatchQueue([{ ...makeMatch(1, [1, 2, 3, 4, 5]), zoneRadius: null }]);
    mockPrisma.scheduledMatch.updateMany.mockResolvedValue({ count: 1 });

    const promise = executeScheduledKothBattles();
    await jest.runAllTimersAsync();
    const summary = await promise;

    expect(summary.successfulMatches).toBe(0);
    expect(summary.failedMatches).toBe(1);
    expect(summary.errors[0]).toContain('KotH match has no zone radius');
    expect(simulateBattleMulti).not.toHaveBeenCalled();
  });

  it('should never re-fetch a match whose cancel write failed in the same run', async () => {
    // A queue that honours the where clause: a failed match stays 'scheduled'.
    const rows = [makeMatch(1, [1, 2, 3, 4, 5]), makeMatch(2, [1, 2, 3, 4, 5])];
    mockPrisma.scheduledMatch.count.mockResolvedValue(2);
    mockPrisma.scheduledMatch.findFirst.mockImplementation(
      (args: { where: { id?: { notIn?: number[] } } }) => {
        const excluded = args.where.id?.notIn ?? [];
        return Promise.resolve(rows.find(r => r.status === 'scheduled' && !excluded.includes(r.id)) ?? null);
      },
    );
    const policy = jest.requireActual('../src/services/battle/matchFailurePolicy') as
      typeof import('../src/services/battle/matchFailurePolicy');
    const failureSpy = jest
      .spyOn(policy, 'handleMatchFailure')
      .mockResolvedValue({ cancelled: false, errorSummary: 'KOTH_ERROR: boom' });

    simulateBattleMulti.mockImplementationOnce(() => {
      throw new Error('boom');
    });
    mockPrisma.battle.create.mockResolvedValue({ id: 100 });
    rows[1].status = 'scheduled';

    const promise = executeScheduledKothBattles();
    await jest.runAllTimersAsync();
    const summary = await promise;

    expect(failureSpy).toHaveBeenCalledTimes(1);
    expect(failureSpy).toHaveBeenCalledWith(expect.objectContaining({ ref: { source: 'scheduled_match', id: 1 } }));
    expect(summary.failedMatches).toBe(1);
    expect(summary.successfulMatches).toBe(1);
    expect(mockPrisma.scheduledMatch.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ id: { notIn: [1] } }) }),
    );
    failureSpy.mockRestore();
  });

  it('should fetch matches one at a time, not all at once', async () => {
    setupMatchQueue([makeMatch(1, [1, 2, 3, 4, 5]), makeMatch(2, [1, 2, 3, 4, 5])]);
    mockPrisma.battle.create.mockResolvedValue({ id: 100 });

    const promise = executeScheduledKothBattles();
    await jest.runAllTimersAsync();
    await promise;

    // Should use findFirst (one at a time), not findMany (all at once)
    expect(mockPrisma.scheduledMatch.findFirst).toHaveBeenCalled();
    expect(mockPrisma.scheduledMatch.count).toHaveBeenCalledTimes(1);
  });

  it('should apply longer batch cooldown after every 10 matches', async () => {
    const matches = Array.from({ length: 12 }, (_, i) => makeMatch(i + 1, [1, 2, 3, 4, 5]));
    setupMatchQueue(matches);

    const timestamps: number[] = [];
    mockPrisma.battle.create.mockImplementation(() => {
      timestamps.push(Date.now());
      return Promise.resolve({ id: 100 + timestamps.length });
    });

    const promise = executeScheduledKothBattles();
    await jest.runAllTimersAsync();
    const summary = await promise;

    expect(summary.successfulMatches).toBe(12);
    expect(timestamps).toHaveLength(12);

    // After 10th match (index 10, processed % 10 === 0): 5s batch cooldown
    expect(timestamps[10] - timestamps[9]).toBeGreaterThanOrEqual(5000);

    // Normal throttle between non-batch-boundary matches: 500ms
    expect(timestamps[1] - timestamps[0]).toBeGreaterThanOrEqual(500);
    expect(timestamps[1] - timestamps[0]).toBeLessThan(5000);
  });

  it('should apply super-batch cooldown after every 20 matches for memory safety', async () => {
    const matches = Array.from({ length: 22 }, (_, i) => makeMatch(i + 1, [1, 2, 3, 4, 5]));
    setupMatchQueue(matches);

    const timestamps: number[] = [];
    mockPrisma.battle.create.mockImplementation(() => {
      timestamps.push(Date.now());
      return Promise.resolve({ id: 100 + timestamps.length });
    });

    const promise = executeScheduledKothBattles();
    await jest.runAllTimersAsync();
    const summary = await promise;

    expect(summary.successfulMatches).toBe(21);
    expect(timestamps).toHaveLength(21);

    // After 20th match: 30s super-batch cooldown for memory reclamation
    expect(timestamps[20] - timestamps[19]).toBeGreaterThanOrEqual(30000);
  });
});


describe('KotH placement financial provenance', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers({ advanceTimers: true });
    const robots = [1, 2, 3, 4, 5].map(id => makeRobot(id, id));
    mockPrisma.robot.findMany.mockResolvedValue(robots);
    mockPrisma.robot.findUnique.mockImplementation(({ where }: { where: { id: number } }) => {
      const robot = robots.find((candidate) => candidate.id === where.id);
      return Promise.resolve(robot ?? null);
    });
    mockPrisma.battle.create.mockResolvedValue({ id: 100 });
    mockPrisma.standing.findMany.mockResolvedValue([]);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('should aggregate one stable income with actual per-robot tier, placement, zone facts, and per-robot streaming', async () => {
    setupMatchQueue([makeMatch(1, [1, 2, 3, 4, 5])]);
    const robots = [
      makeRobot(1, 1),
      makeRobot(2, 1),
      makeRobot(3, 3),
      makeRobot(4, 4),
      makeRobot(5, 5),
    ];
    const streamCalculations = new Map(robots.map((robot) => [robot.id, { totalRevenue: robot.id * 10 }]));
    mockPrisma.robot.findMany.mockResolvedValueOnce(robots);
    mockPrisma.standing.findMany.mockResolvedValueOnce([
      { entityId: 1, tier: 'gold' },
      { entityId: 2, tier: 'silver' },
    ]);
    calculateStreamingRevenueBatch.mockResolvedValueOnce(streamCalculations);

    const promise = executeScheduledKothBattles();
    await jest.runAllTimersAsync();
    await promise;

    const stableAward = awardCreditsWithLedger.mock.calls.find(([userId]) => userId === 1);
    if (!stableAward) throw new Error('Expected stable-level KotH award');
    const participantRows = mockPrisma.battleParticipant.createMany.mock.calls[0][0].data as Array<{ robotId: number; credits: number }>;
    const firstCredits = participantRows.find((participant) => participant.robotId === 1)?.credits;
    const secondCredits = participantRows.find((participant) => participant.robotId === 2)?.credits;
    expect(firstCredits).toBeDefined();
    expect(secondCredits).toBeDefined();
    expect(stableAward[1]).toBe(firstCredits! + secondCredits!);
    expect(stableAward[7]).toMatchObject({
      mode: 'koth',
      tier: 'placement_aggregate',
      placement: null,
      participationFloor: 0,
      placementRewardComponents: [
        expect.objectContaining({ robotId: 1, tier: 'gold', placement: 1, credits: firstCredits, zoneScore: 100, zoneTime: 60, uncontestedScore: 50, zoneDominanceBonus: false }),
        expect.objectContaining({ robotId: 2, tier: 'silver', placement: 2, credits: secondCredits, zoneScore: 80, zoneTime: 40, uncontestedScore: 30, zoneDominanceBonus: false }),
      ],
    });
    expect((stableAward[7].placementRewardComponents as Array<{ credits: number }>).reduce((sum, component) => sum + component.credits, 0))
      .toBe(stableAward[1]);
    expect(awardCreditsWithLedger).toHaveBeenCalledTimes(4);
    expect(awardBattleStreamingRevenue).toHaveBeenCalledTimes(5);
    expect(awardBattleStreamingRevenue).toHaveBeenCalledWith(1, streamCalculations.get(1), 1, 100, 'koth', mockPrisma);
    expect(awardBattleStreamingRevenue).toHaveBeenCalledWith(1, streamCalculations.get(2), 1, 100, 'koth', mockPrisma);
  });
});