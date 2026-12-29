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

// =========================================================================
// V2.2 Centralized Financial Intelligence Layer
// =========================================================================

export const getFamilySpending = calculateFamilySpendingPaise;
export const getPersonalSpending = calculatePersonalSpendingPaise;
export const getMemberPaidAmount = calculateAmountPaidPaise;

export function getMemberAllocatedShare(
  txs: ExpenseListItem[],
  sharesByTxId: Map<string, ShareAllocation[]>,
  userId: string,
  monthKey?: string | null
): number {
  const bd = calculatePersonalBreakdown(txs, sharesByTxId, userId, monthKey);
  return Math.max(0, bd.individualPaise + bd.splitSharesPaise - bd.refundReductionPaise);
}

export function getDailySpending(
  txs: ExpenseListItem[],
  sharesByTxId: Map<string, ShareAllocation[]>,
  dateKey: string,
  scope: 'family' | 'personal',
  userId?: string | null
): { totalPaise: number; count: number; transactions: ExpenseListItem[] } {
  const matching = txs.filter((tx) => {
    if (tx.deleted_at || tx.is_demo || tx.status === 'flagged') return false;
    if (tx.type !== 'expense' && tx.type !== 'refund') return false;
    if (getIstDateKey(tx.occurred_at) !== dateKey) return false;
    if (scope === 'family') return !tx.is_private;
    if (!userId) return false;
    if (tx.is_private) return tx.user_id === userId;
    const shares = sharesByTxId.get(tx.id);
    if (shares && shares.length > 0) return shares.some((s) => s.userId === userId);
    const payer = (tx as ExpenseListItem & { paid_by?: string | null }).paid_by ?? tx.user_id;
    return payer === userId;
  });

  const totalPaise =
    scope === 'family'
      ? calculateFamilySpendingPaise(matching)
      : userId
        ? calculatePersonalSpendingPaise(matching, sharesByTxId, userId)
        : 0;

  return {
    totalPaise,
    count: matching.filter((t) => t.type === 'expense').length,
    transactions: matching,
  };
}

export interface CategorySpendRow {
  categoryId: string | null;
  categoryName: string;
  paise: number;
  count: number;
  percent: number;
}

export function getCategorySpending(
  txs: ExpenseListItem[],
  sharesByTxId: Map<string, ShareAllocation[]>,
  scope: 'family' | 'personal',
  userId?: string | null,
  monthKey?: string | null
): CategorySpendRow[] {
  const txMap = new Map(txs.map((t) => [t.id, t]));
  const map = new Map<string, { categoryId: string | null; categoryName: string; paise: number; count: number }>();

  for (const tx of txs) {
    if (tx.deleted_at || tx.is_demo || tx.status === 'flagged') continue;
    if (tx.type !== 'expense' && tx.type !== 'refund') continue;
    if (monthKey && !getIstDateKey(tx.occurred_at).startsWith(monthKey)) continue;

    if (scope === 'family' && tx.is_private) continue;
    if (scope === 'personal' && tx.is_private && tx.user_id !== userId) continue;

    let delta = 0;
    const amt = amountNumberToPaise(tx.amount);
    if (scope === 'family') {
      delta = tx.type === 'expense' ? amt : -amt;
    } else if (userId) {
      if (tx.type === 'expense') {
        if (tx.is_private) {
          delta = tx.user_id === userId ? amt : 0;
        } else {
          const shares = sharesByTxId.get(tx.id);
          if (shares && shares.length > 0) {
            delta = shares.find((s) => s.userId === userId)?.sharePaise ?? 0;
          } else {
            const payer = (tx as ExpenseListItem & { paid_by?: string | null }).paid_by ?? tx.user_id;
            delta = payer === userId ? amt : 0;
          }
        }
      } else {
        const parent = tx.refund_of_id ? txMap.get(tx.refund_of_id) : undefined;
        if (parent) {
          const parentShares = sharesByTxId.get(parent.id);
          if (parentShares && parentShares.length > 0) {
            const allocs = calculateRefundAllocations(amt, amountNumberToPaise(parent.amount), parentShares);
            delta = -(allocs.find((a) => a.userId === userId)?.sharePaise ?? 0);
          } else {
            const parentPayer = (parent as ExpenseListItem & { paid_by?: string | null }).paid_by ?? parent.user_id;
            delta = parentPayer === userId ? -amt : 0;
          }
        } else {
          delta = tx.user_id === userId ? -amt : 0;
        }
      }
    }

    if (delta === 0) continue;
    const catId = tx.is_private ? '__private__' : tx.category_id ?? null;
    const catName = tx.is_private ? 'Private' : tx.category_name ?? 'Other';
    const key = catId ?? catName;
    const prev = map.get(key) ?? { categoryId: tx.is_private ? null : catId, categoryName: catName, paise: 0, count: 0 };
    prev.paise += delta;
    if (tx.type === 'expense') prev.count += 1;
    map.set(key, prev);
  }

  const positiveRows = Array.from(map.values())
    .filter((r) => r.paise > 0)
    .sort((a, b) => b.paise - a.paise);
  const total = positiveRows.reduce((s, r) => s + r.paise, 0);

  return positiveRows.map((r) => {
    const rawPct = total > 0 ? (r.paise * 100) / total : 0;
    const percent = rawPct > 0 && rawPct < 1 ? 0.5 : Math.round(rawPct);
    return { ...r, percent };
  });
}

