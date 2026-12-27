import type { ExpenseListItem } from './ExpensesProvider';
import { amountNumberToPaise } from './money';

export type ActivityTypeFilter = 'all' | 'expense' | 'income';

export interface HistoryFilters {
  query: string;
  typeFilter: ActivityTypeFilter;
  categoryId: string | null;
  privateOnly: boolean;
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
  currentUserId: string | null
): ExpenseListItem[] {
  const q = filters.query.trim().toLowerCase();

  return items.filter((item) => {
    if (filters.typeFilter !== 'all' && item.type !== filters.typeFilter) {
      return false;
    }

    if (filters.privateOnly && !item.is_private) {
      return false;
    }

    const masked = isMaskedPrivateEntry(item, currentUserId);

    // Masked private entries must never match by category
    if (filters.categoryId) {
      if (masked || item.category_id !== filters.categoryId) {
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

export function getIstDateKey(isoOrDate: string | Date): string {
  const date = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(date.getTime())) return '1970-01-01';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  const year = parts.find((p) => p.type === 'year')?.value ?? '1970';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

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
