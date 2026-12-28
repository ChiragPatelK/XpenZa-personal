import type { ExpenseListItem } from './ExpensesProvider';
import { amountNumberToPaise } from './money';
import { getIstDateKey } from '../utils/istDate';

export interface ShareAllocation {
  userId: string;
  sharePaise: number;
}

export interface TransactionShareRecord {
  transaction_id: string;
  user_id: string;
  share_amount: number;
}

export function calculateEqualSplit(
  totalPaise: number,
  participantIds: string[]
): ShareAllocation[] {
  const uniqueIds = Array.from(new Set(participantIds));
  if (totalPaise <= 0 || uniqueIds.length === 0) return [];
  const base = Math.floor(totalPaise / uniqueIds.length);
  const rem = totalPaise % uniqueIds.length;
  return uniqueIds.map((userId, idx) => ({
    userId,
    sharePaise: base + (idx < rem ? 1 : 0),
  }));
}

export function validateCustomSplit(
  totalPaise: number,
  allocations: ShareAllocation[]
): {
  valid: boolean;
  allocatedPaise: number;
  remainingPaise: number;
  error: string | null;
} {
  if (totalPaise <= 0) {
    return { valid: false, allocatedPaise: 0, remainingPaise: 0, error: 'Enter amount above ₹0' };
  }
  const seen = new Set<string>();
  let allocatedPaise = 0;
  for (const a of allocations) {
    if (!a.userId || seen.has(a.userId)) {
      return { valid: false, allocatedPaise, remainingPaise: totalPaise - allocatedPaise, error: 'Duplicate participant' };
    }
    if (!Number.isInteger(a.sharePaise) || a.sharePaise <= 0) {
      return { valid: false, allocatedPaise, remainingPaise: totalPaise - allocatedPaise, error: 'Every selected share must be above ₹0' };
    }
    seen.add(a.userId);
    allocatedPaise += a.sharePaise;
  }
  if (allocations.length < 2) {
    return {
      valid: false,
      allocatedPaise,
      remainingPaise: totalPaise - allocatedPaise,
      error: 'Select at least 2 participants',
    };
  }
  const remainingPaise = totalPaise - allocatedPaise;
  if (remainingPaise !== 0) {
    return {
      valid: false,
      allocatedPaise,
      remainingPaise,
      error: remainingPaise < 0 ? 'Allocated shares exceed total' : 'Allocate remaining amount',
    };
  }
  return { valid: true, allocatedPaise, remainingPaise: 0, error: null };
}

/**
 * Proportional refund allocation across shared expense participants with deterministic
 * paise remainder distribution so SUM(refundShares) === refundPaise.
 */
export function calculateRefundAllocations(
  refundPaise: number,
  originalTotalPaise: number,
  shares: ShareAllocation[]
): ShareAllocation[] {
  if (refundPaise <= 0 || originalTotalPaise <= 0 || shares.length === 0) return [];
  const raw = shares.map((s) => Math.floor((refundPaise * s.sharePaise) / originalTotalPaise));
  let rem = refundPaise - raw.reduce((a, b) => a + b, 0);
  return shares.map((s, idx) => {
    const extra = rem > 0 ? 1 : 0;
    if (rem > 0) rem -= 1;
    return { userId: s.userId, sharePaise: raw[idx] + extra };
  });
}

function isEligibleFamilyTx(tx: ExpenseListItem, monthKey?: string | null): boolean {
  if (tx.deleted_at || tx.is_demo || tx.status === 'flagged') return false;
  if (tx.type !== 'expense' && tx.type !== 'refund') return false;
  if (tx.is_private) return false;
  if (monthKey && !getIstDateKey(tx.occurred_at).startsWith(monthKey)) return false;
  return true;
}

export function calculateFamilySpendingPaise(
  txs: ExpenseListItem[],
  monthKey?: string | null
): number {
  let gross = 0;
  let refunds = 0;
  for (const tx of txs) {
    if (!isEligibleFamilyTx(tx, monthKey)) continue;
    const p = amountNumberToPaise(tx.amount);
    if (tx.type === 'expense') gross += p;
    else if (tx.type === 'refund') refunds += p;
  }
  return Math.max(0, gross - refunds);
}

export function calculateAmountPaidPaise(
  txs: ExpenseListItem[],
  userId: string,
  monthKey?: string | null
): number {
  let paid = 0;
  for (const tx of txs) {
    if (!isEligibleFamilyTx(tx, monthKey)) continue;
    if (tx.type !== 'expense') continue;
    const payer = (tx as ExpenseListItem & { paid_by?: string | null }).paid_by ?? tx.user_id;
    if (payer === userId) {
      paid += amountNumberToPaise(tx.amount);
    }
  }
  return paid;
}

