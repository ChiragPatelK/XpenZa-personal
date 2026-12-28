import type { ExpenseListItem } from '../../expenses/ExpensesProvider';
import type { BillReminder } from '../../types/database';
import {
  computeMonthForecast,
  detectPriceHikes,
  detectUnusualSpend,
} from '../insights';

function makeTx(overrides: Partial<ExpenseListItem>): ExpenseListItem {
  return {
    id: 'tx-1',
    client_id: 'c-1',
    user_id: 'u-1',
    family_id: 'f-1',
    type: 'expense',
    amount: 100,
    occurred_at: '2026-12-01T10:00:00+05:30',
    vendor_id: null,
    category_id: 'cat-food',
    payment_method: 'UPI',
    note: 'Swiggy',
    is_private: false,
    status: 'confirmed',
    refund_of_id: null,
    deleted_at: null,
    created_at: '2026-12-01T10:00:00+05:30',
    category_name: 'Food',
    owner_name: 'You',
    ...overrides,
  };
}

describe('Phase 14 Insights (Unusual Spend, Price Hikes, Forecast)', () => {
  test('1. Unusual spend requires >= 10 earlier entries in category and amount >= 2x median', () => {
    const nineEntries = Array.from({ length: 9 }, (_, i) =>
      makeTx({ id: `e-${i}`, amount: 100, occurred_at: `2026-12-0${i + 1}T10:00:00+05:30` })
    );
    const spikeTooEarly = makeTx({ id: 'spike-early', amount: 500, occurred_at: '2026-12-10T10:00:00+05:30' });
    expect(detectUnusualSpend([...nineEntries, spikeTooEarly], 'u-1')).toHaveLength(0);

    const tenEntries = [
      ...nineEntries,
      makeTx({ id: 'e-9', amount: 100, occurred_at: '2026-12-10T10:00:00+05:30' }),
    ];
    const realSpike = makeTx({ id: 'spike-real', amount: 250, occurred_at: '2026-12-11T10:00:00+05:30' });
    const alerts = detectUnusualSpend([...tenEntries, realSpike], 'u-1');
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({
      transactionId: 'spike-real',
      median: 100,
      ratio: 2.5,
      earlierCount: 10,
    });
  });

  test('2. Price hike detects recurring vendor where latest charge > previous charge', () => {
    const items = [
      makeTx({ id: 'w1', note: 'Airtel Fiber', amount: 799, occurred_at: '2026-11-05T10:00:00+05:30' }),
      makeTx({ id: 'w2', note: 'Airtel Fiber', amount: 999, occurred_at: '2026-12-05T10:00:00+05:30' }),
      makeTx({ id: 's1', note: 'Zomato', amount: 300, occurred_at: '2026-12-01T10:00:00+05:30' }),
      makeTx({ id: 's2', note: 'Zomato', amount: 250, occurred_at: '2026-12-06T10:00:00+05:30' }),
    ];

    const hikes = detectPriceHikes(items, 'u-1');
    expect(hikes).toHaveLength(1);
    expect(hikes[0]).toMatchObject({
      vendor: 'Airtel Fiber',
      previousAmount: 799,
      latestAmount: 999,
      increaseAmount: 200,
    });
  });

  test('3. Forecast = spend so far + avg daily non-recurring * days left + upcoming reminders', () => {
    const now = new Date(2026, 11, 10); // Dec 10, 2026 -> 10 elapsed, 21 days left
    const txs = [
      makeTx({ id: 'x1', note: 'Groceries', amount: 1000, occurred_at: '2026-12-05T10:00:00+05:30' }),
      makeTx({ id: 'x2', note: 'Rent', amount: 10000, occurred_at: '2026-12-02T10:00:00+05:30' }),
    ];
    const reminders: BillReminder[] = [
      { id: 'r1', user_id: 'u-1', name: 'Rent', amount: 10000, frequency: 'monthly', next_due: '2026-12-02' },
      { id: 'r2', user_id: 'u-1', name: 'Electricity', amount: 1500, frequency: 'monthly', next_due: '2026-12-20' },
    ];

    const f = computeMonthForecast({
      transactions: txs,
      reminders,
      monthKey: '2026-12',
      now,
    });

    // spendSoFar = 11000 (1100000 paise); nonRecurring = 1000 / 10 days = 100/day -> 21 * 100 = 2100; upcoming = 1500
    // projected = 11000 + 2100 + 1500 = 14600 (1460000 paise)
    expect(f.spendSoFarPaise).toBe(1100000);
    expect(f.avgDailyNonRecurringPaise).toBe(10000);
    expect(f.daysLeft).toBe(21);
    expect(f.upcomingRemindersPaise).toBe(150000);
    expect(f.projectedTotalPaise).toBe(1460000);
  });
});
