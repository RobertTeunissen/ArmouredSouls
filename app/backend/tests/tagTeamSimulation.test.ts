/**
 * Tag team phase flow and outcome (simulateTagTeamBattle) with a scripted
 * simulateBattle: the phases share one 300 s clock, and the outcome follows the
 * other league modes (a side wins when the opponent has no robot left; the time
 * limit or both sides running out together is a draw, without an HP tiebreak).
 *
 * Regression for ACC battle 673716: phase 1 timed out at the 1v1 limit of 120 s
 * and the whole match was declared a draw with both Reserves unused.
 */
import type { RobotWithWeapons } from '../src/services/battle/combatSimulator';
import type { TagTeamWithRobots } from '../src/services/tag-team/tagTeamTypes';

const mockSimulateBattle = jest.fn();
jest.mock('../src/services/battle/combatSimulator', () => ({
  simulateBattle: (...args: unknown[]) => mockSimulateBattle(...args),
}));

import { simulateTagTeamBattle } from '../src/services/tag-team/tagTeamSimulation';
import { BATTLE_TIME_LIMIT } from '../src/services/tag-team/tagTeamTypes';

const MAX_HP = 100;

function robot(id: number, name: string): RobotWithWeapons {
  return {
    id, name, stance: 'balanced', yieldThreshold: 10,
    currentHP: MAX_HP, maxHP: MAX_HP, currentShield: 20, maxShield: 20,
  } as unknown as RobotWithWeapons;
}

function team(id: number, active: RobotWithWeapons, reserve: RobotWithWeapons): TagTeamWithRobots {
  return {
    id, stableId: id, teamName: `Team ${id}`, teamSize: 2,
    activeRobotId: active.id, reserveRobotId: reserve.id,
    activeRobot: active, reserveRobot: reserve,
    createdAt: new Date('2026-12-01'), updatedAt: new Date('2026-12-01'),
  };
}

interface PhaseScript {
  /** Seconds the phase lasts; 'limit' = runs into the time limit it was given. */
  duration: number | 'limit';
  hp1: number;
  hp2: number;
  /** Which robot the simulator reports as the phase winner. */
  winner: 1 | 2 | null;
}

/** Queue scripted phase outcomes; each call consumes one. */
function script(...phases: PhaseScript[]): void {
  for (const p of phases) {
    mockSimulateBattle.mockImplementationOnce(
      (r1: RobotWithWeapons, r2: RobotWithWeapons, _isTournament: boolean, maxDuration: number) => ({
        winnerId: p.winner === 1 ? r1.id : p.winner === 2 ? r2.id : null,
        robot1FinalHP: p.hp1, robot2FinalHP: p.hp2,
        robot1FinalShield: 0, robot2FinalShield: 0,
        robot1Damage: MAX_HP - p.hp1, robot2Damage: MAX_HP - p.hp2,
        robot1DamageDealt: MAX_HP - p.hp2, robot2DamageDealt: MAX_HP - p.hp1,
        durationSeconds: p.duration === 'limit' ? maxDuration : p.duration,
        isDraw: p.winner === null,
        events: [{ timestamp: 1, type: 'attack', message: 'hit' }],
        arenaRadius: 16, startingPositions: {}, endingPositions: {},
      }),
    );
  }
}

/** The maxDuration each phase was given. */
const phaseLimits = (): number[] => mockSimulateBattle.mock.calls.map((call) => call[3] as number);

let team1: TagTeamWithRobots;
let team2: TagTeamWithRobots;

beforeEach(() => {
  mockSimulateBattle.mockReset();
  team1 = team(101, robot(1, 'A1'), robot(2, 'R1'));
  team2 = team(202, robot(3, 'A2'), robot(4, 'R2'));
});

