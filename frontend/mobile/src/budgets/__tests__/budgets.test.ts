import fs from 'fs';
import path from 'path';
import type { ExpenseListItem } from '../../expenses/ExpensesProvider';
import type { Budget, Category } from '../../types/database';
import {
  compareMonthsPaise,
  computeBudgetDashboard,
  getDaysLeftInIstMonth,
} from '../calculations';

const CATEGORIES: Category[] = [
  { id: 'cat-fuel', family_id: null, name: 'Fuel' },
  { id: 'cat-food', family_id: null, name: 'Food' },
  { id: 'cat-shop', family_id: null, name: 'Shopping' },
];

const BUDGETS: Budget[] = [
  { id: 'b-1', family_id: 'fam-1', member_id: null, category_id: 'cat-fuel', month: '2026-12', amount: 1000 },
  { id: 'b-2', family_id: 'fam-1', member_id: null, category_id: 'cat-food', month: '2026-12', amount: 2000 },
  { id: 'b-3', family_id: 'fam-1', member_id: 'user-b', category_id: 'cat-food', month: '2026-12', amount: 500 },
];

function makeTx(overrides: Partial<ExpenseListItem>): ExpenseListItem {
  return {
    id: 'tx-1',
    client_id: 'c-1',
    user_id: 'user-a',
    family_id: 'fam-1',
    type: 'expense',
    amount: 100,
    occurred_at: '2026-12-28T06:00:00Z',
    vendor_id: null,
    category_id: 'cat-fuel',
    payment_method: 'UPI',
    note: null,
    is_private: false,
    status: 'confirmed',
    refund_of_id: null,
    deleted_at: null,
    created_at: '2026-12-28T06:00:00Z',
    category_name: 'Fuel',
    owner_name: 'Aarav',
    ...overrides,
  };
}

