import type { Prisma } from '../../../generated/prisma';
import prisma from '../../lib/prisma';
import { lockUserForSpending } from '../../lib/creditGuard';
import { isPlayerAction } from '../../utils/playerActivity';
import { FinancialError, FinancialErrorCode } from '../../errors';
import {
  assertTransactionType,
  assertValidFinancialBreakdown,
  type FinancialAuditPayload,
  type FinancialBreakdown,
  type TransactionType,
} from '../../types';
import { withAuditSequence } from '../common/auditSequence';
import { resolveFinancialWriteCycle } from '../cycle/canonicalCycleIdentity';
import { runFinancialWriteTransaction } from '../cycle/financialWriteTransaction';

const FINANCIAL_AUDIT_EVENT = 'financial_transaction';
// Paired mutations may wait for the per-cycle gapless audit-sequence lock.
// Keep the deadline bounded, but above Prisma's five-second default so a
// scheduled battle cannot expire after its balance mutation has started.
const FINANCIAL_MUTATION_TRANSACTION_OPTIONS = { timeout: 30_000 } as const;

type JsonRecord = Record<string, unknown>;

export interface CreditMutationInput {
  cycleNumber: number;
  userId: number;
  robotId?: number;
  transactionType: TransactionType;
  amount: number;
  description: string;
  financialEventId: string;
  breakdown: FinancialBreakdown;
  auditContext?: JsonRecord;
  timestamp?: Date;
  /** Settlement alone may write the cycle already claimed by Serialized_Cycle_Cutover. */
  cycleAssignment?: 'current' | 'closing';
}

export interface CreditMutationResult {
  created: boolean;
  financialEventId: string;
  ledgerId: number;
  auditLogId: bigint;
  userId: number;
  robotId: number | null;
  cycleNumber: number;
  transactionType: TransactionType;
  amount: number;
  balanceBefore: number;
  balanceAfter: number;
}

interface ExistingFinancialEvent {
  ledger: {
    id: number;
    cycleNumber: number;
    userId: number;
    robotId: number | null;
    transactionType: string;
    amount: number;
    balanceAfter: number;
    description: string;
    metadata: unknown;
    financialEventId: string | null;
  };
  audit: {
    id: bigint;
    metadata: unknown;
    payload: unknown;
  };
}

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function normalizeForComparison(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => normalizeForComparison(item));
  }
  if (isRecord(value)) {
    return Object.keys(value)
      .sort()
      .reduce<Record<string, unknown>>((result, key) => {
        result[key] = normalizeForComparison(value[key]);
        return result;
      }, {});
  }
  if (typeof value === 'bigint') {
    return value.toString();
  }
  return value;
}

function canonicalJson(value: unknown): string {
  return JSON.stringify(normalizeForComparison(value));
}

function isUniqueConstraintError(error: unknown): boolean {
  return isRecord(error) && error.code === 'P2002';
}

function assertMutationInput(input: CreditMutationInput): void {
  if (!Number.isInteger(input.cycleNumber) || input.cycleNumber < 0) {
    throw new FinancialError(FinancialErrorCode.INVALID_EVENT_IDENTITY, 'cycleNumber must be a non-negative integer');
  }
  if (!Number.isInteger(input.userId) || input.userId < 1) {
    throw new FinancialError(FinancialErrorCode.INVALID_EVENT_IDENTITY, 'userId must be a positive integer');
  }
  if (input.robotId !== undefined && (!Number.isInteger(input.robotId) || input.robotId < 1)) {
    throw new FinancialError(FinancialErrorCode.INVALID_EVENT_IDENTITY, 'robotId must be a positive integer when supplied');
  }
  if (!Number.isInteger(input.amount)) {
    throw new FinancialError(FinancialErrorCode.INVALID_BREAKDOWN, 'credit amount must be a signed integer');
  }
  if (input.description.length === 0 || input.description.length > 255) {
    throw new FinancialError(FinancialErrorCode.INVALID_EVENT_IDENTITY, 'description must contain 1 to 255 characters');
  }
  if (input.financialEventId.length === 0 || input.financialEventId.length > 191) {
    throw new FinancialError(FinancialErrorCode.INVALID_EVENT_IDENTITY, 'financialEventId must contain 1 to 191 characters');
  }

  try {
    assertTransactionType(input.transactionType);
    assertValidFinancialBreakdown(input.breakdown, input.transactionType);
  } catch (error) {
    throw new FinancialError(
      FinancialErrorCode.INVALID_BREAKDOWN,
      error instanceof Error ? error.message : 'Invalid financial mutation breakdown',
    );
  }

  if (input.breakdown.finalAmount !== input.amount) {
    throw new FinancialError(
      FinancialErrorCode.INVALID_BREAKDOWN,
      'breakdown.finalAmount must equal the signed mutation amount',
    );
  }

  const incomeType = input.transactionType === 'battle_income'
    || input.transactionType === 'streaming_revenue'
    || input.transactionType === 'weapon_sale'
    || input.transactionType === 'achievement_reward'
    || input.transactionType === 'passive_income';
  if (incomeType && input.amount < 0) {
    throw new FinancialError(FinancialErrorCode.INVALID_BREAKDOWN, `${input.transactionType} cannot be a negative mutation`);
  }
  if (!incomeType && input.transactionType !== 'operating_costs' && input.amount > 0) {
    throw new FinancialError(FinancialErrorCode.INVALID_BREAKDOWN, `${input.transactionType} cannot be a positive mutation`);
  }
  if (input.transactionType === 'operating_costs' && input.amount > 0) {
    throw new FinancialError(FinancialErrorCode.INVALID_BREAKDOWN, 'operating_costs cannot be a positive mutation');
  }
}

