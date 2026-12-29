import type { ExpenseListItem } from '../ExpensesProvider';
import {
  calculateAmountPaidPaise,
  calculateEqualSplit,
  calculateFamilySpendingPaise,
  calculateMemberContributions,
  calculatePersonalBreakdown,
  calculatePersonalSpendingPaise,
  calculateRefundAllocations,
  formatIndianCurrency,
  getCategorySpending,
  getMerchantSpending,
  getMonthlyDailyHeatmap,
  getNoSpendDays,
  getPaymentMethodSpending,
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

describe('V2.3 Required Financial Reconciliation Fixture (Chirag, Bhavy, Priya)', () => {
  const tx1 = makeTx({
    id: 'tx-split-900',
    user_id: 'chirag',
    amount: 900,
    note: 'Spice Garden',
    category_id: 'cat-food',
    category_name: 'Food',
    payment_method: 'UPI',
    occurred_at: '2026-12-10T20:00:00+05:30',
  });
  const tx2 = makeTx({
    id: 'tx-bhavy-600',
    user_id: 'bhavy',
    amount: 600,
    note: 'Kirana',
    category_id: 'cat-groc',
    category_name: 'Groceries',
    payment_method: 'Card',
    occurred_at: '2026-12-12T11:00:00+05:30',
  });
  const tx3 = makeTx({
    id: 'tx-priya-priv-400',
    user_id: 'priya',
    amount: 400,
    note: 'Gift',
    category_id: 'cat-gift',
    category_name: 'Gift',
    is_private: true,
    payment_method: 'UPI',
    occurred_at: '2026-12-14T15:00:00+05:30',
  });
  const shares = new Map<string, ShareAllocation[]>([
    [
      'tx-split-900',
      [
        { userId: 'chirag', sharePaise: 30000 },
        { userId: 'bhavy', sharePaise: 30000 },
        { userId: 'priya', sharePaise: 30000 },
      ],
    ],
  ]);
  const txs = [tx1, tx2, tx3];
  const members = [
    { user_id: 'chirag', profile_name: 'Chirag' },
    { user_id: 'bhavy', profile_name: 'Bhavy' },
    { user_id: 'priya', profile_name: 'Priya' },
  ];

  test('26.1 reconciles Family, Personal, Paid, Merchant, Payment Method, and Category totals', () => {
    expect(calculateFamilySpendingPaise(txs, '2026-12')).toBe(150000);
    expect(calculatePersonalSpendingPaise(txs, shares, 'chirag', '2026-12')).toBe(30000);
    expect(calculatePersonalSpendingPaise(txs, shares, 'bhavy', '2026-12')).toBe(90000);
    expect(calculatePersonalSpendingPaise(txs, shares, 'priya', '2026-12')).toBe(70000);

    const contribs = calculateMemberContributions(txs, shares, members, '2026-12');
    expect(contribs.find((c) => c.userId === 'chirag')?.paidPaise).toBe(90000);
    expect(contribs.find((c) => c.userId === 'bhavy')?.paidPaise).toBe(60000);
    expect(contribs.find((c) => c.userId === 'priya')?.paidPaise).toBe(0);

    // Merchant analytics: Chirag's personal Spice Garden spending is ₹300 (allocated), not ₹900
    const famMerch = getMerchantSpending(txs, 'family', 'chirag', '2026-12', shares);
    expect(famMerch.find((m) => m.merchant === 'Spice Garden')?.paise).toBe(90000);
    const chiragMerch = getMerchantSpending(txs, 'personal', 'chirag', '2026-12', shares);
    expect(chiragMerch.find((m) => m.merchant === 'Spice Garden')?.paise).toBe(30000);

    // Payment method analytics: Chirag's personal UPI allocated is ₹300, paid is ₹900
    const chiragUpiAlloc = getPaymentMethodSpending(txs, 'personal', 'chirag', '2026-12', shares, txs, 'allocated');
    expect(chiragUpiAlloc.find((p) => p.method === 'UPI')?.paise).toBe(30000);
    const chiragUpiPaid = getPaymentMethodSpending(txs, 'personal', 'chirag', '2026-12', shares, txs, 'paid');
    expect(chiragUpiPaid.find((p) => p.method === 'UPI')?.paise).toBe(90000);

    // Personal category analytics preserves Priya's own private category identity
    const priyaCats = getCategorySpending(txs, shares, 'personal', 'priya', '2026-12');
    expect(priyaCats.find((c) => c.categoryName === 'Gift')?.paise).toBe(40000);
  });

  test('26.2 reconciles ₹300 refund on ₹900 shared expense (same month & cross-period)', () => {
    const refundSameMonth = makeTx({
      id: 'tx-refund-300',
      user_id: 'chirag',
      type: 'refund',
      amount: 300,
      refund_of_id: 'tx-split-900',
      note: 'Spice Garden refund',
      category_id: 'cat-food',
      category_name: 'Food',
      payment_method: 'UPI',
      occurred_at: '2026-12-16T10:00:00+05:30',
    });
    const withRefund = [...txs, refundSameMonth];
    expect(calculateFamilySpendingPaise(withRefund, '2026-12')).toBe(120000);
    expect(calculatePersonalSpendingPaise(withRefund, shares, 'chirag', '2026-12')).toBe(20000);
    expect(calculatePersonalSpendingPaise(withRefund, shares, 'bhavy', '2026-12')).toBe(80000);
    expect(calculatePersonalSpendingPaise(withRefund, shares, 'priya', '2026-12')).toBe(60000);

    // Cross-period: original ₹900 on 2026-11-28, refund ₹300 on 2026-12-03
    const novSplit = makeTx({ ...tx1, id: 'nov-split', occurred_at: '2026-11-28T20:00:00+05:30' });
    const decRefund = makeTx({
      id: 'dec-refund',
      user_id: 'chirag',
      type: 'refund',
      amount: 300,
      refund_of_id: 'nov-split',
      note: '',
      category_id: 'cat-food',
      category_name: 'Food',
      payment_method: 'UPI',
      occurred_at: '2026-12-03T10:00:00+05:30',
    });
    const crossShares = new Map<string, ShareAllocation[]>([
      [
        'nov-split',
        [
          { userId: 'chirag', sharePaise: 30000 },
          { userId: 'bhavy', sharePaise: 30000 },
          { userId: 'priya', sharePaise: 30000 },
        ],
      ],
    ]);
    const allCross = [novSplit, decRefund];
    const decSlice = [decRefund];
    // Passing allCross ensures Dec refund finds Nov parent and reduces Chirag's breakdown by ₹100
    const bd = calculatePersonalBreakdown(decSlice, crossShares, 'chirag', '2026-12', allCross);
    expect(bd.refundReductionPaise).toBe(10000);

    // Single-pass heatmap produces accurate daily buckets
    const hm = getMonthlyDailyHeatmap(txs, shares, '2026-12', 'family', 'chirag');
    expect(hm.get('2026-12-10')?.paise).toBe(90000);
    expect(hm.get('2026-12-14')).toBeUndefined(); // Priya's private entry excluded from family heatmap
  });

  test('preserves signed negative net spending when refunds exceed expenses and isolates private refunds', () => {
    const decExpense = makeTx({
      id: 'dec-exp-500',
      user_id: 'chirag',
      amount: 500,
      occurred_at: '2026-12-05T12:00:00+05:30',
    });
    const decBigRefund = makeTx({
      id: 'dec-ref-1000',
      user_id: 'chirag',
      type: 'refund',
      amount: 1000,
      occurred_at: '2026-12-08T12:00:00+05:30',
    });
    expect(calculateFamilySpendingPaise([decExpense, decBigRefund], '2026-12')).toBe(-50000);
    expect(formatIndianCurrency(-50000)).toBe('−₹500');

    // Refund linked to a private expense must never reduce family spending
    const privParent = makeTx({
      id: 'priv-p',
      user_id: 'priya',
      amount: 800,
      is_private: true,
      occurred_at: '2026-12-02T12:00:00+05:30',
    });
    const privRefund = makeTx({
      id: 'priv-r',
      user_id: 'priya',
      type: 'refund',
      amount: 300,
      refund_of_id: 'priv-p',
      is_private: false,
      occurred_at: '2026-12-06T12:00:00+05:30',
    });
    expect(
      calculateFamilySpendingPaise([decExpense, privParent, privRefund], '2026-12')
    ).toBe(50000);
  });

  test('isolates private refunds from public member contributions', () => {
    const pubExp = makeTx({
      id: 'pub-1000',
      user_id: 'priya',
      amount: 1000,
      is_private: false,
      occurred_at: '2026-12-10T12:00:00+05:30',
    });
    const privExp = makeTx({
      id: 'priv-800',
      user_id: 'priya',
      amount: 800,
      is_private: true,
      occurred_at: '2026-12-11T12:00:00+05:30',
    });
    const privRef = makeTx({
      id: 'priv-ref-300',
      user_id: 'priya',
      type: 'refund',
      amount: 300,
      refund_of_id: 'priv-800',
      is_private: true,
      occurred_at: '2026-12-12T12:00:00+05:30',
    });
    const list = [pubExp, privExp, privRef];
    expect(calculateFamilySpendingPaise(list, '2026-12')).toBe(100000);
    const contribs = calculateMemberContributions(
      list,
      new Map(),
      [{ user_id: 'priya', profile_name: 'Priya' }],
      '2026-12'
    );
    expect(contribs[0].sharePaise).toBe(100000); // Public contribution stays ₹1,000
    const bd = calculatePersonalBreakdown(list, new Map(), 'priya', '2026-12');
    expect(bd.totalPaise).toBe(150000); // ₹1,000 + ₹800 - ₹300
    expect(bd.privatePaise - bd.privateRefundReductionPaise).toBe(50000); // Net private ₹500
  });
});
