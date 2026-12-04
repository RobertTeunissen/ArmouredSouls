/**
 * Property-Based Tests for CycleSnapshotService
 * 
 * Tests universal properties that should hold across all valid inputs
 * Uses fast-check for property-based testing
 */

import prisma from '../src/lib/prisma';
import type { Robot, User } from '../generated/prisma';
import fc from 'fast-check';
import { EventLogger } from '../src/services/common/eventLogger';
import { EventType } from '../src/services/common/auditEventTypes';
import { CycleSnapshotService } from '../src/services/cycle/cycleSnapshotService';
import { battleLogFixture } from './helpers/battleLogFixture';

const eventLogger = new EventLogger();
const cycleSnapshotService = new CycleSnapshotService();

/**
 * Emit the `battle_complete` audit events a cycle snapshot is actually built from.
 *
 * `CycleSnapshotService` aggregates ENTIRELY from `audit_logs`: `aggregateRobotMetrics` and
 * `aggregateStableMetrics` both read `battle_complete` events for the cycle and never touch
 * `battles` or `battle_participants`. These properties created battle rows and then asserted
 * the snapshot reflected them, so `snapshot.robotMetrics.find(...)` returned `undefined` and
 * the failure read "expect(received).toBeDefined() / Received: undefined".
 *
 * `battleId` is passed through so the service can pair the two sides and derive
 * `damageReceived`, which is what the production path does via `logBattleAuditEvent`.
 */
async function logBattleCompleteEvents(
  cycleNumber: number,
  battleId: number,
  userId: number,
  sides: Array<{
    robotId: number;
    result: 'win' | 'loss' | 'draw';
    damageDealt: number;
    credits: number;
    eloChange: number;
    fame: number;
    prestige: number;
    streamingRevenue?: number;
    destroyed?: boolean;
  }>,
): Promise<void> {
  for (const side of sides) {
    await eventLogger.logEvent(
      cycleNumber,
      EventType.BATTLE_COMPLETE,
      {
        result: side.result,
        damageDealt: side.damageDealt,
        credits: side.credits,
        eloChange: side.eloChange,
        fame: side.fame,
        prestige: side.prestige,
        streamingRevenue: side.streamingRevenue ?? 0,
        destroyed: side.destroyed ?? false,
      },
      { userId, robotId: side.robotId, battleId },
    );
  }
}

// Test data setup helpers
const testUsers: Map<number, User> = new Map();
const testRobots: Map<number, Robot> = new Map();
const robotIdMapping: Map<number, number> = new Map(); // Maps test robot ID to actual DB robot ID

async function ensureTestUser(userId: number): Promise<User> {
  if (!testUsers.has(userId)) {
    const user = await prisma.user.create({
      data: {
        username: `test_user_${userId}_${Date.now()}`,
        passwordHash: 'test_hash',
        currency: 100000,
        prestige: 1000,
      },
    });
    testUsers.set(userId, user);
  }
  return testUsers.get(userId)!;
}

async function ensureTestRobot(robotId: number, userId: number): Promise<Robot> {
  if (!testRobots.has(robotId)) {
    // Ensure user exists first
    const user = await ensureTestUser(userId);
    
    // Find or create a weapon
    let weapon = await prisma.weapon.findFirst();
    if (!weapon) {
      // Create a basic weapon for testing
      weapon = await prisma.weapon.create({
        data: {
          name: 'Test Weapon',
          weaponType: 'melee',
          damageType: 'kinetic',
          baseDamage: 50,
          cooldown: 1000,
          cost: 1000,
          handsRequired: 'one',
          loadoutType: 'any',
          rangeBand: 'melee',
        },
      });
    }
    
    // Create weapon inventory for the user
    const weaponInventory = await prisma.weaponInventory.create({
      data: {
        user: { connect: { id: user.id } },
        weapon: { connect: { id: weapon.id } },
        pricePaid: 0,
      },
    });
    
    const robot = await prisma.robot.create({
      data: {
        name: `TestRobot${robotId}`,
        user: { connect: { id: user.id } },
        mainWeapon: { connect: { id: weaponInventory.id } },
        currentHP: 1000,
        maxHP: 1000,
        currentShield: 100,
        maxShield: 100,
        elo: 1500,
        fame: 100,
      },
    });
    testRobots.set(robotId, robot);
    robotIdMapping.set(robotId, robot.id); // Track the mapping
  }
  return testRobots.get(robotId)!;
}

