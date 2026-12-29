import { computeBudgetDashboard, getIstMonthKey, getPreviousMonthKey } from '../budgets/calculations';
import type { ExpenseListItem } from '../expenses/ExpensesProvider';
import {
  calculateAmountPaidPaise,
  calculateFamilySpendingPaise,
  calculateMemberContributions,
  calculatePersonalSpendingPaise,
  formatIndianCurrency,
  getCategorySpending,
  getDailySpending,
  getSpendingComparison,
  type ShareAllocation,
} from '../expenses/financialEngine';
import { getIstDateKey } from '../expenses/history';
import { amountNumberToPaise } from '../expenses/money';
import { getUpcomingReminders } from '../money/familyMoney';
import type { BillReminder, Budget, Category } from '../types/database';

export interface AiActionLink {
  label: string;
  pathname: '/(tabs)/activity' | '/(tabs)/budget' | '/(tabs)/family' | '/analytics';
  params?: Record<string, string>;
}

export interface AiContextSnapshot {
  userId: string;
  familyId: string;
  expenses: ExpenseListItem[];
  sharesByTxId: Map<string, ShareAllocation[]>;
  categories: Category[];
  members: { user_id: string; profile_name: string }[];
  budgets: Budget[];
  reminders: BillReminder[];
  isHead: boolean;
}

export interface AiFollowUpContext {
  categoryId?: string | null;
  categoryName?: string | null;
  scope?: 'family' | 'personal';
  range?: 'today' | 'yesterday' | 'week' | 'this_month' | 'last_month';
}

export interface AiQueryResult {
  answer: string;
  actions: AiActionLink[];
  nextContext: AiFollowUpContext;
}

const CATEGORY_ALIASES: Record<string, string[]> = {
  fuel: ['petrol', 'diesel', 'fuel', 'cng', 'gasoline'],
  food: ['food', 'khana', 'dinner', 'lunch', 'breakfast', 'cafe', 'restaurant', 'zomato', 'swiggy', 'chai', 'tea', 'coffee'],
  groceries: ['groceries', 'grocery', 'sabzi', 'kirana', 'milk', 'doodh', 'vegetables', 'fruits'],
  bills: ['bills', 'bill', 'recharge', 'electricity', 'bijli', 'water', 'wifi', 'broadband', 'gas'],
  travel: ['travel', 'uber', 'ola', 'auto', 'cab', 'train', 'flight', 'bus', 'metro', 'ticket'],
  shopping: ['shopping', 'amazon', 'flipkart', 'myntra', 'kapde', 'clothes'],
  clothing: ['clothing', 'clothes', 'kapde', 'shirt', 'shoes'],
  health: ['health', 'medicine', 'dawai', 'doctor', 'hospital', 'medical', 'pharmacy'],
  entertainment: ['entertainment', 'movie', 'netflix', 'cinema', 'games'],
  education: ['education', 'school', 'college', 'tuition', 'books', 'fees'],
};

const MONTH_NAMES: Record<string, number> = {
  january: 1, jan: 1,
  february: 2, feb: 2,
  march: 3, mar: 3,
  april: 4, apr: 4,
  may: 5,
  june: 6, jun: 6,
  july: 7, jul: 7,
  august: 8, aug: 8,
  september: 9, sep: 9, sept: 9,
  october: 10, oct: 10,
  november: 11, nov: 11,
  december: 12, dec: 12,
};