function toJson(value: unknown): Prisma.InputJsonValue {
  return value as Prisma.InputJsonValue;
}

async function findExistingFinancialEvent(
  tx: Prisma.TransactionClient,
  financialEventId: string,
): Promise<ExistingFinancialEvent | null> {
  const ledger = await tx.financialLedger.findUnique({
    where: { financialEventId },
  });
  if (!ledger) return null;

  const audit = await tx.auditLog.findFirst({
    where: {
      eventType: FINANCIAL_AUDIT_EVENT,
      financialEventId,
    },
    select: { id: true, metadata: true, payload: true },
  });
  if (!audit) {
    throw new FinancialError(
      FinancialErrorCode.PAIR_MISSING,
      `Financial event ${financialEventId} has a ledger row but no paired audit row`,
    );
  }

  return { ledger, audit };
}

function assertRetryMatches(
  existing: ExistingFinancialEvent,
  input: CreditMutationInput,
): void {
  const payload = isRecord(existing.audit.payload) ? existing.audit.payload : null;
  const expectedPayload: FinancialAuditPayload = {
    financialEventId: input.financialEventId,
    transactionType: input.transactionType,
    amount: input.amount,
    balanceAfter: existing.ledger.balanceAfter,
    description: input.description,
    breakdown: input.breakdown,
  };
  const expectedLedgerFacts = {
    cycleNumber: input.cycleNumber,
    userId: input.userId,
    robotId: input.robotId ?? null,
    transactionType: input.transactionType,
    amount: input.amount,
    description: input.description,
    metadata: input.breakdown,
  };
  const actualLedgerFacts = {
    cycleNumber: existing.ledger.cycleNumber,
    userId: existing.ledger.userId,
    robotId: existing.ledger.robotId,
    transactionType: existing.ledger.transactionType,
    amount: existing.ledger.amount,
    description: existing.ledger.description,
    metadata: existing.ledger.metadata,
  };
  const actualAuditFacts = {
    financialEventId: payload?.financialEventId,
    transactionType: payload?.transactionType,
    amount: payload?.amount,
    balanceAfter: payload?.balanceAfter,
    description: payload?.description,
    breakdown: payload?.breakdown,
  };

  if (
    canonicalJson(actualLedgerFacts) !== canonicalJson(expectedLedgerFacts)
    || canonicalJson(actualAuditFacts) !== canonicalJson(expectedPayload)
    || canonicalJson(existing.audit.metadata) !== canonicalJson(input.auditContext ?? null)
  ) {
    throw new FinancialError(
      FinancialErrorCode.EVENT_CONFLICT,
      `Financial event ${input.financialEventId} was reused with different immutable facts`,
      409,
      { financialEventId: input.financialEventId },
    );
  }
}

function resultFromExisting(
  existing: ExistingFinancialEvent,
  input: CreditMutationInput,
): CreditMutationResult {
  assertRetryMatches(existing, input);
  return {
    created: false,
    financialEventId: input.financialEventId,
    ledgerId: existing.ledger.id,
    auditLogId: existing.audit.id,
    userId: existing.ledger.userId,
    robotId: existing.ledger.robotId,
    cycleNumber: existing.ledger.cycleNumber,
    transactionType: input.transactionType,
    amount: existing.ledger.amount,
    balanceBefore: existing.ledger.balanceAfter - existing.ledger.amount,
    balanceAfter: existing.ledger.balanceAfter,
  };
}