export interface MerchantSpendRow {
  merchant: string;
  paise: number;
  count: number;
  avgPaise: number;
  latestDateKey: string;
  categories: string[];
}

export function getMerchantSpending(
  txs: ExpenseListItem[],
  scope: 'family' | 'personal',
  userId?: string | null,
  monthKey?: string | null
): MerchantSpendRow[] {
  const map = new Map<
    string,
    { merchant: string; paise: number; count: number; latestDateKey: string; cats: Set<string> }
  >();

  for (const tx of txs) {
    if (tx.deleted_at || tx.is_demo || tx.status === 'flagged') continue;
    if (tx.type !== 'expense') continue;
    if (monthKey && !getIstDateKey(tx.occurred_at).startsWith(monthKey)) continue;
    if (scope === 'family' && tx.is_private) continue;
    if (scope === 'personal') {
      if (tx.is_private && tx.user_id !== userId) continue;
      const payer = (tx as ExpenseListItem & { paid_by?: string | null }).paid_by ?? tx.user_id;
      if (!tx.is_private && payer !== userId) continue;
    }

    const rawMerchant = (tx.note ?? '').trim();
    if (!rawMerchant) continue;
    const key = rawMerchant.toLowerCase();
    const dk = getIstDateKey(tx.occurred_at);
    const prev = map.get(key) ?? {
      merchant: rawMerchant,
      paise: 0,
      count: 0,
      latestDateKey: dk,
      cats: new Set<string>(),
    };
    prev.paise += amountNumberToPaise(tx.amount);
    prev.count += 1;
    if (dk > prev.latestDateKey) prev.latestDateKey = dk;
    if (tx.category_name) prev.cats.add(tx.category_name);
    map.set(key, prev);
  }

  return Array.from(map.values())
    .sort((a, b) => b.paise - a.paise)
    .map((r) => ({
      merchant: r.merchant,
      paise: r.paise,
      count: r.count,
      avgPaise: Math.round(r.paise / Math.max(1, r.count)),
      latestDateKey: r.latestDateKey,
      categories: Array.from(r.cats),
    }));
}

export function getPaymentMethodSpending(
  txs: ExpenseListItem[],
  scope: 'family' | 'personal',
  userId?: string | null,
  monthKey?: string | null
): { method: string; paise: number; count: number; percent: number }[] {
  const map = new Map<string, { paise: number; count: number }>();
  for (const tx of txs) {
    if (tx.deleted_at || tx.is_demo || tx.status === 'flagged') continue;
    if (tx.type !== 'expense') continue;
    if (monthKey && !getIstDateKey(tx.occurred_at).startsWith(monthKey)) continue;
    if (scope === 'family' && tx.is_private) continue;
    if (scope === 'personal' && tx.user_id !== userId) continue;

    const method = (tx.payment_method ?? 'Other').trim() || 'Other';
    const prev = map.get(method) ?? { paise: 0, count: 0 };
    prev.paise += amountNumberToPaise(tx.amount);
    prev.count += 1;
    map.set(method, prev);
  }
  const rows = Array.from(map.entries())
    .map(([method, v]) => ({ method, ...v }))
    .sort((a, b) => b.paise - a.paise);
  const total = rows.reduce((s, r) => s + r.paise, 0);
  return rows.map((r) => {
    const rawPct = total > 0 ? (r.paise * 100) / total : 0;
    return { ...r, percent: rawPct > 0 && rawPct < 1 ? 0.5 : Math.round(rawPct) };
  });
}

