import type { ExpenseListItem } from '../expenses/ExpensesProvider';
import { resolvePersonalTxDeltaPaise, type ShareAllocation } from '../expenses/financialEngine';
import { getIstDateKey } from '../expenses/history';
import { amountNumberToPaise } from '../expenses/money';
import type { Budget, Category } from '../types/database';

export type DashboardScope = 'family' | 'personal';
export type JarStatus = 'on_track' | 'close' | 'over';

export interface BudgetJar {
  budgetId: string;
  memberId: string | null;
  categoryId: string;
  categoryName: string;
  allocatedPaise: number;
  spentPaise: number;
  leftPaise: number;
  percentUsed: number;
  status: JarStatus;
  statusLabel: string;
}

export interface TreemapBlock {
  key: string;
  categoryId: string | null;
  label: string;
  spentPaise: number;
  sharePercent: number;
  isPrivateGroup: boolean;
}

export interface BudgetDashboardSummary {
  monthKey: string;
  hasBudgets: boolean;
  totalBudgetPaise: number;
  spentInBudgetedPaise: number;
  safeToSpendPaise: number;
  overspendPaise: number;
  daysLeftInMonth: number;
  dailySafeLimitPaise: number;
  totalNetSpendPaise: number;
  privateTotalPaise: number;
  jars: BudgetJar[];
  treemap: TreemapBlock[];
}

export function getIstMonthKey(date: Date = new Date()): string {
  return getIstDateKey(date).slice(0, 7);
}

export function getPreviousMonthKey(monthKey: string): string {
  const [yStr, mStr] = monthKey.split('-');
  let year = Number.parseInt(yStr, 10);
  let month = Number.parseInt(mStr, 10) - 1;
  if (month <= 0) {
    month = 12;
    year -= 1;
  }
  return `${year}-${String(month).padStart(2, '0')}`;
}

export function getDaysLeftInIstMonth(now: Date = new Date()): number {
  const istKey = getIstDateKey(now); // YYYY-MM-DD
  const [y, m, d] = istKey.split('-').map((n) => Number.parseInt(n, 10));
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Math.max(1, lastDay - d + 1);
}

function formatRupeesShort(paise: number): string {
  const abs = Math.abs(paise) / 100;
  return `₹${new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: abs % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(abs)}`;
}

