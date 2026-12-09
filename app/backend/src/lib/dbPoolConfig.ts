/**
 * Backend pg pool size (`DB_POOL_MAX`).
 *
 * A leaf module, separate from `lib/prisma.ts`, so code that sizes its own
 * parallelism from the pool (the Automaton Turn_Step) can read it while unit
 * tests mock `lib/prisma` with only a default export.
 */

/** Pool size when `DB_POOL_MAX` is unset or invalid (see `lib/prisma.ts`). */
export const DEFAULT_DB_POOL_MAX = 15;

/**
 * Parse `DB_POOL_MAX`. A value that is not an integer of at least 1 falls
 * back to DEFAULT_DB_POOL_MAX, so `pg.Pool` never receives NaN.
 * 
 * If `raw` is not provided and `process.env.DB_POOL_MAX` is set, it will use that.
 * Otherwise falls back to DEFAULT_DB_POOL_MAX (15).
 */
export function resolveDbPoolMax(raw?: string): number {
  // Use raw value if provided
  if (raw !== undefined && raw.trim() !== '') {
    const parsed = Number(raw.trim());
    if (Number.isInteger(parsed) && parsed >= 1) return parsed;
  }
  // Fall back to process.env.DB_POOL_MAX if set (for backward compatibility)
  if (process.env.DB_POOL_MAX !== undefined) {
    const parsed = Number(process.env.DB_POOL_MAX);
    if (Number.isInteger(parsed) && parsed >= 1) return parsed;
  }
  // Final fallback
  return DEFAULT_DB_POOL_MAX;
}
