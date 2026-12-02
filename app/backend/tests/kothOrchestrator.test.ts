/**
 * Unit tests for KotH Battle Orchestrator – Edge Cases
 *
 * Tests calculateKothRewards for all placement tiers, zone dominance bonus
 * edge cases, and applyKothStatsUpdate for stat tracking correctness.
 */

import { calculateKothRewards, executeScheduledKothBattles } from '../src/services/koth/kothBattleOrchestrator';
import prisma from '../src/lib/prisma';
import { resolvePlacementBye } from '../src/services/scheduling/thinInstanceByes';

// The executor test below drives the bye branch only, so the database and the
// bye writer are mocked; the reward and stat tests are pure.
jest.mock('../src/lib/prisma', () => ({
  __esModule: true,
  default: {
    scheduledMatch: { count: jest.fn(), findFirst: jest.fn(), updateMany: jest.fn() },
  },
}));
jest.mock('../src/services/scheduling/thinInstanceByes', () => ({
  resolvePlacementBye: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('../src/config/logger', () => ({
  __esModule: true,
  default: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
}));

// ─── Pure helper replicating updateKothRobotStats logic ─────────────

interface KothRobotStats {
  kothWins: number;
  kothMatches: number;
  kothTotalZoneScore: number;
  kothTotalZoneTime: number;
  kothKills: number;
  kothBestPlacement: number | null;
  kothCurrentWinStreak: number;
  kothBestWinStreak: number;
}

function applyKothStatsUpdate(
  current: KothRobotStats,
  placement: number,
  zoneScore: number,
  zoneTime: number,
  kills: number,
  isWinner: boolean,
): KothRobotStats {
  const newWinStreak = isWinner ? current.kothCurrentWinStreak + 1 : 0;
  const newBestStreak = isWinner
    ? Math.max(current.kothBestWinStreak, newWinStreak)
    : current.kothBestWinStreak;
  const newBestPlacement = current.kothBestPlacement === null
    ? placement
    : Math.min(current.kothBestPlacement, placement);

  return {
    kothWins: current.kothWins + (isWinner ? 1 : 0),
    kothMatches: current.kothMatches + 1,
    kothTotalZoneScore: current.kothTotalZoneScore + zoneScore,
    kothTotalZoneTime: current.kothTotalZoneTime + zoneTime,
    kothKills: current.kothKills + kills,
    kothBestPlacement: newBestPlacement,
    kothCurrentWinStreak: newWinStreak,
    kothBestWinStreak: newBestStreak,
  };
}

// ─── Default stats for stat-tracking tests ──────────────────────────

const FRESH_STATS: KothRobotStats = {
  kothWins: 0,
  kothMatches: 0,
  kothTotalZoneScore: 0,
  kothTotalZoneTime: 0,
  kothKills: 0,
  kothBestPlacement: null,
  kothCurrentWinStreak: 0,
  kothBestWinStreak: 0,
};

// ─── KotH Reward Calculation Tests ──────────────────────────────────

describe('KotH reward calculation', () => {

  // ── Base reward tiers ─────────────────────────────────────────

  it('1st place base rewards: 11250 credits, 8 fame, 15 prestige', () => {
    const result = calculateKothRewards(1, 100, 50, 'bronze');
    expect(result.credits).toBe(11_250);
    expect(result.fame).toBe(8);
    expect(result.prestige).toBe(15);
    expect(result.zoneDominanceBonus).toBe(false);
  });

  it('2nd place base rewards: 7875 credits, 5 fame, 8 prestige', () => {
    const result = calculateKothRewards(2, 100, 50, 'bronze');
    expect(result.credits).toBe(7_875);
    expect(result.fame).toBe(5);
    expect(result.prestige).toBe(8);
    expect(result.zoneDominanceBonus).toBe(false);
  });

  it('3rd place base rewards: 5625 credits, 3 fame, 3 prestige', () => {
    const result = calculateKothRewards(3, 100, 50, 'bronze');
    expect(result.credits).toBe(5_625);
    expect(result.fame).toBe(3);
    expect(result.prestige).toBe(3);
    expect(result.zoneDominanceBonus).toBe(false);
  });

  it('4th place participation rewards: 3937 credits, 1 fame, 0 prestige', () => {
    const result = calculateKothRewards(4, 100, 50, 'bronze');
    expect(result.credits).toBe(3_937);
    expect(result.fame).toBe(1);
    expect(result.prestige).toBe(0);
  });

  it('5th place participation rewards: 2813 credits, 1 fame, 0 prestige', () => {
    const result = calculateKothRewards(5, 100, 50, 'bronze');
    expect(result.credits).toBe(2_813);
    expect(result.fame).toBe(1);
    expect(result.prestige).toBe(0);
  });

  it('6th place participation rewards: 2250 credits, 1 fame, 0 prestige', () => {
    const result = calculateKothRewards(6, 100, 50, 'bronze');
    expect(result.credits).toBe(2_250);
    expect(result.fame).toBe(1);
    expect(result.prestige).toBe(0);
  });

  // ── Zone dominance bonus edge cases ───────────────────────────

  it('zone dominance bonus at 76% uncontested → 1.25× rewards for 1st place', () => {
    // 76/100 = 0.76 > 0.75 → bonus active
    const result = calculateKothRewards(1, 100, 76, 'bronze');
    expect(result.zoneDominanceBonus).toBe(true);
    expect(result.credits).toBe(14_062);
    expect(result.fame).toBe(10);
    expect(result.prestige).toBe(18);
  });

  it('zone dominance bonus at 74% uncontested → no bonus for 1st place', () => {
    // 74/100 = 0.74 ≤ 0.75 → no bonus
    const result = calculateKothRewards(1, 100, 74, 'bronze');
    expect(result.zoneDominanceBonus).toBe(false);
    expect(result.credits).toBe(11_250);
    expect(result.fame).toBe(8);
    expect(result.prestige).toBe(15);
  });

  it('zone dominance bonus at exactly 75% → no bonus', () => {
    // 75/100 = 0.75, threshold is strictly > 0.75
    const result = calculateKothRewards(1, 100, 75, 'bronze');
    expect(result.zoneDominanceBonus).toBe(false);
  });

  it('zone dominance with zoneScore=0 → no bonus', () => {
    const result = calculateKothRewards(1, 0, 100, 'bronze');
    expect(result.zoneDominanceBonus).toBe(false);
  });
});

// ─── KotH Stat Tracking Tests ───────────────────────────────────────

describe('KotH stat tracking (applyKothStatsUpdate)', () => {

  it('kothBestPlacement updates null→3', () => {
    const updated = applyKothStatsUpdate(FRESH_STATS, 3, 100, 60, 2, false);
    expect(updated.kothBestPlacement).toBe(3);
  });

  it('kothBestPlacement updates 3→1 (better placement)', () => {
    const stats: KothRobotStats = { ...FRESH_STATS, kothBestPlacement: 3 };
    const updated = applyKothStatsUpdate(stats, 1, 100, 60, 2, true);
    expect(updated.kothBestPlacement).toBe(1);
  });

  it('kothBestPlacement does NOT update 1→3 (worse placement)', () => {
    const stats: KothRobotStats = { ...FRESH_STATS, kothBestPlacement: 1 };
    const updated = applyKothStatsUpdate(stats, 3, 100, 60, 2, false);
    expect(updated.kothBestPlacement).toBe(1);
  });

  it('kothCurrentWinStreak increments on wins', () => {
    let stats: KothRobotStats = { ...FRESH_STATS };
    stats = applyKothStatsUpdate(stats, 1, 100, 60, 2, true);
    expect(stats.kothCurrentWinStreak).toBe(1);
    stats = applyKothStatsUpdate(stats, 1, 100, 60, 2, true);
    expect(stats.kothCurrentWinStreak).toBe(2);
    stats = applyKothStatsUpdate(stats, 1, 100, 60, 2, true);
    expect(stats.kothCurrentWinStreak).toBe(3);
  });

  it('kothCurrentWinStreak resets on non-win', () => {
    let stats: KothRobotStats = { ...FRESH_STATS };
    stats = applyKothStatsUpdate(stats, 1, 100, 60, 2, true);
    stats = applyKothStatsUpdate(stats, 1, 100, 60, 2, true);
    expect(stats.kothCurrentWinStreak).toBe(2);
    stats = applyKothStatsUpdate(stats, 3, 100, 60, 2, false);
    expect(stats.kothCurrentWinStreak).toBe(0);
  });

  it('kothBestWinStreak tracks all-time best', () => {
    let stats: KothRobotStats = { ...FRESH_STATS };
    // Win 3 in a row
    stats = applyKothStatsUpdate(stats, 1, 100, 60, 2, true);
    stats = applyKothStatsUpdate(stats, 1, 100, 60, 2, true);
    stats = applyKothStatsUpdate(stats, 1, 100, 60, 2, true);
    expect(stats.kothBestWinStreak).toBe(3);
    // Lose one
    stats = applyKothStatsUpdate(stats, 4, 50, 30, 0, false);
    expect(stats.kothBestWinStreak).toBe(3);
    expect(stats.kothCurrentWinStreak).toBe(0);
    // Win 2 in a row — best streak stays at 3
    stats = applyKothStatsUpdate(stats, 1, 100, 60, 2, true);
    stats = applyKothStatsUpdate(stats, 1, 100, 60, 2, true);
    expect(stats.kothBestWinStreak).toBe(3);
    expect(stats.kothCurrentWinStreak).toBe(2);
  });
});

// ─── KotH bye tier (R6) ─────────────────────────────────────────────

describe('KotH thin-instance bye tier', () => {
  it('pays the bye at the scheduled match tier, not the bronze default', async () => {
    const db = prisma as unknown as {
      scheduledMatch: { count: jest.Mock; findFirst: jest.Mock };
    };
    db.scheduledMatch.count.mockResolvedValue(1);
    db.scheduledMatch.findFirst
      .mockResolvedValueOnce({
        id: 77,
        matchType: 'koth',
        status: 'scheduled',
        scheduledFor: new Date(),
        battleId: null,
        isByeMatch: true,
        leagueType: 'gold',
        leagueInstanceId: 'gold_1',
        scoreThreshold: null,
        timeLimit: null,
        zoneRadius: null,
        createdAt: new Date(),
        participants: [
          { id: 1, scheduledMatchId: 77, participantType: 'robot', participantId: 501, slot: 1 },
          { id: 2, scheduledMatchId: 77, participantType: 'robot', participantId: 502, slot: 2 },
        ],
      })
      .mockResolvedValue(null);

    const summary = await executeScheduledKothBattles();

    expect(summary.byeMatches).toBe(1);
    expect(resolvePlacementBye).toHaveBeenCalledWith(77, 'koth', [501, 502], 'gold', 'gold_1');
  });
});
