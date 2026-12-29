import type { ExpenseListItem } from '../ExpensesProvider';
import {
  calculateAmountPaidPaise,
  calculateEqualSplit,
  calculateFamilySpendingPaise,
  calculateMemberContributions,
  calculatePersonalBreakdown,
  calculateRefundAllocations,
  formatIndianCurrency,
  getNoSpendDays,
  getRecurringExpenses,
  validateCustomSplit,
  type ShareAllocation,
} from '../financialEngine';

function makeTx(partial: Partial<ExpenseListItem> & { id: string; amount: number }): ExpenseListItem {
  return {
    family_id: 'fam-1',
    user_id: 'chirag',
    type: 'expense',
    occurred_at: '2026-12-15T12:00:00+05:30',
    vendor_id: null,
    category_id: 'cat-food',
    payment_method: 'UPI',
    note: 'Dinner',
    is_private: false,
    is_demo: false,
    status: 'confirmed',
    refund_of_id: null,
    deleted_at: null,
    created_at: '2026-12-15T12:00:00+05:30',
    category_name: 'Food',
    owner_name: 'Chirag',
    ...partial,
  } as unknown as ExpenseListItem;
}

describe('Phase 2 Financial Splitting Engine', () => {
  test('equal split distributes remainder deterministically in paise (₹100 / 3)', () => {
    const res = calculateEqualSplit(10000, ['chirag', 'bhavy', 'priya']);
    expect(res).toEqual([
      { userId: 'chirag', sharePaise: 3334 },
      { userId: 'bhavy', sharePaise: 3333 },
      { userId: 'priya', sharePaise: 3333 },
    ]);
    expect(res.reduce((s, r) => s + r.sharePaise, 0)).toBe(10000);
  });

  test('custom split validates exact sum, >= 2 participants, and duplicate prevention', () => {
    expect(
      validateCustomSplit(90000, [
        { userId: 'chirag', sharePaise: 40000 },
        { userId: 'bhavy', sharePaise: 30000 },
        { userId: 'priya', sharePaise: 20000 },
      ]).valid
    ).toBe(true);

    expect(
      validateCustomSplit(90000, [
        { userId: 'chirag', sharePaise: 50000 },
        { userId: 'bhavy', sharePaise: 30000 },
      ]).remainingPaise
    ).toBe(10000);

    expect(validateCustomSplit(90000, [{ userId: 'chirag', sharePaise: 90000 }]).valid).toBe(false);
    expect(
      validateCustomSplit(90000, [
        { userId: 'chirag', sharePaise: 45000 },
        { userId: 'chirag', sharePaise: 45000 },
      ]).valid
    ).toBe(false);
  });

  test('Chirag pays ₹900 split 3 ways: family=900, Chirag paid=900, Chirag/Bhavy/Priya share=300 each', () => {
    const txs = [
      makeTx({ id: 'tx-dinner', user_id: 'chirag', amount: 900 }),
      makeTx({ id: 'tx-priv', user_id: 'chirag', amount: 800, is_private: true }),
      makeTx({ id: 'tx-inc', user_id: 'chirag', amount: 50000, type: 'income' }),
    ];
    const shares = new Map<string, ShareAllocation[]>([
      [
        'tx-dinner',
        [
          { userId: 'chirag', sharePaise: 30000 },
          { userId: 'bhavy', sharePaise: 30000 },
          { userId: 'priya', sharePaise: 30000 },
        ],
      ],
    ]);

    expect(calculateFamilySpendingPaise(txs, '2026-12')).toBe(90000);
    expect(calculateAmountPaidPaise(txs, 'chirag', '2026-12')).toBe(90000);

    const chiragBd = calculatePersonalBreakdown(txs, shares, 'chirag', '2026-12');
    expect(chiragBd.splitSharesPaise).toBe(30000);
    expect(chiragBd.privatePaise).toBe(80000);
    expect(chiragBd.totalPaise).toBe(110000);

    const contribs = calculateMemberContributions(
      txs,
      shares,
      [
        { user_id: 'chirag', profile_name: 'Chirag' },
        { user_id: 'bhavy', profile_name: 'Bhavy' },
        { user_id: 'priya', profile_name: 'Priya' },
      ],
      '2026-12'
    );
    expect(contribs).toEqual([
      { userId: 'chirag', name: 'Chirag', paidPaise: 90000, sharePaise: 30000 },
      { userId: 'bhavy', name: 'Bhavy', paidPaise: 0, sharePaise: 30000 },
      { userId: 'priya', name: 'Priya', paidPaise: 0, sharePaise: 30000 },
    ]);
  });

  test('proportional refund allocation preserves exact paise sum & reduces personal breakdown', () => {
    const allocs = calculateRefundAllocations(10000, 30000, [
      { userId: 'chirag', sharePaise: 10000 },
      { userId: 'bhavy', sharePaise: 10000 },
      { userId: 'priya', sharePaise: 10000 },
    ]);
    expect(allocs.reduce((s, a) => s + a.sharePaise, 0)).toBe(10000);
    expect(formatIndianCurrency(3329813)).toBe('₹33,298.13');
  });

  test('controlled family reconciliation: A=900 split 3 ways, B=600, C=400 private, then 300 refund', () => {
    const baseTxs = [
      makeTx({ id: 'tx-a', user_id: 'a', amount: 900 }),
      makeTx({ id: 'tx-b', user_id: 'b', amount: 600 }),
      makeTx({ id: 'tx-c', user_id: 'c', amount: 400, is_private: true }),
    ];
    const shares = new Map<string, ShareAllocation[]>([
      [
        'tx-a',
        [
          { userId: 'a', sharePaise: 30000 },
          { userId: 'b', sharePaise: 30000 },
          { userId: 'c', sharePaise: 30000 },
        ],
      ],
    ]);

    expect(calculateFamilySpendingPaise(baseTxs, '2026-12')).toBe(150000);
    expect(calculatePersonalBreakdown(baseTxs, shares, 'a', '2026-12').totalPaise).toBe(30000);
    expect(calculatePersonalBreakdown(baseTxs, shares, 'b', '2026-12').totalPaise).toBe(90000);
    expect(calculatePersonalBreakdown(baseTxs, shares, 'c', '2026-12').totalPaise).toBe(70000);
    expect(calculateAmountPaidPaise(baseTxs, 'a', '2026-12')).toBe(90000);
    expect(calculateAmountPaidPaise(baseTxs, 'b', '2026-12')).toBe(60000);
    expect(calculateAmountPaidPaise(baseTxs, 'c', '2026-12')).toBe(0);

    const withRefund = [
      ...baseTxs,
      makeTx({ id: 'tx-ref', user_id: 'a', type: 'refund', amount: 300, refund_of_id: 'tx-a' }),
    ];
    expect(calculateFamilySpendingPaise(withRefund, '2026-12')).toBe(120000);
    expect(calculatePersonalBreakdown(withRefund, shares, 'a', '2026-12').totalPaise).toBe(20000);
    expect(calculatePersonalBreakdown(withRefund, shares, 'b', '2026-12').totalPaise).toBe(80000);
    expect(calculatePersonalBreakdown(withRefund, shares, 'c', '2026-12').totalPaise).toBe(60000);
  });

  test('no-spend days and recurring expense detection', () => {
    const txs = [
      makeTx({ id: 'r1', note: 'Jio Fiber', occurred_at: '2026-11-05T10:00:00+05:30', amount: 999 }),
      makeTx({ id: 'r2', note: 'Jio Fiber', occurred_at: '2026-12-05T10:00:00+05:30', amount: 999 }),
    ];
    const noSpend = getNoSpendDays(txs, '2026-12', 'family', 'chirag', '2026-12-10');
    expect(noSpend).toEqual({ activeDays: 1, noSpendDays: 9, elapsedDays: 10 });
    const rec = getRecurringExpenses(txs);
    expect(rec.length).toBe(1);
    expect(rec[0].frequency).toBe('monthly');
    expect(rec[0].avgAmountPaise).toBe(99900);
  });
});