export function computeBudgetDashboard(params: {
  transactions: ExpenseListItem[];
  budgets: Budget[];
  categories: Category[];
  monthKey: string;
  scope: DashboardScope;
  currentUserId: string | null;
  targetMemberId?: string | null;
  sharesByTxId?: Map<string, ShareAllocation[]>;
  allTransactions?: ExpenseListItem[];
  now?: Date;
}): BudgetDashboardSummary {
  const {
    transactions,
    budgets,
    categories,
    monthKey,
    scope,
    currentUserId,
    targetMemberId,
    sharesByTxId,
    allTransactions,
    now = new Date(),
  } = params;

  const effectiveMemberId = scope === 'personal' ? (targetMemberId ?? currentUserId) : null;
  const catNameMap = new Map(categories.map((c) => [c.id, c.name]));
  const catSpendMap = new Map<string, number>();
  const txLookupSource = allTransactions && allTransactions.length >= transactions.length ? allTransactions : transactions;
  const txMap = new Map(txLookupSource.map((t) => [t.id, t]));
  const effectiveShares = sharesByTxId ?? new Map<string, ShareAllocation[]>();

  let totalNetSpendPaise = 0;
  let privateTotalPaise = 0;

  for (const tx of transactions) {
    if (tx.deleted_at || tx.is_demo || tx.status === 'flagged') continue;
    if (tx.type !== 'expense' && tx.type !== 'refund') continue;
    if (!getIstDateKey(tx.occurred_at).startsWith(monthKey)) continue;

    if (scope === 'family') {
      const delta = tx.type === 'expense' ? amountNumberToPaise(tx.amount) : -amountNumberToPaise(tx.amount);
      if (tx.is_private) {
        privateTotalPaise += delta;
        continue;
      }
      totalNetSpendPaise += delta;
      if (tx.category_id) {
        catSpendMap.set(tx.category_id, (catSpendMap.get(tx.category_id) ?? 0) + delta);
      }
      continue;
    }

    // Personal scope: use allocated share + individual + own private - allocated refund
    if (!effectiveMemberId) continue;
    if (effectiveMemberId !== currentUserId && tx.is_private) {
      privateTotalPaise += tx.type === 'expense' ? amountNumberToPaise(tx.amount) : -amountNumberToPaise(tx.amount);
      continue;
    }

    const { delta } = resolvePersonalTxDeltaPaise(tx, effectiveShares, effectiveMemberId, txMap);
    if (delta === 0) continue;

    totalNetSpendPaise += delta;
    if (tx.category_id) {
      catSpendMap.set(tx.category_id, (catSpendMap.get(tx.category_id) ?? 0) + delta);
    }
  }

  const monthBudgets = budgets.filter((b) =>
    b.month === monthKey &&
    (scope === 'family' ? b.member_id === null : b.member_id === effectiveMemberId)
  );
  let totalBudgetPaise = 0;
  let spentInBudgetedPaise = 0;

  const jars: BudgetJar[] = monthBudgets
    .map((b) => {
      const allocatedPaise = amountNumberToPaise(Number(b.amount));
      const spentPaise = Math.max(0, catSpendMap.get(b.category_id) ?? 0);
      totalBudgetPaise += allocatedPaise;
      spentInBudgetedPaise += spentPaise;

      const leftPaise = allocatedPaise - spentPaise;
      const percentUsed =
        allocatedPaise > 0 ? Math.round((spentPaise * 100) / allocatedPaise) : 0;

      let status: JarStatus = 'on_track';
      let statusLabel = 'On track';
      if (spentPaise > allocatedPaise) {
        status = 'over';
        statusLabel = `Over by ${formatRupeesShort(spentPaise - allocatedPaise)}`;
      } else if (allocatedPaise > 0 && spentPaise * 100 >= allocatedPaise * 80) {
        status = 'close';
        statusLabel = 'Close to limit (80%)';
      }

      return {
        budgetId: b.id,
        memberId: b.member_id,
        categoryId: b.category_id,
        categoryName: catNameMap.get(b.category_id) ?? 'Category',
        allocatedPaise,
        spentPaise,
        leftPaise,
        percentUsed,
        status,
        statusLabel,
      };
    })
    .sort((a, b) => b.percentUsed - a.percentUsed);

  const safeToSpendPaise = Math.max(0, totalBudgetPaise - spentInBudgetedPaise);
  const overspendPaise = Math.max(0, spentInBudgetedPaise - totalBudgetPaise);
  const daysLeftInMonth = getDaysLeftInIstMonth(now);
  const dailySafeLimitPaise = Math.floor(safeToSpendPaise / daysLeftInMonth);

  // Build treemap blocks (only positive spend; never expose private entries in family treemap)
  const rawBlocks: Omit<TreemapBlock, 'sharePercent'>[] = [];
  for (const [catId, spent] of catSpendMap.entries()) {
    if (spent > 0) {
      rawBlocks.push({
        key: catId,
        categoryId: catId,
        label: catNameMap.get(catId) ?? 'Other',
        spentPaise: spent,
        isPrivateGroup: false,
      });
    }
  }

  const treemapTotal = rawBlocks.reduce((acc, b) => acc + b.spentPaise, 0);
  const treemap: TreemapBlock[] = rawBlocks
    .sort((a, b) => b.spentPaise - a.spentPaise)
    .map((b) => ({
      ...b,
      sharePercent: treemapTotal > 0 ? Math.round((b.spentPaise * 100) / treemapTotal) : 0,
    }));

  return {
    monthKey,
    hasBudgets: monthBudgets.length > 0,
    totalBudgetPaise,
    spentInBudgetedPaise,
    safeToSpendPaise,
    overspendPaise,
    daysLeftInMonth,
    dailySafeLimitPaise,
    totalNetSpendPaise,
    privateTotalPaise,
    jars,
    treemap,
  };
}

export function compareMonthsPaise(
  currentMonthPaise: number,
  previousMonthPaise: number
): { diffPaise: number; percentChange: number | null } {
  const diffPaise = currentMonthPaise - previousMonthPaise;
  if (previousMonthPaise <= 0) {
    return { diffPaise, percentChange: null };
  }
  return {
    diffPaise,
    percentChange: Math.round((diffPaise * 100) / previousMonthPaise),
  };
}
