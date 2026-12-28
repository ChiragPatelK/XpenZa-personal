import { calculateTotalsPaise } from '../../expenses/history';
import type { ExpenseListItem } from '../../expenses/ExpensesProvider';
import { computeLoanBalances, getUpcomingReminders } from '../familyMoney';
import type { BillReminder, Loan, LoanRepayment } from '../../types/database';

jest.mock('../../lib/supabase', () => ({
  supabase: { rpc: jest.fn(), from: jest.fn() },
}));

function makeTx(overrides: Partial<ExpenseListItem>): ExpenseListItem {
  return {
    id: 'tx-1',
    client_id: 'c-1',
    user_id: 'u-1',
    family_id: 'f-1',
    type: 'expense',
    amount: 500,
    occurred_at: '2026-12-28T10:00:00+05:30',
    vendor_id: null,
    category_id: 'cat-food',
    payment_method: 'UPI',
    note: 'Swiggy',
    is_private: false,
    status: 'confirmed',
    refund_of_id: null,
    deleted_at: null,
    created_at: '2026-12-28T10:00:00+05:30',
    category_name: 'Food',
    owner_name: 'You',
    ...overrides,
  };
}

describe('Phase 13 Family Money', () => {
  test('1. Allowance (transfer) and Income do not change spending; linked refund reduces net spend', () => {
    const items: ExpenseListItem[] = [
      makeTx({ id: 'e1', type: 'expense', amount: 1000 }),
      makeTx({ id: 'r1', type: 'refund', amount: 250, refund_of_id: 'e1' }),
      makeTx({ id: 't1', type: 'transfer', amount: 2000, note: 'Allowance' }),
      makeTx({ id: 'i1', type: 'income', amount: 45000, note: 'Salary' }),
    ];

    const totals = calculateTotalsPaise(items);
    expect(totals.netExpensePaise).toBe(75000); // 1000 - 250 = 750
    expect(totals.incomePaise).toBe(4500000);
  });

  test('2. Part loan repayments update paidAmount and remainingBalance accurately', () => {
    const loans: Loan[] = [
      {
        id: 'l1',
        family_id: 'f1',
        lender_id: 'u1',
        borrower_id: 'u2',
        amount: 1500,
        reason: 'Books',
        due_date: '2027-01-15',
        status: 'accepted',
        created_at: '2026-12-28T10:00:00Z',
      },
    ];
    const reps: LoanRepayment[] = [
      { id: 'rep1', loan_id: 'l1', transaction_id: null, amount: 400, paid_at: '2026-12-28T11:00:00Z' },
      { id: 'rep2', loan_id: 'l1', transaction_id: null, amount: 600, paid_at: '2026-12-28T12:00:00Z' },
    ];

    const [res] = computeLoanBalances(loans, reps);
    expect(res.paidAmount).toBe(1000);
    expect(res.remainingBalance).toBe(500);
  });

  test('3. Upcoming bill reminders filters to next 7 days sorted by next_due', () => {
    const now = new Date(2026, 11, 28); // 2026-12-28
    const reminders: BillReminder[] = [
      { id: 'b1', user_id: 'u1', name: 'Rent', amount: 12000, frequency: 'monthly', next_due: '2027-01-02' },
      { id: 'b2', user_id: 'u1', name: 'Gym', amount: 1500, frequency: 'monthly', next_due: '2027-01-20' },
      { id: 'b3', user_id: 'u1', name: 'Fiber', amount: 999, frequency: 'monthly', next_due: '2026-12-30' },
    ];

    const upcoming = getUpcomingReminders(reminders, 7, now);
    expect(upcoming.map((r) => r.id)).toEqual(['b3', 'b1']);
  });
});