function detectRange(
  q: string,
  prev?: AiFollowUpContext
): {
  kind: 'today' | 'yesterday' | 'week' | 'this_month' | 'last_month' | 'custom_range';
  startKey?: string;
  endKey?: string;
  monthKey: string;
  label: string;
} {
  const todayKey = getIstDateKey(new Date());
  const thisMonth = getIstMonthKey();
  const lastMonth = getPreviousMonthKey(thisMonth);

  // Check "between 10 and 20 December" or "10 to 20 Dec"
  const betweenMatch = q.match(
    /(?:between|from)\s+(\d{1,2})\s+(?:and|to|-)\s+(\d{1,2})\s+([a-z]+)/i
  );
  if (betweenMatch) {
    const d1 = Math.min(31, Math.max(1, Number(betweenMatch[1])));
    const d2 = Math.min(31, Math.max(1, Number(betweenMatch[2])));
    const mNum = MONTH_NAMES[betweenMatch[3].toLowerCase()];
    if (mNum) {
      const yr = Number(thisMonth.slice(0, 4));
      const pad = (n: number) => String(n).padStart(2, '0');
      const mk = `${yr}-${pad(mNum)}`;
      const startKey = `${mk}-${pad(Math.min(d1, d2))}`;
      const endKey = `${mk}-${pad(Math.max(d1, d2))}`;
      return {
        kind: 'custom_range',
        startKey,
        endKey,
        monthKey: mk,
        label: `${Math.min(d1, d2)}–${Math.max(d1, d2)} ${betweenMatch[3]}`,
      };
    }
  }

  if (/\b(yesterday|kal)\b/i.test(q)) {
    const yKey = getIstDateKey(new Date(Date.now() - 86400000));
    return { kind: 'yesterday', startKey: yKey, endKey: yKey, monthKey: yKey.slice(0, 7), label: 'yesterday' };
  }
  if (/\b(today|aaj)\b/i.test(q)) {
    return { kind: 'today', startKey: todayKey, endKey: todayKey, monthKey: thisMonth, label: 'today' };
  }
  if (/\b(this week|last 7 days|7 days|hafte)\b/i.test(q)) {
    const startKey = getIstDateKey(new Date(Date.now() - 6 * 86400000));
    return { kind: 'week', startKey, endKey: todayKey, monthKey: thisMonth, label: 'the last 7 days' };
  }
  if (/\b(last month|pichle mahine|previous month)\b/i.test(q)) {
    return { kind: 'last_month', monthKey: lastMonth, label: 'last month' };
  }
  if (/\b(this month|is mahine|iss mahine|current month)\b/i.test(q)) {
    return { kind: 'this_month', monthKey: thisMonth, label: 'this month' };
  }

  if (prev?.range === 'last_month') {
    return { kind: 'last_month', monthKey: lastMonth, label: 'last month' };
  }
  return { kind: 'this_month', monthKey: thisMonth, label: 'this month' };
}

function matchCategory(q: string, categories: Category[]): Category | null {
  const lower = q.toLowerCase();
  // Exact category name match first
  for (const c of categories) {
    if (lower.includes(c.name.toLowerCase())) return c;
  }
  // Alias match
  for (const [canonical, aliases] of Object.entries(CATEGORY_ALIASES)) {
    if (aliases.some((a) => new RegExp(`\\b${a}\\b`, 'i').test(lower))) {
      const found = categories.find((c) => c.name.toLowerCase() === canonical);
      if (found) return found;
    }
  }
  return null;
}

function matchMember(
  q: string,
  members: { user_id: string; profile_name: string }[]
): { user_id: string; profile_name: string } | null {
  const lower = q.toLowerCase();
  for (const m of members) {
    const first = m.profile_name.split(' ')[0].toLowerCase();
    if (first.length >= 2 && new RegExp(`\\b${first}\\b`, 'i').test(lower)) {
      return m;
    }
  }
  return null;
}

