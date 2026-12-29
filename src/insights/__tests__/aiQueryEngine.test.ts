jest.mock('../../lib/supabase', () => ({ supabase: {} }));

import type { ExpenseListItem } from '../../expenses/ExpensesProvider';
import type { ShareAllocation } from '../../expenses/financialEngine';
import { answerFinancialQuestion, type AiContextSnapshot } from '../aiQueryEngine';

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
});