describe('CycleSnapshotService Property-Based Tests', () => {
  afterEach(async () => {
    // Clean up after each test in correct dependency order
    await prisma.cycleSnapshot.deleteMany({});
    await prisma.auditLog.deleteMany({});
    await prisma.battle.deleteMany({});
    await prisma.scheduledMatch.deleteMany({});
    await prisma.robot.deleteMany({});
    await prisma.weaponInventory.deleteMany({});
    await prisma.user.deleteMany({});
    // Don't delete weapons - they're seed data
    
    // Clear test data caches
    testUsers.clear();
    testRobots.clear();
    robotIdMapping.clear();
  });

  beforeEach(async () => {
    // Clear test data caches
    testUsers.clear();
    testRobots.clear();
    robotIdMapping.clear();
    
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  /**
   * Property 4: Cycle Snapshot Consistency
   * 
   * **Validates: Requirements 10.1, 10.5**
   * 
   * For any completed cycle, the cycle snapshot's aggregated metrics should match 
   * the sum of individual event values from the audit log for that cycle.
   */
  describe('Property 4: Cycle Snapshot Consistency', () => {
    it('should aggregate stable metrics correctly from audit log events', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.integer({ min: 1, max: 100 }), // cycleNumber
          fc.array(
            fc.record({
              userId: fc.integer({ min: 1, max: 10 }),
              merchandising: fc.integer({ min: 0, max: 5000 }),
              streaming: fc.integer({ min: 0, max: 3000 }),
              operatingCosts: fc.integer({ min: 0, max: 2000 }),
            }),
            { minLength: 1, maxLength: 10 }
          ),
          async (cycleNumber, userIncomeData) => {
            // Clear any existing data for this cycle
            await prisma.cycleSnapshot.deleteMany({ where: { cycleNumber } });
            await prisma.auditLog.deleteMany({ where: { cycleNumber } });
            await prisma.battle.deleteMany({});

            // Log cycle start and end events
            const cycleStartTime = new Date();
            await eventLogger.logCycleStart(cycleNumber, 'manual');
            
            // Log passive income and operating costs for each user
            for (const data of userIncomeData) {
              await eventLogger.logPassiveIncome(
                cycleNumber,
                data.userId,
                data.merchandising,
                data.streaming,
                5, // facilityLevel
                1000, // prestige
                50, // winLossModeBattles
                200 // totalFame
              );
              
              await eventLogger.logOperatingCosts(
                cycleNumber,
                data.userId,
                [{ facilityType: 'training_academy', level: 1, cost: data.operatingCosts }],
                data.operatingCosts
              );
            }
            
            // Log cycle complete
            const cycleEndTime = new Date();
            const duration = cycleEndTime.getTime() - cycleStartTime.getTime();
            await eventLogger.logCycleComplete(cycleNumber, duration);

            // Create snapshot
            const snapshot = await cycleSnapshotService.createSnapshot(cycleNumber);

            // Verify snapshot consistency
            expect(snapshot).toBeDefined();
            expect(snapshot.cycleNumber).toBe(cycleNumber);

            // Group user data by userId to calculate expected values
            const expectedMetrics = new Map<number, {
              merchandising: number;
              streaming: number;
              operatingCosts: number;
              netProfit: number;
            }>();

            for (const data of userIncomeData) {
              if (!expectedMetrics.has(data.userId)) {
                expectedMetrics.set(data.userId, {
                  merchandising: 0,
                  streaming: 0,
                  operatingCosts: 0,
                  netProfit: 0,
                });
              }
              const metrics = expectedMetrics.get(data.userId)!;
              metrics.merchandising += data.merchandising;
              metrics.streaming += data.streaming;
              metrics.operatingCosts += data.operatingCosts;
              metrics.netProfit += data.merchandising + data.streaming - data.operatingCosts;
            }

            // Property: Snapshot stable metrics should match aggregated event data
            for (const [userId, expected] of expectedMetrics) {
              const stableMetric = snapshot.stableMetrics.find(m => m.userId === userId);
              expect(stableMetric).toBeDefined();
              
              expect(stableMetric!.merchandisingIncome).toBe(expected.merchandising);
              expect(stableMetric!.streamingIncome).toBe(expected.streaming);
              expect(stableMetric!.operatingCosts).toBe(expected.operatingCosts);
              expect(stableMetric!.netProfit).toBe(expected.netProfit);
            }
          }
        ),
        { numRuns: 25 }
      );
    });

    it('should aggregate robot metrics correctly from battle data', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.integer({ min: 1, max: 100 }), // cycleNumber
          fc.array(
            fc.record({
              robot1Id: fc.integer({ min: 1, max: 20 }),
              robot2Id: fc.integer({ min: 21, max: 40 }), // Ensure different from robot1
              userId: fc.integer({ min: 1, max: 10 }),
              robot1DamageDealt: fc.integer({ min: 0, max: 1000 }),
              robot2DamageDealt: fc.integer({ min: 0, max: 1000 }),
              robot1ELOChange: fc.integer({ min: -50, max: 50 }),
              robot2ELOChange: fc.integer({ min: -50, max: 50 }),
              robot1FameAwarded: fc.integer({ min: 0, max: 100 }),
              robot2FameAwarded: fc.integer({ min: 0, max: 100 }),
              winnerIndex: fc.integer({ min: 0, max: 2 }), // 0=robot1, 1=robot2, 2=draw
              winnerReward: fc.integer({ min: 100, max: 1000 }),
              loserReward: fc.integer({ min: 50, max: 500 }),
              robot1RepairCost: fc.integer({ min: 0, max: 500 }),
              robot2RepairCost: fc.integer({ min: 0, max: 500 }),
              robot1PrestigeAwarded: fc.integer({ min: 0, max: 50 }),
              robot2PrestigeAwarded: fc.integer({ min: 0, max: 50 }),
            }),
            { minLength: 1, maxLength: 20 }
          ),
          async (cycleNumber, battles) => {
            // Clear any existing data for this cycle
            await prisma.cycleSnapshot.deleteMany({ where: { cycleNumber } });
            await prisma.auditLog.deleteMany({ where: { cycleNumber } });
            await prisma.battle.deleteMany({});

            // Log cycle start
            const cycleStartTime = new Date();
            await eventLogger.logCycleStart(cycleNumber, 'manual');

            // Small delay to ensure battles are created after cycle start
            await new Promise(resolve => setTimeout(resolve, 10));

            // Create battles in database
            const createdBattles = [];
            for (const battle of battles) {
              // Ensure user and robots exist
              const user = await ensureTestUser(battle.userId);
              const robot1 = await ensureTestRobot(battle.robot1Id, battle.userId);
              const robot2 = await ensureTestRobot(battle.robot2Id, battle.userId);
              
              const winnerId = battle.winnerIndex === 0 ? robot1.id : 
                              battle.winnerIndex === 1 ? robot2.id : null;
              
              const createdBattle = await prisma.battle.create({
                data: {
                  // No `robot1` / `robot2` relations: Spec #43 dropped both columns. The
                  // `participants` rows below ARE the identity of the two sides.
                  winnerId,
                  winnerReward: battle.winnerReward,
                  loserReward: battle.loserReward,
                  ...battleLogFixture({}),
                  durationSeconds: 60,
                  battleType: 'league',
                  leagueType: 'bronze',
                  participants: {
                    create: [
                      // `damageDealt`, `fameAwarded` and `prestigeAwarded` are written
                      // here as well as into the audit events below. The expectation block
                      // reads them off these participant rows, and they used to be omitted
                      // — so they defaulted to 0 and the expected metrics were 0 for every
                      // generated input, disagreeing with the events the snapshot is built
                      // from. The two records describe one battle and must agree.
                      { robotId: robot1.id, team: 1, credits: battle.winnerReward || 0, eloBefore: 1200, eloAfter: 1200 + battle.robot1ELOChange, finalHP: 50, damageDealt: battle.robot1DamageDealt, fameAwarded: battle.robot1FameAwarded, prestigeAwarded: battle.robot1PrestigeAwarded },
                      { robotId: robot2.id, team: 2, credits: battle.loserReward || 0, eloBefore: 1200, eloAfter: 1200 + battle.robot2ELOChange, finalHP: 0, damageDealt: battle.robot2DamageDealt, fameAwarded: battle.robot2FameAwarded, prestigeAwarded: battle.robot2PrestigeAwarded },
                    ],
                  },
                },
                include: { participants: true },
              });
              createdBattles.push(createdBattle);

              const r1Result = winnerId === robot1.id ? 'win' : winnerId === null ? 'draw' : 'loss';
              const r2Result = winnerId === robot2.id ? 'win' : winnerId === null ? 'draw' : 'loss';
              await logBattleCompleteEvents(cycleNumber, createdBattle.id, user.id, [
                {
                  robotId: robot1.id,
                  result: r1Result,
                  damageDealt: battle.robot1DamageDealt,
                  credits: r1Result === 'win' ? (battle.winnerReward || 0) : (battle.loserReward || 0),
                  eloChange: battle.robot1ELOChange,
                  fame: battle.robot1FameAwarded,
                  prestige: battle.robot1PrestigeAwarded,
                },
                {
                  robotId: robot2.id,
                  result: r2Result,
                  damageDealt: battle.robot2DamageDealt,
                  credits: r2Result === 'win' ? (battle.winnerReward || 0) : (battle.loserReward || 0),
                  eloChange: battle.robot2ELOChange,
                  fame: battle.robot2FameAwarded,
                  prestige: battle.robot2PrestigeAwarded,
                },
              ]);
            }

            // Log cycle complete
            const cycleEndTime = new Date();
            const duration = cycleEndTime.getTime() - cycleStartTime.getTime();
            await eventLogger.logCycleComplete(cycleNumber, duration);

            // Create snapshot
            const snapshot = await cycleSnapshotService.createSnapshot(cycleNumber);

            // Calculate expected robot metrics
            const expectedRobotMetrics = new Map<number, {
              battlesParticipated: number;
              wins: number;
              losses: number;
              draws: number;
              damageDealt: number;
              damageReceived: number;
              creditsEarned: number;
              fameChange: number;
              eloChange: number;
            }>();

            const initMetric = () => ({
              battlesParticipated: 0,
              wins: 0,
              losses: 0,
              draws: 0,
              damageDealt: 0,
              damageReceived: 0,
              creditsEarned: 0,
              fameChange: 0,
              eloChange: 0,
            });

            for (const createdBattle of createdBattles) {
              const p1 = createdBattle.participants.find((p) => p.team === 1);
              const p2 = createdBattle.participants.find((p) => p.team === 2);
              const robot1Id = p1?.robotId;
              const robot2Id = p2?.robotId;
              const robot1DamageDealt = p1?.damageDealt || 0;
              const robot2DamageDealt = p2?.damageDealt || 0;
              const robot1FameAwarded = p1?.fameAwarded || 0;
              const robot2FameAwarded = p2?.fameAwarded || 0;

              // Robot 1 metrics
              if (robot1Id && !expectedRobotMetrics.has(robot1Id)) {
                expectedRobotMetrics.set(robot1Id, initMetric());
              }
              if (robot1Id) {
                const robot1Metric = expectedRobotMetrics.get(robot1Id)!;
                robot1Metric.battlesParticipated++;
                robot1Metric.damageDealt += robot1DamageDealt;
                robot1Metric.damageReceived += robot2DamageDealt;
                robot1Metric.eloChange += (p1?.eloAfter ?? 0) - (p1?.eloBefore ?? 0);
                robot1Metric.fameChange += robot1FameAwarded;
                
                if (createdBattle.winnerId === robot1Id) {
                  robot1Metric.wins++;
                  robot1Metric.creditsEarned += createdBattle.winnerReward || 0;
                } else if (createdBattle.winnerId === null) {
                  robot1Metric.draws++;
                  robot1Metric.creditsEarned += createdBattle.loserReward || 0;
                } else {
                  robot1Metric.losses++;
                  robot1Metric.creditsEarned += createdBattle.loserReward || 0;
                }
              }

              // Robot 2 metrics
              if (robot2Id && !expectedRobotMetrics.has(robot2Id)) {
                expectedRobotMetrics.set(robot2Id, initMetric());
              }
              if (robot2Id) {
                const robot2Metric = expectedRobotMetrics.get(robot2Id)!;
                robot2Metric.battlesParticipated++;
                robot2Metric.damageDealt += robot2DamageDealt;
                robot2Metric.damageReceived += robot1DamageDealt;
                robot2Metric.eloChange += (p2?.eloAfter ?? 0) - (p2?.eloBefore ?? 0);
                robot2Metric.fameChange += robot2FameAwarded;
                
                if (createdBattle.winnerId === robot2Id) {
                  robot2Metric.wins++;
                  robot2Metric.creditsEarned += createdBattle.winnerReward || 0;
                } else if (createdBattle.winnerId === null) {
                  robot2Metric.draws++;
                  robot2Metric.creditsEarned += createdBattle.loserReward || 0;
                } else {
                  robot2Metric.losses++;
                  robot2Metric.creditsEarned += createdBattle.loserReward || 0;
                }
              }
            }

            // Property: Snapshot robot metrics should match aggregated battle data
            for (const [robotId, expected] of expectedRobotMetrics) {
              const robotMetric = snapshot.robotMetrics.find(m => m.robotId === robotId);
              expect(robotMetric).toBeDefined();
              
              expect(robotMetric!.battlesParticipated).toBe(expected.battlesParticipated);
              expect(robotMetric!.wins).toBe(expected.wins);
              expect(robotMetric!.losses).toBe(expected.losses);
              expect(robotMetric!.draws).toBe(expected.draws);
              expect(robotMetric!.damageDealt).toBe(expected.damageDealt);
              expect(robotMetric!.damageReceived).toBe(expected.damageReceived);
              expect(robotMetric!.creditsEarned).toBe(expected.creditsEarned);
              expect(robotMetric!.eloChange).toBe(expected.eloChange);
              expect(robotMetric!.fameChange).toBe(expected.fameChange);
            }
          }
        ),
        { numRuns: 20 }
      );
    });

    it('should aggregate step durations correctly from cycle step events', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.integer({ min: 1, max: 100 }), // cycleNumber
          fc.array(
            fc.record({
              stepName: fc.constantFrom(
                'repair_robots',
                'execute_battles',
                'process_tournaments',
                'calculate_income',
                'apply_costs',
                'update_leagues',
                'refresh_matchmaking',
                'cleanup'
              ),
              duration: fc.integer({ min: 100, max: 5000 }),
            }),
            { minLength: 3, maxLength: 8 }
          ),
          async (cycleNumber, steps) => {
            // Clear any existing data for this cycle
            await prisma.cycleSnapshot.deleteMany({ where: { cycleNumber } });
            await prisma.auditLog.deleteMany({ where: { cycleNumber } });
            await prisma.battle.deleteMany({});

            // Log cycle start
            await eventLogger.logCycleStart(cycleNumber, 'manual');

            // Log step completions
            let stepNumber = 1;
            for (const step of steps) {
              await eventLogger.logCycleStepComplete(
                cycleNumber,
                step.stepName,
                stepNumber++,
                step.duration,
                { status: 'completed' }
              );
            }

            // Log cycle complete
            const totalDuration = steps.reduce((sum, s) => sum + s.duration, 0);
            await eventLogger.logCycleComplete(cycleNumber, totalDuration);

            // Create snapshot
            const snapshot = await cycleSnapshotService.createSnapshot(cycleNumber);

            // Property: Snapshot step durations should match logged step events
            // The snapshot returns all step events in order, including duplicates
            expect(snapshot.stepDurations.length).toBe(steps.length);

            for (let i = 0; i < steps.length; i++) {
              expect(snapshot.stepDurations[i].stepName).toBe(steps[i].stepName);
              expect(snapshot.stepDurations[i].duration).toBe(steps[i].duration);
            }

            // Property: Sum of step durations should approximately equal total cycle duration
            const sumOfStepDurations = snapshot.stepDurations.reduce((sum, s) => sum + s.duration, 0);
            expect(sumOfStepDurations).toBe(totalDuration);
          }
        ),
        { numRuns: 25 }
      );
    });

    it('should maintain consistency between stable metrics and battle data', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.integer({ min: 1, max: 100 }), // cycleNumber
          fc.array(
            fc.record({
              userId: fc.integer({ min: 1, max: 5 }),
              robot1Id: fc.integer({ min: 1, max: 10 }),
              robot2Id: fc.integer({ min: 11, max: 20 }),
              winnerReward: fc.integer({ min: 100, max: 1000 }),
              loserReward: fc.integer({ min: 50, max: 500 }),
              robot1RepairCost: fc.integer({ min: 0, max: 300 }),
              robot2RepairCost: fc.integer({ min: 0, max: 300 }),
              robot1PrestigeAwarded: fc.integer({ min: 0, max: 50 }),
              robot2PrestigeAwarded: fc.integer({ min: 0, max: 50 }),
            }),
            { minLength: 1, maxLength: 10 }
          ),
          async (cycleNumber, battles) => {
            // Clear any existing data for this cycle
            await prisma.cycleSnapshot.deleteMany({ where: { cycleNumber } });
            await prisma.auditLog.deleteMany({ where: { cycleNumber } });
            await prisma.battle.deleteMany({});

            // Log cycle start
            const cycleStartTime = new Date();
            await eventLogger.logCycleStart(cycleNumber, 'manual');

            // Small delay to ensure battles are created after cycle start
            await new Promise(resolve => setTimeout(resolve, 10));

            // Create battles
            for (const battle of battles) {
              // Ensure user and robots exist
              const user = await ensureTestUser(battle.userId);
              const robot1 = await ensureTestRobot(battle.robot1Id, battle.userId);
              const robot2 = await ensureTestRobot(battle.robot2Id, battle.userId);
              
              const createdBattle = await prisma.battle.create({
                data: {
                  winnerId: robot1.id, // Robot 1 always wins for simplicity
                  winnerReward: battle.winnerReward,
                  loserReward: battle.loserReward,
                  ...battleLogFixture({}),
                  durationSeconds: 60,
                  battleType: 'league',
                  leagueType: 'bronze',
                  participants: {
                    create: [
                      { robotId: robot1.id, team: 1, credits: battle.winnerReward || 0, eloBefore: 1500, eloAfter: 1520, finalHP: 50, prestigeAwarded: battle.robot1PrestigeAwarded },
                      { robotId: robot2.id, team: 2, credits: battle.loserReward || 0, eloBefore: 1500, eloAfter: 1480, finalHP: 0, prestigeAwarded: battle.robot2PrestigeAwarded },
                    ],
                  },
                },
              });

              await logBattleCompleteEvents(cycleNumber, createdBattle.id, user.id, [
                {
                  robotId: robot1.id,
                  result: 'win',
                  damageDealt: 0,
                  credits: battle.winnerReward,
                  eloChange: 20,
                  fame: 0,
                  prestige: battle.robot1PrestigeAwarded,
                },
                {
                  robotId: robot2.id,
                  result: 'loss',
                  damageDealt: 0,
                  credits: battle.loserReward,
                  eloChange: -20,
                  fame: 0,
                  prestige: battle.robot2PrestigeAwarded,
                },
              ]);
            }

            // Log cycle complete
            const cycleEndTime = new Date();
            const duration = cycleEndTime.getTime() - cycleStartTime.getTime();
            await eventLogger.logCycleComplete(cycleNumber, duration);

            // Create snapshot
            const snapshot = await cycleSnapshotService.createSnapshot(cycleNumber);

            // Calculate expected stable metrics from battles
            const expectedStableMetrics = new Map<number, {
              battlesParticipated: number;
              totalCreditsEarned: number;
              totalPrestigeEarned: number;
              cycleRepairCreditsPaid: number;
            }>();

            // Expectations are built from the generated battles, per ROBOT.
            //
            // `aggregateStableMetrics` increments `battlesParticipated` once per
            // `battle_complete` event, and there is one event per robot — its own comment
            // says "Each battle_complete event represents ONE robot's battle". Both robots
            // in this fixture belong to the same stable, so a battle contributes 2.
            //
            // The old expectation counted once per BATTLE while summing credits across both
            // robots, so it was per-battle and per-robot at the same time and could not match
            // either reading. It also derived everything from `battles` rows, which this
            // service never looks at — hence `stableMetric` coming back `undefined`.
            for (const battle of battles) {
              const userId = (await ensureTestUser(battle.userId)).id;
              if (!expectedStableMetrics.has(userId)) {
                expectedStableMetrics.set(userId, {
                  battlesParticipated: 0,
                  totalCreditsEarned: 0,
                  totalPrestigeEarned: 0,
                  cycleRepairCreditsPaid: 0,
                });
              }
              const metrics = expectedStableMetrics.get(userId)!;
              // Two robots, two events.
              metrics.battlesParticipated += 2;
              metrics.totalCreditsEarned += battle.winnerReward + battle.loserReward;
              metrics.totalPrestigeEarned += battle.robot1PrestigeAwarded + battle.robot2PrestigeAwarded;
              // No `robot_repair` events are emitted by this fixture, so nothing is charged.
              metrics.cycleRepairCreditsPaid += 0;
            }
            // Property: Snapshot stable metrics should match calculated values
            for (const [userId, expected] of expectedStableMetrics) {
              const stableMetric = snapshot.stableMetrics.find(m => m.userId === userId);
              expect(stableMetric).toBeDefined();
              
              expect(stableMetric!.battlesParticipated).toBe(expected.battlesParticipated);
              expect(stableMetric!.totalCreditsEarned).toBe(expected.totalCreditsEarned);
              expect(stableMetric!.totalPrestigeEarned).toBe(expected.totalPrestigeEarned);
              expect(stableMetric!.cycleRepairCreditsPaid).toBe(expected.cycleRepairCreditsPaid);
            }
          }
        ),
        { numRuns: 20 }
      );
    });

    it('should correctly calculate net profit including passive income and costs', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.integer({ min: 1, max: 100 }), // cycleNumber
          fc.record({
            userId: fc.integer({ min: 1, max: 10 }),
            merchandising: fc.integer({ min: 0, max: 5000 }),
            streaming: fc.integer({ min: 0, max: 3000 }),
            operatingCosts: fc.integer({ min: 0, max: 2000 }),
            battleCredits: fc.integer({ min: 0, max: 10000 }),
            repairCosts: fc.integer({ min: 0, max: 5000 }),
          }),
          async (cycleNumber, data) => {
            // Clear any existing data for this cycle
            await prisma.cycleSnapshot.deleteMany({ where: { cycleNumber } });
            await prisma.auditLog.deleteMany({ where: { cycleNumber } });
            await prisma.battle.deleteMany({});

            // Log cycle start
            const cycleStartTime = new Date();
            await eventLogger.logCycleStart(cycleNumber, 'manual');

            // Small delay to ensure battles are created after cycle start
            await new Promise(resolve => setTimeout(resolve, 10));

            // Ensure user and robots exist
            const user = await ensureTestUser(data.userId);
            const robot1 = await ensureTestRobot(1, data.userId);
            const robot2 = await ensureTestRobot(2, data.userId);

            // Create a battle to generate credits and repair costs
            const netProfitBattle = await prisma.battle.create({
              data: {
                winnerId: robot1.id,
                winnerReward: data.battleCredits,
                loserReward: 0,
                ...battleLogFixture({}),
                durationSeconds: 60,
                battleType: 'league',
                leagueType: 'bronze',
                participants: {
                  create: [
                    { robotId: robot1.id, team: 1, credits: data.battleCredits, eloBefore: 1500, eloAfter: 1520, finalHP: 50 },
                    { robotId: robot2.id, team: 2, credits: 0, eloBefore: 1500, eloAfter: 1480, finalHP: 0 },
                  ],
                },
              },
            });


            // The snapshot is an audit-log rollup: `totalCreditsEarned` comes from
            // `battle_complete` events and `cycleRepairCreditsPaid` from `robot_repair`
            // events (the Repair_Spend_Source). This fixture created a battle row and logged
            // neither, so `netProfit` was missing both the battle credits and the repair
            // charge — it read 0 where the expectation had a real figure.
            await logBattleCompleteEvents(cycleNumber, netProfitBattle.id, user.id, [
              {
                robotId: robot1.id,
                result: 'win',
                damageDealt: 0,
                credits: data.battleCredits,
                eloChange: 20,
                fame: 0,
                prestige: 0,
              },
              {
                robotId: robot2.id,
                result: 'loss',
                damageDealt: 0,
                credits: 0,
                eloChange: -20,
                fame: 0,
                prestige: 0,
              },
            ]);

            // One repair charge for the whole generated amount, on the automatic path (no
            // manual discount, so no pre-discount figure is recorded).
            await eventLogger.logRobotRepair(
              user.id,
              robot1.id,
              data.repairCosts,
              10,
              0,
              cycleNumber,
              'automatic',
            );
            // Small delay before logging passive income/costs
            await new Promise(resolve => setTimeout(resolve, 10));

            // Log passive income
            await eventLogger.logPassiveIncome(
              cycleNumber,
              user.id,
              data.merchandising,
              data.streaming,
              5,
              1000,
              50,
              200
            );

            // Log operating costs
            await eventLogger.logOperatingCosts(
              cycleNumber,
              user.id,
              [{ facilityType: 'training_academy', level: 1, cost: data.operatingCosts }],
              data.operatingCosts
            );

            // Log cycle complete
            const cycleEndTime = new Date();
            const duration = cycleEndTime.getTime() - cycleStartTime.getTime();
            await eventLogger.logCycleComplete(cycleNumber, duration);

            // Create snapshot
            const snapshot = await cycleSnapshotService.createSnapshot(cycleNumber);

            // Calculate expected net profit
            const expectedNetProfit = 
              data.battleCredits +
              data.merchandising +
              data.streaming -
              data.repairCosts -
              data.operatingCosts;

            // Property: Net profit should equal income minus expenses
            const stableMetric = snapshot.stableMetrics.find(m => m.userId === user.id);
            expect(stableMetric).toBeDefined();
            expect(stableMetric!.netProfit).toBe(expectedNetProfit);
            
            // Verify individual components
            expect(stableMetric!.totalCreditsEarned).toBe(data.battleCredits);
            expect(stableMetric!.merchandisingIncome).toBe(data.merchandising);
            expect(stableMetric!.streamingIncome).toBe(data.streaming);
            expect(stableMetric!.cycleRepairCreditsPaid).toBe(data.repairCosts);
            expect(stableMetric!.operatingCosts).toBe(data.operatingCosts);
          }
        ),
        { numRuns: 25 }
      );
    });

    it('should handle cycles with no battles gracefully', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.integer({ min: 1, max: 100 }), // cycleNumber
          fc.array(
            fc.record({
              userId: fc.integer({ min: 1, max: 10 }),
              merchandising: fc.integer({ min: 0, max: 5000 }),
              streaming: fc.integer({ min: 0, max: 3000 }),
            }),
            { minLength: 1, maxLength: 5 }
          ),
          async (cycleNumber, users) => {
            // Clear any existing data for this cycle
            await prisma.cycleSnapshot.deleteMany({ where: { cycleNumber } });
            await prisma.auditLog.deleteMany({ where: { cycleNumber } });
            await prisma.battle.deleteMany({});

            // Log cycle start
            await eventLogger.logCycleStart(cycleNumber, 'manual');

            // Log only passive income (no battles)
            for (const user of users) {
              await eventLogger.logPassiveIncome(
                cycleNumber,
                user.userId,
                user.merchandising,
                user.streaming,
                5,
                1000,
                50,
                200
              );
            }

            // Log cycle complete
            await eventLogger.logCycleComplete(cycleNumber, 1000);

            // Create snapshot
            const snapshot = await cycleSnapshotService.createSnapshot(cycleNumber);

            // Property: Snapshot should be created successfully with no battles
            expect(snapshot).toBeDefined();
            expect(snapshot.robotMetrics).toEqual([]);
            
            // Property: Stable metrics should still be calculated correctly
            // Aggregate expected values by userId (in case of duplicates)
            const expectedByUser = new Map<number, { merchandising: number; streaming: number }>();
            for (const user of users) {
              if (!expectedByUser.has(user.userId)) {
                expectedByUser.set(user.userId, { merchandising: 0, streaming: 0 });
              }
              const expected = expectedByUser.get(user.userId)!;
              expected.merchandising += user.merchandising;
              expected.streaming += user.streaming;
            }
            
            for (const [userId, expected] of expectedByUser) {
              const stableMetric = snapshot.stableMetrics.find(m => m.userId === userId);
              expect(stableMetric).toBeDefined();
              expect(stableMetric!.merchandisingIncome).toBe(expected.merchandising);
              expect(stableMetric!.streamingIncome).toBe(expected.streaming);
              expect(stableMetric!.battlesParticipated).toBe(0);
              expect(stableMetric!.totalCreditsEarned).toBe(0);
              expect(stableMetric!.cycleRepairCreditsPaid).toBe(0);
            }
          }
        ),
        { numRuns: 20 }
      );
    });
  });
});