export function answerFinancialQuestion(
  question: string,
  snap: AiContextSnapshot,
  prevContext?: AiFollowUpContext
): AiQueryResult | null {
  const q = question.trim();
  if (!q) return null;
  const lower = q.toLowerCase();

  const isFollowUpOnly =
    /^(and\s+)?(last month|this month|yesterday|today)\??$/i.test(q) ||
    /\b(pichle mahine|aur last month)\b/i.test(lower);

  const range = detectRange(lower, isFollowUpOnly ? prevContext : undefined);
  const scope: 'family' | 'personal' = /\b(my|mera|meri|personal|maine|i spend|did i)\b/i.test(lower)
    ? 'personal'
    : isFollowUpOnly && prevContext?.scope
      ? prevContext.scope
      : 'family';

  const matchedCat =
    matchCategory(lower, snap.categories) ??
    (isFollowUpOnly && prevContext?.categoryId
      ? snap.categories.find((c) => c.id === prevContext.categoryId) ?? null
      : null);

  const matchedMember = matchMember(lower, snap.members);

  // Filter transactions for the resolved period
  const periodTxs = snap.expenses.filter((tx) => {
    if (tx.deleted_at || tx.is_demo || tx.status === 'flagged') return false;
    if (tx.type !== 'expense' && tx.type !== 'refund') return false;
    const dk = getIstDateKey(tx.occurred_at);
    if (range.startKey && range.endKey) {
      return dk >= range.startKey && dk <= range.endKey;
    }
    return dk.startsWith(range.monthKey);
  });

  // 1. Upcoming bills
  if (/\b(upcoming|bill|bills|reminder|due)\b/i.test(lower)) {
    const due = getUpcomingReminders(snap.reminders, 14);
    if (due.length === 0) {
      return {
        answer: 'You have no upcoming bills due in the next 14 days.',
        actions: [{ label: 'Open Budget', pathname: '/(tabs)/budget' }],
        nextContext: { scope },
      };
    }
    const list = due
      .slice(0, 4)
      .map((b) => `${b.name} (${formatIndianCurrency(amountNumberToPaise(b.amount))}, due ${b.next_due})`)
      .join(', ');
    return {
      answer: `You have ${due.length} upcoming bill${due.length > 1 ? 's' : ''}: ${list}.`,
      actions: [{ label: 'Open Budget', pathname: '/(tabs)/budget' }],
      nextContext: { scope },
    };
  }

  // 2. Budget status / why over budget / remaining
  if (/\b(budget|over budget|remaining|baki|limit|bacha)\b/i.test(lower)) {
    const dash = computeBudgetDashboard({
      transactions: snap.expenses,
      budgets: snap.budgets,
      categories: snap.categories,
      monthKey: range.monthKey,
      scope: snap.isHead && scope === 'family' ? 'family' : 'personal',
      currentUserId: snap.userId,
    });
    if (!dash.hasBudgets) {
      return {
        answer: `No budgets are configured for ${range.monthKey}.`,
        actions: [{ label: 'Set budget', pathname: '/(tabs)/budget' }],
        nextContext: { scope },
      };
    }
    const overJars = dash.jars.filter((j) => j.spentPaise > j.allocatedPaise);
    if (dash.overspendPaise > 0) {
      const topOver = overJars.sort((a, b) => b.spentPaise - a.spentPaise)[0];
      const reason = topOver
        ? ` ${topOver.categoryName} is over by ${formatIndianCurrency(topOver.spentPaise - topOver.allocatedPaise)} (${formatIndianCurrency(topOver.spentPaise)} of ${formatIndianCurrency(topOver.allocatedPaise)}).`
        : '';
      return {
        answer: `You are over budget by ${formatIndianCurrency(dash.overspendPaise)} (${formatIndianCurrency(dash.spentInBudgetedPaise)} spent of ${formatIndianCurrency(dash.totalBudgetPaise)}).${reason}`,
        actions: [{ label: 'Open Budget', pathname: '/(tabs)/budget' }],
        nextContext: { scope },
      };
    }
    return {
      answer: `You have ${formatIndianCurrency(dash.safeToSpendPaise)} remaining in your budget (${formatIndianCurrency(dash.spentInBudgetedPaise)} spent of ${formatIndianCurrency(dash.totalBudgetPaise)}).`,
      actions: [{ label: 'Open Budget', pathname: '/(tabs)/budget' }],
      nextContext: { scope },
    };
  }

  // 3. Who paid the most / Who spent the most / Member paid or share
  if (
    /\b(who paid|kisne pay|top payer|most paid)\b/i.test(lower) ||
    (matchedMember && /\b(paid|pay|diya|kharch)\b/i.test(lower))
  ) {
    const contribs = calculateMemberContributions(periodTxs, snap.sharesByTxId, snap.members);
    if (matchedMember) {
      const c = contribs.find((m) => m.userId === matchedMember.user_id);
      if (!c) return null;
      return {
        answer: `${c.name} paid ${formatIndianCurrency(c.paidPaise)} and has an allocated share of ${formatIndianCurrency(c.sharePaise)} ${range.label}.`,
        actions: [
          {
            label: `View ${c.name.split(' ')[0]}'s expenses`,
            pathname: '/(tabs)/activity',
            params: { memberId: c.userId },
          },
        ],
        nextContext: { scope: 'family' },
      };
    }
    const sorted = [...contribs].sort((a, b) => b.paidPaise - a.paidPaise);
    const top = sorted[0];
    if (!top || top.paidPaise === 0) {
      return {
        answer: `No family payments were recorded ${range.label}.`,
        actions: [{ label: 'View Activity', pathname: '/(tabs)/activity' }],
        nextContext: { scope: 'family' },
      };
    }
    return {
      answer: `${top.name} paid the most ${range.label} at ${formatIndianCurrency(top.paidPaise)} (allocated share: ${formatIndianCurrency(top.sharePaise)}).`,
      actions: [
        {
          label: `View ${top.name.split(' ')[0]}'s payments`,
          pathname: '/(tabs)/activity',
          params: { memberId: top.userId },
        },
        { label: 'Open Family', pathname: '/(tabs)/family' },
      ],
      nextContext: { scope: 'family' },
    };
  }

  if (/\b(who spent|sabse zyada kharcha|top spender|kisne kiya)\b/i.test(lower)) {
    const contribs = calculateMemberContributions(periodTxs, snap.sharesByTxId, snap.members);
    const sorted = [...contribs].sort((a, b) => b.sharePaise - a.sharePaise);
    const top = sorted[0];
    if (!top || top.sharePaise === 0) {
      return {
        answer: `No family spending was recorded ${range.label}.`,
        actions: [{ label: 'View Activity', pathname: '/(tabs)/activity' }],
        nextContext: { scope: 'family' },
      };
    }
    return {
      answer: `${top.name} spent the most ${range.label} with an allocated share of ${formatIndianCurrency(top.sharePaise)} (and paid ${formatIndianCurrency(top.paidPaise)}).`,
      actions: [{ label: 'Open Family', pathname: '/(tabs)/family' }],
      nextContext: { scope: 'family' },
    };
  }

  // 4. What is my share of family expenses?
  if (/\b(my share|mera share)\b/i.test(lower)) {
    const contribs = calculateMemberContributions(periodTxs, snap.sharesByTxId, snap.members);
    const me = contribs.find((m) => m.userId === snap.userId);
    const paid = calculateAmountPaidPaise(periodTxs, snap.userId);
    return {
      answer: `Your allocated share of family expenses ${range.label} is ${formatIndianCurrency(me?.sharePaise ?? 0)} (you paid ${formatIndianCurrency(paid)}).`,
      actions: [{ label: 'Open Family', pathname: '/(tabs)/family' }],
      nextContext: { scope: 'personal' },
    };
  }

  // 5. Compare this month with last month
  if (/\b(compare|pichle mahine se|vs last month|more than last month)\b/i.test(lower)) {
    const thisM = getIstMonthKey();
    const lastM = getPreviousMonthKey(thisM);
    const currPaise =
      scope === 'family'
        ? calculateFamilySpendingPaise(snap.expenses, thisM)
        : calculatePersonalSpendingPaise(snap.expenses, snap.sharesByTxId, snap.userId, thisM);
    const prevPaise =
      scope === 'family'
        ? calculateFamilySpendingPaise(snap.expenses, lastM)
        : calculatePersonalSpendingPaise(snap.expenses, snap.sharesByTxId, snap.userId, lastM);
    const cmp = getSpendingComparison(currPaise, prevPaise);
    const pctNote =
      cmp.percentChange === null
        ? ''
        : ` (${Math.abs(cmp.percentChange)}% ${cmp.direction === 'down' ? 'less' : cmp.direction === 'up' ? 'more' : 'same'})`;
    return {
      answer: `${scope === 'family' ? 'Family' : 'Your personal'} spending this month is ${formatIndianCurrency(currPaise)} compared to ${formatIndianCurrency(prevPaise)} last month${pctNote}.`,
      actions: [{ label: 'Open Spend Analysis', pathname: '/analytics' }],
      nextContext: { scope },
    };
  }

  // 6. Expenses above ₹X / Biggest expense
  const aboveMatch = lower.match(/\b(?:above|over|more than|se zyada)\s*₹?\s*(\d+(?:\.\d{1,2})?)/i);
  if (aboveMatch) {
    const thresholdPaise = Math.round(Number(aboveMatch[1]) * 100);
    const matches = periodTxs.filter(
      (t) =>
        t.type === 'expense' &&
        (!t.is_private || t.user_id === snap.userId) &&
        amountNumberToPaise(t.amount) > thresholdPaise
    );
    if (matches.length === 0) {
      return {
        answer: `No expenses above ${formatIndianCurrency(thresholdPaise)} were found ${range.label}.`,
        actions: [{ label: 'View Activity', pathname: '/(tabs)/activity' }],
        nextContext: { scope },
      };
    }
    const total = matches.reduce((s, t) => s + amountNumberToPaise(t.amount), 0);
    return {
      answer: `Found ${matches.length} expense${matches.length > 1 ? 's' : ''} above ${formatIndianCurrency(thresholdPaise)} ${range.label}, totaling ${formatIndianCurrency(total)}.`,
      actions: [{ label: 'View Activity', pathname: '/(tabs)/activity' }],
      nextContext: { scope },
    };
  }

  if (/\b(biggest|largest|highest expense|sabse bada)\b/i.test(lower)) {
    const visible = periodTxs.filter(
      (t) => t.type === 'expense' && (!t.is_private || t.user_id === snap.userId)
    );
    const top = [...visible].sort((a, b) => Number(b.amount) - Number(a.amount))[0];
    if (!top) {
      return {
        answer: `No expenses were recorded ${range.label}.`,
        actions: [{ label: 'View Activity', pathname: '/(tabs)/activity' }],
        nextContext: { scope },
      };
    }
    const label = top.note?.trim() || top.category_name || 'Expense';
    return {
      answer: `Your biggest expense ${range.label} was ${label} (${top.category_name ?? 'Other'}) for ${formatIndianCurrency(amountNumberToPaise(top.amount))} on ${getIstDateKey(top.occurred_at)}.`,
      actions: [{ label: 'View Activity', pathname: '/(tabs)/activity' }],
      nextContext: { scope },
    };
  }

  // 7. Category ranking ("Which category has the highest spending?")
  if (/\b(which category|top category|highest category|most spent category|kis category)\b/i.test(lower)) {
    const cats = getCategorySpending(periodTxs, snap.sharesByTxId, scope, snap.userId);
    const top = cats[0];
    if (!top) {
      return {
        answer: `No category spending was recorded ${range.label}.`,
        actions: [{ label: 'Open Spend Analysis', pathname: '/analytics' }],
        nextContext: { scope },
      };
    }
    return {
      answer: `${top.categoryName} is your highest spending category ${range.label} at ${formatIndianCurrency(top.paise)} (${top.percent}% of ${scope} spending across ${top.count} expense${top.count > 1 ? 's' : ''}).`,
      actions: top.categoryId
        ? [
            {
              label: `View ${top.categoryName}`,
              pathname: '/(tabs)/activity',
              params: { categoryId: top.categoryId },
            },
          ]
        : [{ label: 'Open Spend Analysis', pathname: '/analytics' }],
      nextContext: { scope, categoryId: top.categoryId, categoryName: top.categoryName },
    };
  }

  // 8. Specific Category spending ("Is mahine Food pe kitna kharcha hua?" / "Petrol pe kitna kharcha hua?")
  if (matchedCat) {
    const cats = getCategorySpending(periodTxs, snap.sharesByTxId, scope, snap.userId);
    const row = cats.find((c) => c.categoryId === matchedCat.id);
    const totalPaise =
      scope === 'family'
        ? calculateFamilySpendingPaise(periodTxs)
        : calculatePersonalSpendingPaise(periodTxs, snap.sharesByTxId, snap.userId);
    if (!row || row.paise === 0) {
      return {
        answer: `You spent ₹0 on ${matchedCat.name} ${range.label} (${scope} scope).`,
        actions: [
          {
            label: `View ${matchedCat.name}`,
            pathname: '/(tabs)/activity',
            params: { categoryId: matchedCat.id },
          },
        ],
        nextContext: {
          scope,
          categoryId: matchedCat.id,
          categoryName: matchedCat.name,
          range: range.kind === 'custom_range' ? 'this_month' : range.kind,
        },
      };
    }
    const pctStr = totalPaise > 0 ? ` That is ${row.percent === 0.5 ? '<1' : row.percent}% of your ${scope} spending.` : '';
    return {
      answer: `You spent ${formatIndianCurrency(row.paise)} on ${matchedCat.name} ${range.label} across ${row.count} expense${row.count > 1 ? 's' : ''}.${pctStr}`,
      actions: [
        {
          label: `View ${row.count} ${matchedCat.name} expense${row.count > 1 ? 's' : ''}`,
          pathname: '/(tabs)/activity',
          params: { categoryId: matchedCat.id },
        },
        { label: 'Open Spend Analysis', pathname: '/analytics' },
      ],
      nextContext: {
        scope,
        categoryId: matchedCat.id,
        categoryName: matchedCat.name,
        range: range.kind === 'custom_range' ? 'this_month' : range.kind,
      },
    };
  }

  // 9. General total spending ("How much did we spend this month?" / "today" / "yesterday" / "between 10 and 20 Dec")
  if (
    /\b(spend|spent|kharch|kharcha|total|kitna|kitne|how much)\b/i.test(lower) ||
    isFollowUpOnly
  ) {
    if (range.kind === 'today' || range.kind === 'yesterday') {
      const daily = getDailySpending(
        snap.expenses,
        snap.sharesByTxId,
        range.startKey!,
        scope,
        snap.userId
      );
      return {
        answer: `${scope === 'family' ? 'Family' : 'Your personal'} spending ${range.label} (${range.startKey}) was ${formatIndianCurrency(daily.totalPaise)} across ${daily.count} expense${daily.count === 1 ? '' : 's'}.`,
        actions: [{ label: 'View Activity', pathname: '/(tabs)/activity' }],
        nextContext: { scope, range: range.kind },
      };
    }
    const totalPaise =
      scope === 'family'
        ? calculateFamilySpendingPaise(periodTxs)
        : calculatePersonalSpendingPaise(periodTxs, snap.sharesByTxId, snap.userId);
    const count = periodTxs.filter(
      (t) => t.type === 'expense' && (scope === 'family' ? !t.is_private : !t.is_private || t.user_id === snap.userId)
    ).length;
    return {
      answer: `${scope === 'family' ? 'Family' : 'Your personal'} spending ${range.label} is ${formatIndianCurrency(totalPaise)} across ${count} expense${count === 1 ? '' : 's'}.`,
      actions: [
        { label: 'View Activity', pathname: '/(tabs)/activity' },
        { label: 'Open Spend Analysis', pathname: '/analytics' },
      ],
      nextContext: {
        scope,
        range: range.kind === 'custom_range' ? 'this_month' : range.kind,
      },
    };
  }

  return null;
}
