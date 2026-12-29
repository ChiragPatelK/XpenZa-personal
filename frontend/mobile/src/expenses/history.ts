import type { ExpenseListItem } from './ExpensesProvider';
import type { ShareAllocation } from './financialEngine';
import { amountNumberToPaise } from './money';
import { getIstDateKey } from '../utils/istDate';

export { getIstDateKey };

export type ActivityTypeFilter = 'all' | 'expense' | 'split';

export interface HistoryFilters {
  query: string;
  typeFilter: ActivityTypeFilter;
  categoryId: string | null;
  privateOnly: boolean;
  monthKey?: string | null;
  memberId?: string | null;
  memberMatchMode?: 'owner' | 'paid_by' | 'has_share';
  dateFrom?: string | null;
  dateTo?: string | null;
  paymentMethod?: string | null;
  minPaise?: number | null;
  maxPaise?: number | null;
  strictMin?: boolean;
  strictMax?: boolean;
  splitOnly?: boolean;
  budgetDrilldown?: boolean;
}

export interface DayGroup {
  dateKey: string;
  label: string;
  items: ExpenseListItem[];
  dayNetExpensePaise: number;
}

export function isMaskedPrivateEntry(item: ExpenseListItem, currentUserId: string | null): boolean {
  return Boolean(item.is_private && (!currentUserId || item.user_id !== currentUserId));
}

export function filterTransactions(
  items: ExpenseListItem[],
  filters: HistoryFilters,
  currentUserId: string | null,
  sharesByTxId?: Map<string, ShareAllocation[]>
): ExpenseListItem[] {
  const q = filters.query.trim().toLowerCase();

  return items.filter((item) => {
    // Income and legacy transfers (allowances/loans) are excluded from active expense timelines
    if (item.type === 'income' || item.type === 'transfer') {
      return false;
    }

    if (filters.typeFilter === 'expense') {
      if (item.type !== 'expense' || (item.split_method && item.split_method !== 'none')) {
        return false;
      }
    } else if (filters.typeFilter === 'split') {
      if (!item.split_method || item.split_method === 'none') {
        return false;
      }
    }

    if (filters.privateOnly && !item.is_private) {
      return false;
    }

    const istKey = getIstDateKey(item.occurred_at);
    if (filters.monthKey && !istKey.startsWith(filters.monthKey)) {
      return false;
    }
    if (filters.dateFrom && istKey < filters.dateFrom) {
      return false;
    }
    if (filters.dateTo && istKey > filters.dateTo) {
      return false;
    }

    if (filters.splitOnly && (!item.split_method || item.split_method === 'none')) {
      return false;
    }

    if (filters.minPaise !== undefined && filters.minPaise !== null) {
      const amtPaise = amountNumberToPaise(item.amount);
      if (filters.strictMin ? amtPaise <= filters.minPaise : amtPaise < filters.minPaise) return false;
    }
    if (filters.maxPaise !== undefined && filters.maxPaise !== null) {
      const amtPaise = amountNumberToPaise(item.amount);
      if (filters.strictMax ? amtPaise >= filters.maxPaise : amtPaise > filters.maxPaise) return false;
    }

    if (filters.memberId) {
      const mode = filters.memberMatchMode ?? 'owner';
      if (mode === 'paid_by') {
        const payer = item.paid_by ?? item.user_id;
        if (payer !== filters.memberId) return false;
      } else if (mode === 'has_share') {
        const shares = sharesByTxId?.get(item.id) ?? [];
        const payer = item.paid_by ?? item.user_id;
        const hasShare =
          shares.some((s) => s.userId === filters.memberId) ||
          (shares.length === 0 && payer === filters.memberId);
        if (!hasShare) return false;
      } else if (item.user_id !== filters.memberId) {
        return false;
      }
    }

    if (filters.budgetDrilldown) {
      if (item.status === 'flagged') return false;
      const allowOwnPrivate = Boolean(filters.memberId && filters.memberId === currentUserId);
      if (item.is_private && !allowOwnPrivate) return false;
      if (item.type !== 'expense' && item.type !== 'refund') return false;
    }

    const masked = isMaskedPrivateEntry(item, currentUserId);

    // Masked private entries must never match by category or payment method
    if (filters.categoryId) {
      if (masked || item.category_id !== filters.categoryId) {
        return false;
      }
    }
    if (filters.paymentMethod) {
      if (masked || (item.payment_method ?? '').toLowerCase() !== filters.paymentMethod.toLowerCase()) {
        return false;
      }
    }

    if (!q) return true;

    const amountStr = String(item.amount);
    if (masked) {
      // Never search private note, category, vendor, or payment method
      return (
        amountStr.includes(q) ||
        item.owner_name.toLowerCase().includes(q) ||
        'private'.includes(q)
      );
    }

    return (
      amountStr.includes(q) ||
      item.owner_name.toLowerCase().includes(q) ||
      (item.category_name ?? '').toLowerCase().includes(q) ||
      (item.payment_method ?? '').toLowerCase().includes(q) ||
      (item.note ?? '').toLowerCase().includes(q)
    );
  });
}