export function getNoSpendDays(
  txs: ExpenseListItem[],
  monthKey: string,
  scope: 'family' | 'personal',
  userId?: string | null,
  todayIstKey: string = getIstDateKey(new Date())
): { activeDays: number; noSpendDays: number; elapsedDays: number } {
  const [yStr, mStr] = monthKey.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const currentMonthKey = todayIstKey.slice(0, 7);
  const elapsedDays =
    monthKey < currentMonthKey
      ? daysInMonth
      : monthKey > currentMonthKey
        ? 0
        : Math.min(daysInMonth, Number(todayIstKey.slice(8, 10)));

  const spendDays = new Set<string>();
  for (const tx of txs) {
    if (tx.deleted_at || tx.is_demo || tx.status === 'flagged') continue;
    if (tx.type !== 'expense') continue;
    if (scope === 'family' && tx.is_private) continue;
    if (scope === 'personal' && tx.is_private && tx.user_id !== userId) continue;
    const dk = getIstDateKey(tx.occurred_at);
    if (dk.startsWith(monthKey) && Number(dk.slice(8, 10)) <= elapsedDays) {
      spendDays.add(dk);
    }
  }
  const activeDays = spendDays.size;
  return {
    activeDays,
    noSpendDays: Math.max(0, elapsedDays - activeDays),
    elapsedDays,
  };
}

export function getSpendingComparison(
  currentPaise: number,
  previousPaise: number
): { diffPaise: number; percentChange: number | null; direction: 'up' | 'down' | 'flat' } {
  const diffPaise = currentPaise - previousPaise;
  if (previousPaise <= 0) {
    return {
      diffPaise,
      percentChange: null,
      direction: diffPaise > 0 ? 'up' : 'flat',
    };
  }
  const pct = Math.round((diffPaise * 100) / previousPaise);
  return {
    diffPaise,
    percentChange: pct,
    direction: diffPaise > 0 ? 'up' : diffPaise < 0 ? 'down' : 'flat',
  };
}

export interface RecurringCandidate {
  merchant: string;
  categoryId: string | null;
  categoryName: string;
  avgAmountPaise: number;
  occurrences: number;
  estimatedIntervalDays: number;
  frequency: 'weekly' | 'monthly';
  lastDateKey: string;
}

export function getRecurringExpenses(txs: ExpenseListItem[]): RecurringCandidate[] {
  const byKey = new Map<string, ExpenseListItem[]>();
  for (const tx of txs) {
    if (tx.deleted_at || tx.is_demo || tx.status === 'flagged' || tx.is_private) continue;
    if (tx.type !== 'expense') continue;
    const note = (tx.note ?? '').trim();
    if (!note) continue;
    const key = `${note.toLowerCase()}|${tx.category_id ?? ''}`;
    const list = byKey.get(key) ?? [];
    list.push(tx);
    byKey.set(key, list);
  }

  const out: RecurringCandidate[] = [];
  for (const items of byKey.values()) {
    if (items.length < 2) continue;
    const sorted = [...items].sort((a, b) => a.occurred_at.localeCompare(b.occurred_at));
    const gaps: number[] = [];
    for (let i = 1; i < sorted.length; i++) {
      const d1 = new Date(sorted[i - 1].occurred_at).getTime();
      const d2 = new Date(sorted[i].occurred_at).getTime();
      const days = Math.round((d2 - d1) / 86400000);
      if (days >= 5) gaps.push(days);
    }
    if (gaps.length === 0) continue;
    const avgGap = Math.round(gaps.reduce((a, b) => a + b, 0) / gaps.length);
    const frequency: 'weekly' | 'monthly' | null =
      avgGap >= 5 && avgGap <= 9 ? 'weekly' : avgGap >= 25 && avgGap <= 35 ? 'monthly' : null;
    if (!frequency) continue;

    const avgAmountPaise = Math.round(
      sorted.reduce((s, t) => s + amountNumberToPaise(t.amount), 0) / sorted.length
    );
    const latest = sorted[sorted.length - 1];
    out.push({
      merchant: (latest.note ?? '').trim(),
      categoryId: latest.category_id,
      categoryName: latest.category_name ?? 'Bills',
      avgAmountPaise,
      occurrences: sorted.length,
      estimatedIntervalDays: avgGap,
      frequency,
      lastDateKey: getIstDateKey(latest.occurred_at),
    });
  }
  return out.sort((a, b) => b.occurrences - a.occurrences);
}
