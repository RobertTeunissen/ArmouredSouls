/**
 * Analytics Query Service
 *
 * Provides query-only operations for analytics-related data.
 * Separated from business logic to keep routes thin.
 */

import prisma from '../../lib/prisma';
import { RobotError, RobotErrorCode } from '../../errors/robotErrors';
import { AuthError, AuthErrorCode } from '../../errors/authErrors';

/**
 * Check if a robot exists, throw error if not.
 */
export async function requireRobotExists(robotId: number): Promise<void> {
  const robot = await prisma.robot.findUnique({ where: { id: robotId } });
  if (!robot) {
    throw new RobotError(RobotErrorCode.ROBOT_NOT_FOUND, `Robot with ID ${robotId} does not exist`, 404);
  }
}

/**
 * Check if a user exists, throw error if not.
 */
export async function requireUserExists(userId: number): Promise<void> {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) {
    throw new AuthError(AuthErrorCode.USER_NOT_FOUND, `User with ID ${userId} does not exist`, 404);
  }
}

/**
 * Get robot count for a user (used for subscription eligibility).
 */
export async function getRobotCountForUser(userId: number): Promise<number> {
  return prisma.robot.count({ where: { userId } });
}