describe('simulateTagTeamBattle — one battle clock', () => {
  it('gives phase 1 the whole battle time limit, not the 1v1 limit', async () => {
    script({ duration: 'limit', hp1: 52, hp2: 100, winner: null });

    const result = await simulateTagTeamBattle(team1, team2);

    expect(phaseLimits()).toEqual([BATTLE_TIME_LIMIT]);
    expect(result).toMatchObject({ isDraw: true, winnerId: null, durationSeconds: BATTLE_TIME_LIMIT });
  });

  it('gives each later phase only the time left, and draws at the time limit', async () => {
    script(
      { duration: 80, hp1: 8, hp2: 70, winner: 2 }, // A1 yields at 80 s
      { duration: 'limit', hp1: 60, hp2: 40, winner: null }, // R1 vs A2 runs out the clock
    );

    const result = await simulateTagTeamBattle(team1, team2);

    expect(phaseLimits()).toEqual([300, 220]);
    expect(result).toMatchObject({
      isDraw: true, winnerId: null, durationSeconds: 300,
      team1ReserveUsed: true, team2ReserveUsed: false, team1TagOutTime: 80,
    });
  });

  it('a timed-out battle is a draw even with a large HP lead (no HP tiebreak)', async () => {
    script(
      { duration: 50, hp1: 0, hp2: 95, winner: 2 },
      { duration: 'limit', hp1: 15, hp2: 95, winner: null },
    );

    const result = await simulateTagTeamBattle(team1, team2);

    expect(result).toMatchObject({ isDraw: true, winnerId: null });
  });
});

describe('simulateTagTeamBattle — outcome', () => {
  it('runs Reserve vs Reserve after the Actives fell one by one; both Reserves yielding together is a draw', async () => {
    script(
      { duration: 70, hp1: 30, hp2: 0, winner: 1 }, // A2 destroyed
      { duration: 100, hp1: 0, hp2: 50, winner: 2 }, // A1 destroyed by R2
      { duration: 40, hp1: 9, hp2: 5, winner: null }, // both Reserves yield on the same tick
    );

    const result = await simulateTagTeamBattle(team1, team2);

    expect(phaseLimits()).toEqual([300, 230, 130]);
    expect(result.phases.map((p) => [p.robot1Name, p.robot2Name])).toEqual([['A1', 'A2'], ['A1', 'R2'], ['R1', 'R2']]);
    expect(result).toMatchObject({ isDraw: true, winnerId: null, durationSeconds: 210 });
  });

  it('a side whose last robot yields loses, even with more HP than the opponent', async () => {
    script(
      { duration: 60, hp1: 0, hp2: 40, winner: 2 }, // A1 destroyed
      { duration: 90, hp1: 9, hp2: 5, winner: 2 }, // R1 yields at 9 HP; A2 keeps standing at 5 HP
    );

    const result = await simulateTagTeamBattle(team1, team2);

    expect(result).toMatchObject({ isDraw: false, winnerId: team2.id, team2ReserveUsed: false });
    expect(mockSimulateBattle).toHaveBeenCalledTimes(2);
  });

  it('tags in both Reserves when both Actives fall together', async () => {
    script(
      { duration: 45, hp1: 0, hp2: 0, winner: null }, // mutual destruction
      { duration: 60, hp1: 70, hp2: 0, winner: 1 }, // R2 destroyed
    );

    const result = await simulateTagTeamBattle(team1, team2);

    expect(phaseLimits()).toEqual([300, 255]);
    expect(result).toMatchObject({
      isDraw: false, winnerId: team1.id, team1ReserveUsed: true, team2ReserveUsed: true,
      team1TagOutTime: 45, team2TagOutTime: 45,
    });
    expect(result.battleLog.filter((e) => e.type === 'tag_in')).toHaveLength(2);
  });

  it('a last robot knocked out on the final tick still loses, as in 1v1', async () => {
    script(
      { duration: 100, hp1: 0, hp2: 60, winner: 2 }, // A1 destroyed
      { duration: 'limit', hp1: 0, hp2: 20, winner: 2 }, // R1 destroyed on the tick that reaches 300 s
    );

    const result = await simulateTagTeamBattle(team1, team2);

    expect(result).toMatchObject({ isDraw: false, winnerId: team2.id, durationSeconds: 300 });
  });

  it('is a draw when both last robots fall together', async () => {
    script(
      { duration: 30, hp1: 0, hp2: 0, winner: null },
      { duration: 30, hp1: 0, hp2: 0, winner: null },
    );

    const result = await simulateTagTeamBattle(team1, team2);

    expect(result).toMatchObject({ isDraw: true, winnerId: null, durationSeconds: 60 });
  });
});