export interface PersonalSpendingBreakdown {
  individualPaise: number;
  splitSharesPaise: number;
  privatePaise: number;
  refundReductionPaise: number;
  totalPaise: number;
}

export function calculatePersonalBreakdown(
  txs: ExpenseListItem[],
  sharesByTxId: Map<string, ShareAllocation[]>,
  userId: string,
  monthKey?: string | null
): PersonalSpendingBreakdown {
  let individualPaise = 0;
  let splitSharesPaise = 0;
  let privatePaise = 0;
  let refundReductionPaise = 0;

  const txMap = new Map(txs.map((t) => [t.id, t]));

  for (const tx of txs) {
    if (tx.deleted_at || tx.is_demo || tx.status === 'flagged') continue;
    if (tx.type !== 'expense' && tx.type !== 'refund') continue;
    if (monthKey && !getIstDateKey(tx.occurred_at).startsWith(monthKey)) continue;

    const amt = amountNumberToPaise(tx.amount);
    const payer = (tx as ExpenseListItem & { paid_by?: string | null }).paid_by ?? tx.user_id;

    if (tx.type === 'expense') {
      if (tx.is_private) {
        if (tx.user_id === userId) privatePaise += amt;
        continue;
      }
      const shares = sharesByTxId.get(tx.id);
      if (shares && shares.length > 0) {
        const myShare = shares.find((s) => s.userId === userId);
        if (myShare) splitSharesPaise += myShare.sharePaise;
      } else if (payer === userId) {
        individualPaise += amt;
      }
    } else if (tx.type === 'refund') {
      const parent = tx.refund_of_id ? txMap.get(tx.refund_of_id) : undefined;
      if (parent) {
        const parentShares = sharesByTxId.get(parent.id);
        if (parentShares && parentShares.length > 0) {
          const allocs = calculateRefundAllocations(amt, amountNumberToPaise(parent.amount), parentShares);
          const myRefund = allocs.find((a) => a.userId === userId);
          if (myRefund) refundReductionPaise += myRefund.sharePaise;
          continue;
        }
        const parentPayer = (parent as ExpenseListItem & { paid_by?: string | null }).paid_by ?? parent.user_id;
        if (parentPayer === userId) refundReductionPaise += amt;
      } else if (tx.user_id === userId) {
        refundReductionPaise += amt;
      }
    }
  }

  const totalPaise = Math.max(0, individualPaise + splitSharesPaise + privatePaise - refundReductionPaise);
  return {
    individualPaise,
    splitSharesPaise,
    privatePaise,
    refundReductionPaise,
    totalPaise,
  };
}

export function calculatePersonalSpendingPaise(
  txs: ExpenseListItem[],
  sharesByTxId: Map<string, ShareAllocation[]>,
  userId: string,
  monthKey?: string | null
): number {
  return calculatePersonalBreakdown(txs, sharesByTxId, userId, monthKey).totalPaise;
}

export interface MemberContribution {
  userId: string;
  name: string;
  paidPaise: number;
  sharePaise: number;
}

export function calculateMemberContributions(
  txs: ExpenseListItem[],
  sharesByTxId: Map<string, ShareAllocation[]>,
  members: { user_id: string; profile_name: string }[],
  monthKey?: string | null
): MemberContribution[] {
  return members.map((m) => {
    const paidPaise = calculateAmountPaidPaise(txs, m.user_id, monthKey);
    const bd = calculatePersonalBreakdown(txs, sharesByTxId, m.user_id, monthKey);
    const nonPrivateShare = Math.max(0, bd.individualPaise + bd.splitSharesPaise - bd.refundReductionPaise);
    return {
      userId: m.user_id,
      name: m.profile_name,
      paidPaise,
      sharePaise: nonPrivateShare,
    };
  });
}

export function formatIndianCurrency(paise: number, showSign = false): string {
  const neg = paise < 0;
  const absRupees = Math.abs(paise) / 100;
  const formatted = absRupees.toLocaleString('en-IN', {
    minimumFractionDigits: Math.abs(paise % 100) > 0 ? 2 : 0,
    maximumFractionDigits: 2,
  });
  const prefix = neg ? '−' : showSign && paise > 0 ? '+' : '';
  return `${prefix}₹${formatted}`;
}
