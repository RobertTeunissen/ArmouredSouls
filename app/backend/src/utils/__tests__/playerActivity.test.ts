/**
 * The one definition of player activity: latest of login, player action on
 * the ledger and registration; which ledger mutations count as an action.
 */
import type { FinancialBreakdown } from '../../types';
import {
  activeSinceWhere,
  inactiveBeforeWhere,
  isPlayerAction,
  lastActivityAt,
  PLAYER_ACTION_TRANSACTION_TYPES,
} from '../playerActivity';

const at = (iso: string): Date => new Date(iso);
const repair = (repairType: 'manual' | 'automatic'): FinancialBreakdown =>
  ({ transactionType: 'repair_cost', repairType }) as unknown as FinancialBreakdown;
const other = (transactionType: string): FinancialBreakdown => ({ transactionType }) as unknown as FinancialBreakdown;

describe('isPlayerAction', () => {
  it('counts purchases, sales, upgrades and refinements', () => {
    for (const type of PLAYER_ACTION_TRANSACTION_TYPES) expect(isPlayerAction(type, other(type))).toBe(true);
  });

  it('counts a manual repair but not the automatic pre-battle repair', () => {
    expect(isPlayerAction('repair_cost', repair('manual'))).toBe(true);
    expect(isPlayerAction('repair_cost', repair('automatic'))).toBe(false);
  });

  it('ignores income and running costs, which happen without the player', () => {
    for (const type of ['battle_income', 'streaming_revenue', 'passive_income', 'achievement_reward', 'operating_costs'] as const) {
      expect(isPlayerAction(type, other(type))).toBe(false);
    }
  });
});

describe('lastActivityAt', () => {
  const createdAt = at('2026-01-01T00:00:00Z');

  it('is the latest of login, purchase and registration', () => {
    expect(lastActivityAt({ lastLoginAt: at('2026-11-01T00:00:00Z'), lastPurchaseAt: at('2026-12-01T00:00:00Z'), createdAt }))
      .toEqual(at('2026-12-01T00:00:00Z'));
    expect(lastActivityAt({ lastLoginAt: at('2026-12-01T00:00:00Z'), lastPurchaseAt: at('2026-11-01T00:00:00Z'), createdAt }))
      .toEqual(at('2026-12-01T00:00:00Z'));
  });

  it('falls back to registration without login or purchase', () => {
    expect(lastActivityAt({ lastLoginAt: null, lastPurchaseAt: null, createdAt })).toEqual(createdAt);
  });
});

describe('activity where clauses', () => {
  const cutoff = at('2026-11-29T00:00:00Z');

  it('active since = any of the three at or after the cutoff', () => {
    expect(activeSinceWhere(cutoff)).toEqual({
      OR: [{ lastLoginAt: { gte: cutoff } }, { lastPurchaseAt: { gte: cutoff } }, { createdAt: { gte: cutoff } }],
    });
  });

  it('inactive before = all three missing or before the cutoff', () => {
    expect(inactiveBeforeWhere(cutoff)).toEqual({
      AND: [
        { OR: [{ lastLoginAt: null }, { lastLoginAt: { lt: cutoff } }] },
        { OR: [{ lastPurchaseAt: null }, { lastPurchaseAt: { lt: cutoff } }] },
        { createdAt: { lt: cutoff } },
      ],
    });
  });
});