async function applyInsideTransaction(
  tx: Prisma.TransactionClient,
  input: CreditMutationInput,
): Promise<CreditMutationResult> {
  const beforeLock = await findExistingFinancialEvent(tx, input.financialEventId);
  if (beforeLock) {
    // The cycle argument is advisory at this boundary; a retry must compare
    // against the retained canonical cycle rather than a stale caller value.
    return resultFromExisting(beforeLock, { ...input, cycleNumber: beforeLock.ledger.cycleNumber });
  }

  const canonicalCycleNumber = await resolveFinancialWriteCycle(tx, {
    allowClosingCycle: input.cycleAssignment === 'closing',
  });
  const canonicalInput: CreditMutationInput = {
    ...input,
    cycleNumber: canonicalCycleNumber,
  };

  const lockedUser = await lockUserForSpending(tx, canonicalInput.userId);
  const afterLock = await findExistingFinancialEvent(tx, canonicalInput.financialEventId);
  if (afterLock) return resultFromExisting(afterLock, canonicalInput);

  const balanceAfter = lockedUser.currency + canonicalInput.amount;
  const playerAction = isPlayerAction(canonicalInput.transactionType, canonicalInput.breakdown);
  await tx.user.update({
    where: { id: canonicalInput.userId },
    data: playerAction
      ? { currency: balanceAfter, lastPurchaseAt: canonicalInput.timestamp ?? new Date() }
      : { currency: balanceAfter },
  });

  let result: CreditMutationResult | undefined;
  await withAuditSequence(canonicalInput.cycleNumber, 1, async (startSequence, sequenceTx) => {
    const ledger = await sequenceTx.financialLedger.create({
      data: {
        cycleNumber: canonicalInput.cycleNumber,
        userId: canonicalInput.userId,
        robotId: canonicalInput.robotId ?? null,
        transactionType: canonicalInput.transactionType,
        amount: canonicalInput.amount,
        balanceAfter,
        description: canonicalInput.description,
        metadata: toJson(canonicalInput.breakdown),
        financialEventId: canonicalInput.financialEventId,
      },
    });

    const payload: FinancialAuditPayload = {
      financialEventId: canonicalInput.financialEventId,
      transactionType: canonicalInput.transactionType,
      amount: canonicalInput.amount,
      balanceAfter,
      description: canonicalInput.description,
      breakdown: canonicalInput.breakdown,
    };
    const audit = await sequenceTx.auditLog.create({
      data: {
        cycleNumber: canonicalInput.cycleNumber,
        eventType: FINANCIAL_AUDIT_EVENT,
        eventTimestamp: canonicalInput.timestamp ?? new Date(),
        sequenceNumber: startSequence,
        userId: canonicalInput.userId,
        robotId: canonicalInput.robotId ?? null,
        payload: toJson(payload),
        metadata: canonicalInput.auditContext === undefined ? undefined : toJson(canonicalInput.auditContext),
        financialEventId: canonicalInput.financialEventId,
      },
      select: { id: true },
    });

    result = {
      created: true,
      financialEventId: canonicalInput.financialEventId,
      ledgerId: ledger.id,
      auditLogId: audit.id,
      userId: canonicalInput.userId,
      robotId: canonicalInput.robotId ?? null,
      cycleNumber: canonicalInput.cycleNumber,
      transactionType: canonicalInput.transactionType,
      amount: canonicalInput.amount,
      balanceBefore: lockedUser.currency,
      balanceAfter,
    };
  }, tx);

  if (!result) {
    throw new FinancialError(FinancialErrorCode.REQUIRED_CAPTURE_UNAVAILABLE, 'Financial mutation did not produce a result');
  }
  return result;
}

async function rereadAfterUniqueRace(
  input: CreditMutationInput,
): Promise<CreditMutationResult> {
  return prisma.$transaction(async (tx) => {
    const existing = await findExistingFinancialEvent(tx, input.financialEventId);
    if (!existing) {
      throw new FinancialError(
        FinancialErrorCode.REQUIRED_CAPTURE_UNAVAILABLE,
        `Financial event ${input.financialEventId} lost a uniqueness race but cannot be reread`,
      );
    }
    return resultFromExisting(existing, { ...input, cycleNumber: existing.ledger.cycleNumber });
  }, FINANCIAL_MUTATION_TRANSACTION_OPTIONS);
}

/** Apply one financial mutation in a new interactive transaction. */
export async function applyCreditMutation(
  input: CreditMutationInput,
): Promise<CreditMutationResult> {
  assertMutationInput(input);
  try {
    if (input.cycleAssignment === 'closing') {
      return await prisma.$transaction(
        (tx) => applyInsideTransaction(tx, input),
        FINANCIAL_MUTATION_TRANSACTION_OPTIONS,
      );
    }
    return await runFinancialWriteTransaction(
      (tx) => applyInsideTransaction(tx, input),
      FINANCIAL_MUTATION_TRANSACTION_OPTIONS,
    );
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      return rereadAfterUniqueRace(input);
    }
    throw error;
  }
}

/** Apply one mutation inside the caller's existing interactive transaction. */
export async function applyCreditMutationInTransaction(
  tx: Prisma.TransactionClient,
  input: CreditMutationInput,
): Promise<CreditMutationResult> {
  assertMutationInput(input);
  return applyInsideTransaction(tx, input);
}

export function canonicalizeFinancialFacts(value: unknown): string {
  return canonicalJson(value);
}

export const creditMutationService = {
  apply: applyCreditMutation,
  applyInTransaction: applyCreditMutationInTransaction,
};
