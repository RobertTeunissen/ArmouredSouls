import { Robot } from '../../../generated/prisma';
import { simulateBattle } from '../battle/combatSimulator';
import { RobotWithWeapons } from '../battle/combatSimulator';
import { CombatMessageGenerator } from '../battle/combatMessageGenerator';
import {
  TagTeamWithRobots,
  TagTeamBattleResult,
  TagTeamRawEvent,
  BATTLE_TIME_LIMIT,
} from './tagTeamTypes';

/**
 * Check if a robot should tag out
 * Requirement 3.3: Tag-out when HP ≤ yield threshold OR HP ≤ 0
 */
export function shouldTagOut(robot: Robot): boolean {
  if (robot.currentHP <= 0) {
    return true;
  }

  // Use the same percentage-based check as shouldYield in combatSimulator
  // to avoid rounding mismatches (e.g. Math.floor(5.5) = 5 missing HP of 5.45)
  const hpPercent = (robot.currentHP / robot.maxHP) * 100;
  return hpPercent <= robot.yieldThreshold && hpPercent > 0;
}

/**
 * Activate a reserve robot
 * Requirement 3.5: Set HP to 100%, reset weapon cooldowns to 0
 */
function activateReserveRobot(robot: RobotWithWeapons): RobotWithWeapons {
  robot.currentHP = robot.maxHP;
  robot.currentShield = robot.maxShield;
  // Note: Weapon cooldowns are handled by combat simulator
  return robot;
}

type TeamNumber = 1 | 2;
type TagTeamPhase = TagTeamBattleResult['phases'][number];

/** One team's running state across the phases of a tag team battle. */
interface TeamSide {
  team: TagTeamWithRobots;
  teamNumber: TeamNumber;
  /** The robot fighting now: the Active robot until the tag-out, then the Reserve. */
  current: RobotWithWeapons;
  reserveUsed: boolean;
  tagOutTime?: number;
  activeDamageDealt: number;
  reserveDamageDealt: number;
  activeSurvivalTime: number;
  reserveSurvivalTime: number;
}

function createSide(team: TagTeamWithRobots, teamNumber: TeamNumber): TeamSide {
  return {
    team, teamNumber, current: team.activeRobot, reserveUsed: false,
    activeDamageDealt: 0, reserveDamageDealt: 0, activeSurvivalTime: 0, reserveSurvivalTime: 0,
  };
}

/**
 * Simulate a tag team battle with tag-out mechanics
 * Requirements 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8
 * Requirement 7.1, 7.2, 7.3: Record all combat events with timestamps, tag-out/tag-in events
 * Requirement 10.7: Track damage dealt and survival time for fame calculation
 *
 * Phase 1 is Active vs Active. A side whose robot yields or is destroyed tags
 * in its Reserve (both sides at once when both fall together), and the battle
 * continues on one clock: every phase gets only the time left of the
 * BATTLE_TIME_LIMIT, so a phase never ends the battle early on its own limit.
 *
 * Outcome, the same rules as the other league modes: a side wins when the
 * opponent has no robot left (its Reserve yielded or was destroyed) while it
 * still has one. Both sides running out together, or the time limit, is a
 * draw; there is no HP tiebreak.
 */