describe('Phase 7 budget & dashboard calculations', () => {
  it('computes safe-to-spend using only budgeted categories, subtracts refunds, and excludes transfers/flagged', () => {
    const txs: ExpenseListItem[] = [
      makeTx({ id: '1', category_id: 'cat-fuel', amount: 850 }),
      makeTx({ id: '2', category_id: 'cat-fuel', type: 'refund', amount: 50 }), // net Fuel = 800 (80%)
      makeTx({ id: '3', category_id: 'cat-shop', amount: 5000 }), // unbudgeted category!
      makeTx({ id: '4', category_id: 'cat-food', type: 'transfer', amount: 900 }),
      makeTx({ id: '5', category_id: 'cat-food', status: 'flagged', amount: 900 }),
    ];

    // 2026-12-28 IST -> 4 days left (28, 29, 30, 31)
    const now = new Date('2026-12-28T06:00:00Z');
    expect(getDaysLeftInIstMonth(now)).toBe(4);

    const summary = computeBudgetDashboard({
      transactions: txs,
      budgets: BUDGETS,
      categories: CATEGORIES,
      monthKey: '2026-12',
      scope: 'family',
      currentUserId: 'user-a',
      now,
    });

    expect(summary.totalBudgetPaise).toBe(300000); // 1000 + 2000
    expect(summary.spentInBudgetedPaise).toBe(80000); // Fuel 800 only; Shopping excluded
    expect(summary.safeToSpendPaise).toBe(220000); // 2200
    expect(summary.overspendPaise).toBe(0);
    expect(summary.dailySafeLimitPaise).toBe(55000); // 2200 / 4 = 550
    expect(summary.totalNetSpendPaise).toBe(580000); // 800 + 5000

    const fuelJar = summary.jars.find((j) => j.categoryId === 'cat-fuel');
    expect(fuelJar?.status).toBe('close');
    expect(fuelJar?.statusLabel).toBe('Close to limit (80%)');
  });

  it('floors safe-to-spend at 0 and reports overspend separately', () => {
    const txs: ExpenseListItem[] = [
      makeTx({ id: '1', category_id: 'cat-fuel', amount: 1500 }),
      makeTx({ id: '2', category_id: 'cat-food', amount: 2000 }),
    ];

    const summary = computeBudgetDashboard({
      transactions: txs,
      budgets: BUDGETS,
      categories: CATEGORIES,
      monthKey: '2026-12',
      scope: 'family',
      currentUserId: 'user-a',
      now: new Date('2026-12-28T06:00:00Z'),
    });

    expect(summary.safeToSpendPaise).toBe(0);
    expect(summary.overspendPaise).toBe(50000);
    const fuelJar = summary.jars.find((j) => j.categoryId === 'cat-fuel');
    expect(fuelJar?.status).toBe('over');
    expect(fuelJar?.statusLabel).toBe('Over by ₹500');
  });

  it('keeps private entries out of family category jars and family treemap', () => {
    const txs: ExpenseListItem[] = [
      makeTx({ id: '1', category_id: 'cat-fuel', amount: 400, is_private: false }),
      makeTx({
        id: '2',
        user_id: 'user-b',
        category_id: 'cat-fuel',
        amount: 600,
        is_private: true,
      }),
    ];

    const summary = computeBudgetDashboard({
      transactions: txs,
      budgets: BUDGETS,
      categories: CATEGORIES,
      monthKey: '2026-12',
      scope: 'family',
      currentUserId: 'user-a',
    });

    const fuelJar = summary.jars.find((j) => j.categoryId === 'cat-fuel');
    expect(fuelJar?.spentPaise).toBe(40000); // private 600 NOT in Fuel jar
    expect(summary.privateTotalPaise).toBe(60000);
    expect(summary.totalNetSpendPaise).toBe(40000);

    expect(summary.treemap.map((b) => b.label)).toEqual(['Fuel']);
    expect(summary.treemap[0].isPrivateGroup).toBe(false);
    expect(summary.treemap[0].sharePercent).toBe(100);
  });

  it('separates member-specific budgets from family-wide budgets', () => {
    const txs: ExpenseListItem[] = [
      makeTx({ id: '1', user_id: 'user-a', category_id: 'cat-food', amount: 700 }),
      makeTx({ id: '2', user_id: 'user-b', category_id: 'cat-food', amount: 450 }),
    ];

    const memberSummary = computeBudgetDashboard({
      transactions: txs,
      budgets: BUDGETS,
      categories: CATEGORIES,
      monthKey: '2026-12',
      scope: 'personal',
      currentUserId: 'user-b',
      now: new Date('2026-12-28T06:00:00Z'),
    });

    expect(memberSummary.jars).toHaveLength(1);
    expect(memberSummary.jars[0].categoryId).toBe('cat-food');
    expect(memberSummary.jars[0].allocatedPaise).toBe(50000);
    expect(memberSummary.jars[0].spentPaise).toBe(45000);
    expect(memberSummary.jars[0].status).toBe('close');
  });

  it('compares current month against previous month', () => {
    const cmp = compareMonthsPaise(150000, 100000);
    expect(cmp.diffPaise).toBe(50000);
    expect(cmp.percentChange).toBe(50);
  });

  it('uses allocated split shares for personal budget spending', () => {
    const txs: ExpenseListItem[] = [
      makeTx({ id: 'split-1', user_id: 'user-a', category_id: 'cat-food', amount: 900 }),
    ];
    const shares = new Map([
      [
        'split-1',
        [
          { userId: 'user-a', sharePaise: 30000 },
          { userId: 'user-b', sharePaise: 30000 },
          { userId: 'user-c', sharePaise: 30000 },
        ],
      ],
    ]);

    const personalSummary = computeBudgetDashboard({
      transactions: txs,
      budgets: BUDGETS,
      categories: CATEGORIES,
      monthKey: '2026-12',
      scope: 'personal',
      currentUserId: 'user-a',
      sharesByTxId: shares,
    });

    expect(personalSummary.totalNetSpendPaise).toBe(30000);
  });
});

describe('Phase 7 SQL trigger checks', () => {
  const sql = fs.readFileSync(
    path.resolve(__dirname, '../../../../../backend/supabase/migrations/0010_member_budgets.sql'),
    'utf8'
  );

  it('restricts family-wide budgets to heads and supports member-specific budgets', () => {
    expect(sql).toContain('ADD COLUMN IF NOT EXISTS member_id');
    expect(sql).toContain('public.is_family_head(family_id)');
    expect(sql).toContain('OR member_id = auth.uid()');
    expect(sql).toContain('AND t.is_private = false');
  });
});