export interface TransactionPresentation {
  polarity: 'expense' | 'income' | 'neutral';
  showSign: boolean;
  statusBadge: 'pending' | 'failed' | 'flagged' | 'transfer' | null;
}

export function getTransactionPresentation(
  item: Pick<ExpenseListItem, 'type' | 'status'>
): TransactionPresentation {
  const polarity: TransactionPresentation['polarity'] =
    item.type === 'income' || item.type === 'refund'
      ? 'income'
      : item.type === 'transfer'
        ? 'neutral'
        : 'expense';

  const statusBadge: TransactionPresentation['statusBadge'] =
    item.status === 'pending_sync'
      ? 'pending'
      : item.status === 'flagged'
        ? 'flagged'
        : item.type === 'transfer'
          ? 'transfer'
          : null;

  return {
    polarity,
    showSign: polarity !== 'neutral',
    statusBadge,
  };
}

export function calculateTotalsPaise(items: ExpenseListItem[]): {
  netExpensePaise: number;
  incomePaise: number;
} {
  let expensePaise = 0;
  let refundPaise = 0;
  let incomePaise = 0;

  for (const item of items) {
    if (item.deleted_at || item.status === 'flagged') continue;
    if (item.type === 'transfer') continue;

    const p = amountNumberToPaise(item.amount);
    if (item.type === 'expense') {
      expensePaise += p;
    } else if (item.type === 'refund') {
      refundPaise += p;
    } else if (item.type === 'income') {
      incomePaise += p;
    }
  }

  return {
    netExpensePaise: expensePaise - refundPaise,
    incomePaise,
  };
}

// getIstDateKey is re-exported from ../utils/istDate for fast UTC+05:30 arithmetic.

export function formatIstDayLabel(dateKey: string, now: Date = new Date()): string {
  const todayKey = getIstDateKey(now);
  const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const yesterdayKey = getIstDateKey(yesterday);

  if (dateKey === todayKey) return 'Today';
  if (dateKey === yesterdayKey) return 'Yesterday';

  const parsed = new Date(`${dateKey}T12:00:00+05:30`);
  if (Number.isNaN(parsed.getTime())) return dateKey;
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(parsed);
}

export function groupByIstDay(items: ExpenseListItem[], now: Date = new Date()): DayGroup[] {
  const groups = new Map<string, ExpenseListItem[]>();

  for (const item of items) {
    if (item.status === 'flagged') continue;
    const key = getIstDateKey(item.occurred_at);
    const list = groups.get(key) ?? [];
    list.push(item);
    groups.set(key, list);
  }

  return Array.from(groups.entries())
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([dateKey, groupItems]) => ({
      dateKey,
      label: formatIstDayLabel(dateKey, now),
      items: groupItems,
      dayNetExpensePaise: calculateTotalsPaise(groupItems).netExpensePaise,
    }));
}
