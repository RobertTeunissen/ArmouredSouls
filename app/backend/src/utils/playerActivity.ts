/**
 * What "activity" means for a stable: the latest of its last password login,
 * its last player action on the ledger (`users.last_purchase_at`) and its
 * registration.
 *
 * Sign-ins last 30 days on ACC with no renewal, so a player who plays every
 * day may not log in for weeks; the login alone stopped showing who plays.
 * Spending is the clearest sign of a player at work (manual repairs above
 * all), and the login still counts as a visit without a purchase.
 *
 * One definition for every activity rule: the Players page segments, the
 * dashboard's active/inactive counts, the dormant purge at season rollover
 * and the achievement-rarity population.
 *
 * @module utils/playerActivity
 */
import type { Prisma } from '../../generated/prisma';
import type { FinancialBreakdown, TransactionType } from '../types';

/**
 * Ledger types only a player's own request writes. Income, operating costs
 * and the automatic pre-battle repair happen without the player; repairs count
 * only when manual. Keep in step with the backfill in migration
 * `20261202130000_player_last_purchase_at`.
 */
export const PLAYER_ACTION_TRANSACTION_TYPES: ReadonlySet<TransactionType> = new Set<TransactionType>([
  'robot_creation',
  'attribute_upgrade',
  'facility_upgrade',
  'weapon_purchase',
  'weapon_sale',
  'weapon_refinement',
]);

/** Whether a credit mutation is a player action (sets `users.last_purchase_at`). */
export function isPlayerAction(transactionType: TransactionType, breakdown: FinancialBreakdown): boolean {
  if (PLAYER_ACTION_TRANSACTION_TYPES.has(transactionType)) return true;
  return breakdown.transactionType === 'repair_cost' && breakdown.repairType === 'manual';
}

export interface ActivityFacts {
  lastLoginAt: Date | null;
  lastPurchaseAt: Date | null;
  createdAt: Date;
}

/** The latest of last login, last player action and registration. */
export function lastActivityAt(stable: ActivityFacts): Date {
  let latest = stable.createdAt;
  for (const at of [stable.lastLoginAt, stable.lastPurchaseAt]) {
    if (at && at.getTime() > latest.getTime()) latest = at;
  }
  return latest;
}

/** Stables whose last activity is at or after `since`. */
export function activeSinceWhere(since: Date): Prisma.UserWhereInput {
  return {
    OR: [
      { lastLoginAt: { gte: since } },
      { lastPurchaseAt: { gte: since } },
      { createdAt: { gte: since } },
    ],
  };
}

/** Stables whose last activity is before `before` (the complement of `activeSinceWhere`). */
export function inactiveBeforeWhere(before: Date): Prisma.UserWhereInput {
  return {
    AND: [
      { OR: [{ lastLoginAt: null }, { lastLoginAt: { lt: before } }] },
      { OR: [{ lastPurchaseAt: null }, { lastPurchaseAt: { lt: before } }] },
      { createdAt: { lt: before } },
    ],
  };
}
