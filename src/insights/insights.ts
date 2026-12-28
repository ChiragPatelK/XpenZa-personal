import type { ExpenseListItem } from '../expenses/ExpensesProvider';
import { isMaskedPrivateEntry } from '../expenses/history';
import { amountNumberToPaise } from '../expenses/money';
import type { BillReminder } from '../types/database';
import { getDaysInMonth, getIstDateKey, getIstNowParts } from '../utils/istDate';

export interface UnusualSpendAlert {
  transactionId: string;
  categoryName: string;
  amount: number;
  median: number;
  ratio: number;
  earlierCount: number;
  occurredAt: string;
  note: string | null;
}

export interface PriceHikeAlert {
  vendor: string;
  previousAmount: number;
  latestAmount: number;
  increaseAmount: number;
  percentIncrease: number;
  latestOccurredAt: string;
}

export interface MonthForecast {
  monthKey: string;
  spendSoFarPaise: number;
  avgDailyNonRecurringPaise: number;
  daysElapsed: number;
  daysLeft: number;
  upcomingRemindersPaise: number;
  projectedTotalPaise: number;
}

function medianOf(nums: number[]): number {
  const sorted = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * Unusual spend: at least 10 earlier entries in the category, and amount >= 2x the median.
 */
export function detectUnusualSpend(
  transactions: ExpenseListItem[],
  currentUserId: string | null
): UnusualSpendAlert[] {
  const visible = transactions
    .filter(
      (t) =>
        t.type === 'expense' &&
        t.status === 'confirmed' &&
        !t.deleted_at &&
        !t.is_demo &&
        !isMaskedPrivateEntry(t, currentUserId) &&
        t.category_id
    )
    .sort((a, b) => a.occurred_at.localeCompare(b.occurred_at));

  const byCategory = new Map<string, ExpenseListItem[]>();
  const alerts: UnusualSpendAlert[] = [];

  for (const tx of visible) {
    const catId = tx.category_id!;
    const earlier = byCategory.get(catId) ?? [];
    if (earlier.length >= 10) {
      const med = medianOf(earlier.map((e) => Number(e.amount)));
      const amt = Number(tx.amount);
      if (med > 0 && amt >= 2 * med) {
        alerts.push({
          transactionId: tx.id,
          categoryName: tx.category_name || 'Other',
          amount: amt,
          median: Math.round(med * 100) / 100,
          ratio: Math.round((amt / med) * 10) / 10,
          earlierCount: earlier.length,
          occurredAt: tx.occurred_at,
          note: tx.note,
        });
      }
    }
    earlier.push(tx);
    byCategory.set(catId, earlier);
  }

  return alerts.sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
}

/**
 * Price hike: same vendor, recurring (>= 2 entries), latest charge higher than previous charge.
 */
export function detectPriceHikes(
  transactions: ExpenseListItem[],
  currentUserId: string | null
): PriceHikeAlert[] {
  const visible = transactions
    .filter(
      (t) =>
        t.type === 'expense' &&
        t.status === 'confirmed' &&
        !t.deleted_at &&
        !t.is_demo &&
        !isMaskedPrivateEntry(t, currentUserId) &&
        t.note &&
        t.note.trim().length >= 2
    )
    .sort((a, b) => a.occurred_at.localeCompare(b.occurred_at));

  const byVendor = new Map<string, { label: string; items: ExpenseListItem[] }>();
  for (const tx of visible) {
    const key = tx.note!.trim().toLowerCase();
    const entry = byVendor.get(key) ?? { label: tx.note!.trim(), items: [] };
    entry.items.push(tx);
    byVendor.set(key, entry);
  }

  const hikes: PriceHikeAlert[] = [];
  for (const { label, items } of byVendor.values()) {
    if (items.length < 2) continue;
    const prev = items[items.length - 2];
    const latest = items[items.length - 1];
    const prevAmt = Number(prev.amount);
    const latestAmt = Number(latest.amount);
    if (latestAmt > prevAmt && prevAmt > 0) {
      const inc = Math.round((latestAmt - prevAmt) * 100) / 100;
      const pct = Math.round(((latestAmt - prevAmt) / prevAmt) * 1000) / 10;
      hikes.push({
        vendor: label,
        previousAmount: prevAmt,
        latestAmount: latestAmt,
        increaseAmount: inc,
        percentIncrease: pct,
        latestOccurredAt: latest.occurred_at,
      });
    }
  }

  return hikes.sort((a, b) => b.increaseAmount - a.increaseAmount);
}

/**
 * Forecast = spend so far + average daily non-recurring spend * days left + upcoming reminders.
 */
export function computeMonthForecast(params: {
  transactions: ExpenseListItem[];
  reminders: BillReminder[];
  monthKey: string; // YYYY-MM
  now?: Date;
}): MonthForecast {
  const { transactions, reminders, monthKey, now = new Date() } = params;
  const [yStr, mStr] = monthKey.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const daysInMonth = getDaysInMonth(y, m);
  const istNow = getIstNowParts(now);
  const isCurrentMonth = istNow.year === y && istNow.month === m;
  const daysElapsed = isCurrentMonth ? Math.max(1, istNow.day) : daysInMonth;
  const daysLeft = isCurrentMonth ? Math.max(0, daysInMonth - daysElapsed) : 0;

  let grossPaise = 0;
  let refundPaise = 0;
  const monthExpenses: ExpenseListItem[] = [];

  for (const tx of transactions) {
    if (tx.deleted_at || tx.is_demo || tx.status !== 'confirmed') continue;
    if (!getIstDateKey(tx.occurred_at).startsWith(monthKey)) continue;
    if (tx.type === 'expense') {
      grossPaise += amountNumberToPaise(tx.amount);
      monthExpenses.push(tx);
    } else if (tx.type === 'refund') {
      refundPaise += amountNumberToPaise(tx.amount);
    }
  }

  const spendSoFarPaise = Math.max(0, grossPaise - refundPaise);

  // Exclude recurring bills matching reminder names from daily non-recurring average
  const reminderNames = new Set(reminders.map((r) => r.name.trim().toLowerCase()));
  let nonRecurringPaise = 0;
  for (const tx of monthExpenses) {
    const noteLower = (tx.note ?? '').trim().toLowerCase();
    if (noteLower && reminderNames.has(noteLower)) continue;
    nonRecurringPaise += amountNumberToPaise(tx.amount);
  }
  const netNonRecurringPaise = Math.max(0, nonRecurringPaise - refundPaise);
  const avgDailyNonRecurringPaise = Math.round(netNonRecurringPaise / daysElapsed);

  // Upcoming reminders due in remaining days of this month
  const todayStr = `${yStr}-${mStr}-${String(daysElapsed).padStart(2, '0')}`;
  const monthEndStr = `${yStr}-${mStr}-${String(daysInMonth).padStart(2, '0')}`;
  let upcomingRemindersPaise = 0;
  if (isCurrentMonth) {
    for (const r of reminders) {
      if (r.next_due > todayStr && r.next_due <= monthEndStr) {
        upcomingRemindersPaise += amountNumberToPaise(r.amount);
      }
    }
  }

  const projectedTotalPaise =
    spendSoFarPaise + avgDailyNonRecurringPaise * daysLeft + upcomingRemindersPaise;

  return {
    monthKey,
    spendSoFarPaise,
    avgDailyNonRecurringPaise,
    daysElapsed,
    daysLeft,
    upcomingRemindersPaise,
    projectedTotalPaise,
  };
}
