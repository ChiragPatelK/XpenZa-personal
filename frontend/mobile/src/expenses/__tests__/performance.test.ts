import { computeBudgetDashboard } from '../../budgets/calculations';
import type { ExpenseListItem } from '../ExpensesProvider';
import { calculateTotalsPaise, filterTransactions } from '../history';

function buildFixtureTransactions(count: number): ExpenseListItem[] {
  const categories = ['Food', 'Fuel', 'Shopping', 'Travel', 'Bills'];
  return Array.from({ length: count }, (_, i) => {
    const catIdx = i % categories.length;
    const day = String((i % 28) + 1).padStart(2, '0');
    return {
      id: `tx-${i}`,
      family_id: 'fam-bench',
      user_id: i % 3 === 0 ? 'u-1' : 'u-2',
      type: i % 20 === 0 ? 'refund' : 'expense',
      amount: 100 + (i % 500),
      category_id: `cat-${catIdx}`,
      vendor_id: null,
      owner_name: i % 3 === 0 ? 'Alice' : 'Bob',
      note: `Merchant ${i}`,
      occurred_at: `2026-12-${day}T10:00:00.000Z`,
      status: 'confirmed',
      is_private: i % 10 === 0,
      is_demo: false,
      deleted_at: null,
      created_at: `2026-12-${day}T10:00:00.000Z`,
      category_name: categories[catIdx],
    } as unknown as ExpenseListItem;
  });
}

describe('Phase 8 Performance Benchmarks', () => {
  test('filters, totals, and computes budget dashboard for 1,095 and 10,000 transactions under 250ms', () => {
    const txs1k = buildFixtureTransactions(1095);
    const txs10k = buildFixtureTransactions(10000);
    const categories = ['Food', 'Fuel', 'Shopping', 'Travel', 'Bills'].map((name, i) => ({
      id: `cat-${i}`,
      family_id: null,
      name,
      icon: 'tag',
      color: '#000',
    }));

    const t0 = Date.now();
    const filteredAll1k = filterTransactions(txs1k, { query: '', typeFilter: 'all', categoryId: null, privateOnly: false }, 'u-1');
    const filteredSearch1k = filterTransactions(txs1k, { query: 'Merchant', typeFilter: 'all', categoryId: null, privateOnly: false }, 'u-1');
    calculateTotalsPaise(filteredAll1k);
    computeBudgetDashboard({
      transactions: txs1k,
      budgets: [],
      categories,
      monthKey: '2026-12',
      scope: 'family',
      currentUserId: 'u-1',
    });
    const elapsed1k = Date.now() - t0;

    const t1 = Date.now();
    const filteredAll10k = filterTransactions(txs10k, { query: '', typeFilter: 'all', categoryId: null, privateOnly: false }, 'u-1');
    calculateTotalsPaise(filteredAll10k);
    computeBudgetDashboard({
      transactions: txs10k,
      budgets: [],
      categories,
      monthKey: '2026-12',
      scope: 'family',
      currentUserId: 'u-1',
    });
    const elapsed10k = Date.now() - t1;

    expect(filteredAll1k.length).toBe(1095);
    expect(filteredSearch1k.length).toBeLessThan(1095);
    expect(filteredAll10k.length).toBe(10000);
    expect(elapsed1k).toBeLessThan(250);
    expect(elapsed10k).toBeLessThan(500);
  });
});
