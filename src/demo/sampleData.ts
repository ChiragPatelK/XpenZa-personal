import type { ExpenseListItem } from '../expenses/ExpensesProvider';

/**
 * Generates 1 full year (365 days, ~1,100 entries) of synthetic household transactions
 * strictly for automated performance benchmarking (Home/Budget < 2s requirement).
 */
export function generateYearPerfData(baseDate = new Date('2026-12-28T12:00:00+05:30')): ExpenseListItem[] {
  const cats = [
    { id: 'c-food', name: 'Food' },
    { id: 'c-groc', name: 'Groceries' },
    { id: 'c-fuel', name: 'Fuel' },
    { id: 'c-travel', name: 'Travel' },
    { id: 'c-shop', name: 'Shopping' },
    { id: 'c-bills', name: 'Bills' },
  ];
  const out: ExpenseListItem[] = [];
  const startMs = baseDate.getTime() - 364 * 24 * 60 * 60 * 1000;

  for (let d = 0; d < 365; d++) {
    for (let k = 0; k < 3; k++) {
      const cat = cats[(d + k) % cats.length];
      const dt = new Date(startMs + d * 24 * 60 * 60 * 1000 + k * 3600 * 1000);
      out.push({
        id: `perf-${d}-${k}`,
        client_id: `perf-c-${d}-${k}`,
        user_id: k === 2 ? 'u-2' : 'u-1',
        family_id: 'f-1',
        type: 'expense',
        amount: 100 + ((d * 17 + k * 53) % 900),
        occurred_at: dt.toISOString(),
        vendor_id: null,
        category_id: cat.id,
        payment_method: k % 2 === 0 ? 'UPI' : 'Card',
        note: `Item ${d}-${k}`,
        is_private: k === 2 && d % 10 === 0,
        status: 'confirmed',
        refund_of_id: null,
        deleted_at: null,
        created_at: dt.toISOString(),
        category_name: cat.name,
        owner_name: k === 2 ? 'Spouse' : 'You',
      });
    }
  }
  return out;
}