export async function simulateTagTeamBattle(
  team1: TagTeamWithRobots,
  team2: TagTeamWithRobots
): Promise<TagTeamBattleResult> {
  const battleEvents: TagTeamRawEvent[] = [];
  const side1 = createSide(team1, 1);
  const side2 = createSide(team2, 2);
  const maxTime = BATTLE_TIME_LIMIT;
  let currentTime = 0;
  const timeLeft = (): number => maxTime - currentTime;

  const matchup = (): TagTeamPhase => ({
    robot1Name: side1.current.name,
    robot2Name: side2.current.name,
    robot1Stance: side1.current.stance,
    robot2Stance: side2.current.stance,
    robot1MaxHP: side1.current.maxHP,
    robot2MaxHP: side2.current.maxHP,
  });
  const phases: TagTeamPhase[] = [matchup()];

  /** Fight the current robots, carry HP/shields forward and credit damage and time. */
  const runPhase = (): ReturnType<typeof simulateBattle> => {
    const phaseStartTime = currentTime;
    const result = simulateBattle(side1.current, side2.current, false, timeLeft());
    const duration = result.durationSeconds;
    currentTime += duration;
    // Shields carry over too, so a surviving robot keeps depleted shields (Requirement 2.4)
    side1.current.currentHP = result.robot1FinalHP;
    side2.current.currentHP = result.robot2FinalHP;
    side1.current.currentShield = result.robot1FinalShield;
    side2.current.currentShield = result.robot2FinalShield;
    for (const [side, damage] of [[side1, result.robot1DamageDealt], [side2, result.robot2DamageDealt]] as const) {
      if (side.reserveUsed) {
        side.reserveDamageDealt += damage;
        side.reserveSurvivalTime += duration;
      } else {
        side.activeDamageDealt += damage;
        side.activeSurvivalTime += duration;
      }
    }
    // Combat events with the phase's start as timestamp offset (Requirement 7.1)
    if (result.events && Array.isArray(result.events)) {
      battleEvents.push(...result.events.map(event => ({ ...event, timestamp: event.timestamp + phaseStartTime })));
    }
    return result;
  };

  /** Requirements 3.4, 7.2: the current robot leaves combat. */
  const tagOut = (side: TeamSide): void => {
    side.tagOutTime = currentTime;
    const robot = side.current;
    const reason = robot.currentHP <= 0 ? 'destruction' : 'yield';
    battleEvents.push({
      timestamp: currentTime,
      type: 'tag_out',
      teamNumber: side.teamNumber,
      robotId: robot.id,
      reason,
      [side.teamNumber === 1 ? 'robot1HP' : 'robot2HP']: robot.currentHP,
      message: CombatMessageGenerator.generateTagOut({
        robotName: robot.name,
        teamName: side.team.teamName,
        reason,
        finalHP: robot.currentHP,
      }),
    });
  };

  /** Requirements 3.5, 7.3: the Reserve enters at full HP and shields. */
  const tagIn = (side: TeamSide): void => {
    side.current = activateReserveRobot(side.team.reserveRobot);
    side.reserveUsed = true;
    battleEvents.push({
      timestamp: currentTime,
      type: 'tag_in',
      teamNumber: side.teamNumber,
      robotId: side.current.id,
      message: CombatMessageGenerator.generateTagIn({
        robotName: side.current.name,
        teamName: side.team.teamName,
        hp: side.current.currentHP,
      }),
    });
  };

  /** Drop the ending events of a phase after which the battle goes on with a Reserve. */
  const dropPhaseEndingEvents = (): void => {
    const terminalTypes = ['yield', 'destroyed', 'battle_end'];
    for (let i = battleEvents.length - 1; i >= 0; i--) {
      if (terminalTypes.includes(battleEvents[i].type)) {
        battleEvents.splice(i, 1);
      }
    }
  };

  // Phase 1: Active robots fight
  let phaseResult = runPhase();
  // Arena metadata from phase 1 (same radius for all phases)
  const arenaRadius = phaseResult.arenaRadius;
  const startingPositions = phaseResult.startingPositions;
  let endingPositions = phaseResult.endingPositions;

  // Requirements 3.6, 3.7, 3.8: decided by which side runs out of robots first
  let winnerId: number | null = null;
  let isDraw = false;

  for (;;) {
    // Tag-out check (Requirement 3.3: HP ≤ yield threshold OR HP ≤ 0). The phase
    // winner is a fallback: if the simulator ended the phase by yield or
    // destruction, the loser tags out even if shouldTagOut misses it on a
    // floating-point edge.
    const phaseWinner = phaseResult.winnerId;
    const side1Fell = shouldTagOut(side1.current) ||
      (phaseWinner !== null && phaseWinner === side2.current.id);
    const side2Fell = shouldTagOut(side2.current) ||
      (phaseWinner !== null && phaseWinner === side1.current.id);

    // Nobody fell: the phase ran into the battle's time limit (Requirement 3.8)
    if (!side1Fell && !side2Fell) {
      isDraw = true;
      break;
    }

    // A side whose Reserve fell has no robot left
    const side1Out = side1Fell && side1.reserveUsed;
    const side2Out = side2Fell && side2.reserveUsed;
    if (side1Out || side2Out) {
      if (side1Out && side2Out) {
        isDraw = true;
      } else {
        winnerId = side1Out ? team2.id : team1.id;
      }
      break;
    }

    // The battle continues: every side whose Active fell tags in its Reserve
    dropPhaseEndingEvents();
    const fallen = [side1Fell ? side1 : null, side2Fell ? side2 : null]
      .filter((side): side is TeamSide => side !== null);
    for (const side of fallen) tagOut(side);
    for (const side of fallen) tagIn(side);
    phases.push(matchup());

    if (timeLeft() <= 0) {
      isDraw = true;
      break;
    }
    phaseResult = runPhase();
  }

  const team1CurrentRobot = side1.current;
  const team2CurrentRobot = side2.current;
  const team1ReserveUsed = side1.reserveUsed;
  const team2ReserveUsed = side2.reserveUsed;

  // Calculate final HP for each robot on each team
  const team1ActiveFinalHP = team1.activeRobot.currentHP;
  const team1ReserveFinalHP = team1ReserveUsed ? team1CurrentRobot.currentHP : team1.reserveRobot.maxHP;
  const team2ActiveFinalHP = team2.activeRobot.currentHP;
  const team2ReserveFinalHP = team2ReserveUsed ? team2CurrentRobot.currentHP : team2.reserveRobot.maxHP;

  // Compute final endingPositions from the last events with position data
  // (later phases override phase1's endingPositions)
  for (let i = battleEvents.length - 1; i >= 0; i--) {
    const evt = battleEvents[i];
    const positions = evt.positions as Record<string, { x: number; y: number }> | undefined;
    if (positions && Object.keys(positions).length > 0) {
      endingPositions = positions;
      break;
    }
  }

  return {
    battleId: 0, // Will be set after creating battle record
    winnerId,
    isDraw,
    durationSeconds: Math.min(currentTime, maxTime),
    team1TagOutTime: side1.tagOutTime,
    team2TagOutTime: side2.tagOutTime,
    team1ActiveFinalHP,
    team1ReserveFinalHP,
    team2ActiveFinalHP,
    team2ReserveFinalHP,
    team1ReserveUsed,
    team2ReserveUsed,
    team1ActiveDamageDealt: side1.activeDamageDealt,
    team1ReserveDamageDealt: side1.reserveDamageDealt,
    team2ActiveDamageDealt: side2.activeDamageDealt,
    team2ReserveDamageDealt: side2.reserveDamageDealt,
    team1ActiveSurvivalTime: side1.activeSurvivalTime,
    team1ReserveSurvivalTime: side1.reserveSurvivalTime,
    team2ActiveSurvivalTime: side2.activeSurvivalTime,
    team2ReserveSurvivalTime: side2.reserveSurvivalTime,
    battleLog: battleEvents, // Raw events - will be converted to narrative in createTagTeamBattleRecord
    arenaRadius,
    startingPositions,
    endingPositions,
    // Phase tracking for narrative conversion
    phases,
    team1Name: team1.teamName,
    team2Name: team2.teamName,
    team1ReserveName: team1.reserveRobot.name,
    team2ReserveName: team2.reserveRobot.name,
  };
}
