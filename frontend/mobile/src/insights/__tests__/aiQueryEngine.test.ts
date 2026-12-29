import type { ExpenseListItem } from '../../expenses/ExpensesProvider';
import type { ShareAllocation } from '../../expenses/financialEngine';
import { answerFinancialQuestion, parseIndianQueryAmountPaise, type AiContextSnapshot } from '../aiQueryEngine';

jest.mock('../../lib/supabase', () => ({ supabase: {} }));

function makeTx(partial: Partial<ExpenseListItem> & { id: string; amount: number }): ExpenseListItem {
  return {
    family_id: 'fam-1',
    user_id: 'chirag',
    type: 'expense',
    occurred_at: '2026-12-15T12:00:00+05:30',
    vendor_id: null,
    category_id: 'cat-food',
    payment_method: 'UPI',
    note: 'Zomato',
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

const snap: AiContextSnapshot = {
  userId: 'chirag',
  familyId: 'fam-1',
  isHead: true,
  categories: [
    { id: 'cat-food', family_id: null, name: 'Food' },
    { id: 'cat-fuel', family_id: null, name: 'Fuel' },
  ],
  members: [
    { user_id: 'chirag', profile_name: 'Chirag Patel' },
    { user_id: 'bhavy', profile_name: 'Bhavy Trivedi' },
  ],
  budgets: [
    { id: 'b1', family_id: 'fam-1', category_id: 'cat-fuel', month: '2026-12', amount: 1000, member_id: null },
  ],
  reminders: [],
  sharesByTxId: new Map<string, ShareAllocation[]>([
    [
      'tx-split',
      [
        { userId: 'chirag', sharePaise: 30000 },
        { userId: 'bhavy', sharePaise: 30000 },
      ],
    ],
  ]),
  expenses: [
    makeTx({ id: 'tx-food', user_id: 'chirag', category_id: 'cat-food', category_name: 'Food', amount: 1018.64 }),
    makeTx({ id: 'tx-fuel', user_id: 'bhavy', category_id: 'cat-fuel', category_name: 'Fuel', amount: 1695.5, note: 'IndianOil' }),
    makeTx({ id: 'tx-split', user_id: 'chirag', category_id: 'cat-food', category_name: 'Food', amount: 600, note: 'Dinner' }),
    makeTx({ id: 'tx-priv', user_id: 'chirag', category_id: 'cat-food', category_name: 'Food', amount: 800, is_private: true }),
  ],
};

describe('AI Financial Query Engine (V2.1/V2.2)', () => {
  test('answers Hinglish category question accurately and excludes private entries from family scope', () => {
    const res = answerFinancialQuestion('Is mahine Food pe kitna kharcha hua?', snap);
    expect(res).not.toBeNull();
    expect(res!.answer).toContain('₹1,618.64');
    expect(res!.actions[0].pathname).toBe('/(tabs)/activity');
  });

  test('recognizes Petrol -> Fuel alias', () => {
    const res = answerFinancialQuestion('Petrol pe kitna kharcha hua?', snap);
    expect(res).not.toBeNull();
    expect(res!.answer).toContain('₹1,695.50');
    expect(res!.answer).toContain('Fuel');
  });

  test('answers Who paid the most and Who spent the most accurately', () => {
    const paid = answerFinancialQuestion('Who paid the most this month?', snap);
    expect(paid?.answer).toContain('Bhavy Trivedi');
    expect(paid?.answer).toContain('₹1,695.50');

    const spent = answerFinancialQuestion('Who spent the most this month?', snap);
    expect(spent?.answer).toContain('Bhavy Trivedi');
    expect(spent?.answer).toContain('₹1,995.50');
  });

  test('family spending total excludes ₹800 private expense', () => {
    const res = answerFinancialQuestion('How much did we spend this month?', snap);
    expect(res?.answer).toContain('₹3,314.14');
  });

  test('explains over-budget status', () => {
    const res = answerFinancialQuestion('Why are we over budget?', snap);
    expect(res?.answer).toContain('₹695.50');
    expect(res?.answer).toContain('Fuel');
  });

  test('supports follow-up period switch preserving category', () => {
    const first = answerFinancialQuestion('How much did we spend on food?', snap);
    const second = answerFinancialQuestion('And last month?', snap, first?.nextContext);
    expect(second?.answer).toContain('Food');
    expect(second?.answer).toContain('last month');
  });

  test('26.3 Private scope isolation in Family AI queries (₹500 family vs ₹5,000 own private)', () => {
    const privSnap: AiContextSnapshot = {
      ...snap,
      expenses: [
        makeTx({ id: 'fam-500', amount: 500, note: 'Groceries', is_private: false }),
        makeTx({ id: 'priv-5000', amount: 5000, note: 'Secret Gift', is_private: true, user_id: 'chirag' }),
      ],
    };

    const totalFam = answerFinancialQuestion('How much did we spend this month?', privSnap);
    expect(totalFam?.answer).toContain('₹500');
    expect(totalFam?.answer).not.toContain('5,000');

    const biggestFam = answerFinancialQuestion('What is our biggest expense?', privSnap);
    expect(biggestFam?.answer).toContain('₹500');
    expect(biggestFam?.answer).not.toContain('5,000');

    const aboveFam = answerFinancialQuestion('Show expenses above ₹1,000', privSnap);
    expect(aboveFam?.answer).toContain('No family expenses above ₹1,000');

    const abovePersonal = answerFinancialQuestion('Show my personal expenses above ₹1,000', privSnap);
    expect(abovePersonal?.answer).toContain('₹5,000');
  });

  test('parses Indian currency formats and avoids hijacking Bills category as upcoming reminders', () => {
    expect(parseIndianQueryAmountPaise('₹1,000')).toBe(100000);
    expect(parseIndianQueryAmountPaise('₹1,00,000')).toBe(10000000);
    expect(parseIndianQueryAmountPaise('1.5 lakh')).toBe(15000000);
    expect(parseIndianQueryAmountPaise('2k')).toBe(200000);

    const billsSnap: AiContextSnapshot = {
      ...snap,
      categories: [...snap.categories, { id: 'cat-bills', family_id: null, name: 'Bills' }],
      expenses: [makeTx({ id: 'b1', category_id: 'cat-bills', category_name: 'Bills', amount: 924 })],
    };
    const billsRes = answerFinancialQuestion('How much did we spend on Bills?', billsSnap);
    expect(billsRes?.answer).toContain('₹924');
    expect(billsRes?.answer).toContain('Bills');

    expect(parseIndianQueryAmountPaise('50 hazar')).toBe(5000000);
  });

  test('counts only personal eligible transactions and passes personal scope in AI actions', () => {
    const mixedSnap: AiContextSnapshot = {
      ...snap,
      expenses: [
        makeTx({ id: 'c1', user_id: 'chirag', amount: 400 }),
        makeTx({ id: 'b1', user_id: 'bhavy', amount: 700 }), // unrelated public family expense
      ],
    };
    const res = answerFinancialQuestion('How much did I spend personally?', mixedSnap);
    expect(res?.answer).toContain('₹400');
    expect(res?.answer).toContain('across 1 expense');
    expect(res?.actions[0].params?.memberId).toBe('chirag');
    expect(res?.actions[0].params?.budgetDrilldown).toBe('1');

    const noSpend = answerFinancialQuestion('Which days had no expenses?', mixedSnap);
    expect(noSpend?.answer).toContain('no-spend day');
  });
});
