/**
 * Weapon Query Service
 *
 * Provides query-only operations for weapons data.
 * Separated from business logic to keep routes thin and maintain separation of concerns.
 */

import prisma from '../../lib/prisma';

/**
 * Get all weapons ordered by cost ascending.
 */
export async function getAllWeapons() {
  return prisma.weapon.findMany({
    orderBy: { cost: 'asc' },
  });
}

/**
 * Get a single weapon by ID.
 */
export async function getWeaponById(id: number) {
  return prisma.weapon.findUnique({ where: { id } });
}
