import fs from 'fs';
import path from 'path';
import type { ExpenseListItem } from '../ExpensesProvider';
import {
  calculateTotalsPaise,
  filterTransactions,
  getIstDateKey,
  groupByIstDay,
  isMaskedPrivateEntry,
} from '../history';

function makeItem(overrides: Partial<ExpenseListItem>): ExpenseListItem {
  return {
    id: 'tx-1',
    client_id: 'c-1',
    user_id: 'user-a',
    family_id: 'fam-1',
    type: 'expense',
    amount: 100,
    occurred_at: '2026-12-27T12:00:00Z',
    vendor_id: null,
    category_id: 'cat-fuel',
    payment_method: 'UPI',
    note: 'Petrol',
    is_private: false,
    status: 'confirmed',
    refund_of_id: null,
    deleted_at: null,
    created_at: '2026-12-27T12:00:00Z',
    category_name: 'Fuel',
    owner_name: 'Aarav',
    ...overrides,
  };
}

describe('Phase 6 history helpers', () => {
  it('computes net expense totals: subtracts refunds, excludes transfers, includes private amounts', () => {
    const items: ExpenseListItem[] = [
      makeItem({ id: '1', type: 'expense', amount: 500 }),
      makeItem({ id: '2', type: 'expense', amount: 300, is_private: true, user_id: 'user-b' }),
      makeItem({ id: '3', type: 'refund', amount: 150, refund_of_id: '1' }),
      makeItem({ id: '4', type: 'transfer', amount: 2000 }),
      makeItem({ id: '5', type: 'expense', amount: 999, status: 'flagged' }),
      makeItem({ id: '6', type: 'income', amount: 5000 }),
    ];

    const totals = calculateTotalsPaise(items);
    expect(totals.netExpensePaise).toBe(65000); // (500 + 300 - 150) * 100
    expect(totals.incomePaise).toBe(500000);
  });

  it('never reveals or matches private details in search or category filters for non-owners', () => {
    const otherPrivate = makeItem({
      id: 'priv-1',
      user_id: 'user-b',
      is_private: true,
      amount: 750,
      category_id: 'cat-gift',
      category_name: 'Shopping',
      note: 'Secret birthday watch',
      payment_method: 'Card',
      owner_name: 'Priya',
    });

    expect(isMaskedPrivateEntry(otherPrivate, 'user-a')).toBe(true);
    expect(isMaskedPrivateEntry(otherPrivate, 'user-b')).toBe(false);

    // Searching by private note or category must NOT match for user-a
    expect(
      filterTransactions(
        [otherPrivate],
        { query: 'Secret', typeFilter: 'all', categoryId: null, privateOnly: false },
        'user-a'
      )
    ).toHaveLength(0);

    expect(
      filterTransactions(
        [otherPrivate],
        { query: '', typeFilter: 'all', categoryId: 'cat-gift', privateOnly: false },
        'user-a'
      )
    ).toHaveLength(0);

    // Searching by amount or owner DOES match
    expect(
      filterTransactions(
        [otherPrivate],
        { query: '750', typeFilter: 'all', categoryId: null, privateOnly: false },
        'user-a'
      )
    ).toHaveLength(1);
  });

  it('groups confirmed entries by IST calendar day', () => {
    // 2026-12-27T20:00:00Z is 2026-12-28T01:30:00+05:30 (IST next day!)
    expect(getIstDateKey('2026-12-27T20:00:00Z')).toBe('2026-12-28');

    const groups = groupByIstDay(
      [
        makeItem({ id: 'a', occurred_at: '2026-12-28T04:00:00Z', amount: 200 }),
        makeItem({ id: 'b', occurred_at: '2026-12-27T10:00:00Z', amount: 100 }),
        makeItem({ id: 'c', occurred_at: '2026-12-28T05:00:00Z', status: 'flagged', amount: 999 }),
      ],
      new Date('2026-12-28T06:00:00Z')
    );

    expect(groups).toHaveLength(2);
    expect(groups[0].label).toBe('Today');
    expect(groups[0].dayNetExpensePaise).toBe(20000);
    expect(groups[1].label).toBe('Yesterday');
    expect(groups[1].dayNetExpensePaise).toBe(10000);
  });

  it('supports strictMin/strictMax AI bounds and personal budgetDrilldown with shared expenses', () => {
    const splitTx = makeItem({ id: 's1', user_id: 'chirag', amount: 1000, category_id: 'cat-food' });
    const exact1000 = makeItem({ id: 'e1', user_id: 'bhavy', amount: 1000, category_id: 'cat-food' });
    const small400 = makeItem({ id: 's4', user_id: 'bhavy', amount: 400, category_id: 'cat-food' });
    const ownPriv = makeItem({ id: 'p1', user_id: 'bhavy', amount: 250, is_private: true, category_id: 'cat-food' });
    const shares = new Map([
      ['s1', [{ userId: 'chirag', sharePaise: 50000 }, { userId: 'bhavy', sharePaise: 50000 }]],
    ]);

    const strictAbove = filterTransactions(
      [exact1000, small400],
      { query: '', typeFilter: 'all', categoryId: null, privateOnly: false, minPaise: 100000, strictMin: true },
      'bhavy'
    );
    expect(strictAbove).toHaveLength(0);

    const strictBelow = filterTransactions(
      [exact1000, small400],
      { query: '', typeFilter: 'all', categoryId: null, privateOnly: false, maxPaise: 50000, strictMax: true },
      'bhavy'
    );
    expect(strictBelow.map((t) => t.id)).toEqual(['s4']);

    const drill = filterTransactions(
      [splitTx, small400, ownPriv],
      {
        query: '',
        typeFilter: 'all',
        categoryId: 'cat-food',
        privateOnly: false,
        memberId: 'bhavy',
        memberMatchMode: 'has_share',
        budgetDrilldown: true,
      },
      'bhavy',
      shares
    );
    expect(drill.map((t) => t.id)).toEqual(['s1', 's4', 'p1']);
  });
});

describe('Phase 6 SQL migration checks', () => {
  const sql = fs.readFileSync(
    path.resolve(__dirname, '../../../../../backend/supabase/migrations/0008_merge_split_categories.sql'),
    'utf8'
  );

  it('defines atomic merge/split RPCs and revokes from PUBLIC and anon', () => {
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.merge_transactions');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.split_transaction');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.create_custom_category');
    expect(sql).toContain('REVOKE ALL ON FUNCTION public.merge_transactions(uuid, uuid) FROM PUBLIC, anon;');
    expect(sql).toContain('REVOKE ALL ON FUNCTION public.split_transaction(uuid, uuid) FROM PUBLIC, anon;');
  });
});
