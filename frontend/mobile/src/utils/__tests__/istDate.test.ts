import {
  getDaysInMonth,
  getIstDateKey,
  getIstMonthBounds,
  getIstMonthKey,
  getIstNowParts,
  isInIstDateRange,
  isValidMonthKey,
  shiftIstMonthKey,
} from '../istDate';
import { computeMonthForecast } from '../../insights/insights';
import type { ExpenseListItem } from '../../expenses/ExpensesProvider';

describe('IST Date & Calendar Utilities (Phase 5)', () => {
  test('midnight IST UTC timestamps map to the correct IST date and month', () => {
    // 2026-12-01 00:30:00 IST == 2026-11-30 19:00:00 UTC
    const utcMidnightIst = '2026-11-30T19:00:00.000Z';
    expect(getIstDateKey(utcMidnightIst)).toBe('2026-12-01');
    expect(getIstMonthKey(new Date(utcMidnightIst))).toBe('2026-12');
    expect(isInIstDateRange(utcMidnightIst, '2026-12-01', '2026-12-31')).toBe(true);
    expect(isInIstDateRange(utcMidnightIst, '2026-11-01', '2026-11-30')).toBe(false);
  });

  test('end-of-day IST 23:59:59.999 maps to the same IST date', () => {
    // 2026-11-30 23:59:59.999 IST == 2026-11-30 18:29:59.999 UTC
    const endOfNovIst = '2026-11-30T18:29:59.999Z';
    expect(getIstDateKey(endOfNovIst)).toBe('2026-11-30');
    expect(isInIstDateRange(endOfNovIst, '2026-11-01', '2026-11-30')).toBe(true);
  });

  test('handles leap years and month shifts safely', () => {
    expect(getDaysInMonth(2024, 2)).toBe(29);
    expect(getDaysInMonth(2025, 2)).toBe(28);
    expect(shiftIstMonthKey('2026-01', -1)).toBe('2025-12');
    expect(shiftIstMonthKey('2026-12', 1)).toBe('2027-01');
    expect(isValidMonthKey('2026-13')).toBe(false);
    expect(isValidMonthKey('2026-02')).toBe(true);

    const bounds = getIstMonthBounds('2026-12');
    expect(bounds).not.toBeNull();
    expect(bounds?.daysInMonth).toBe(31);
    expect(bounds?.startIso).toBe('2026-12-01T00:00:00+05:30');
    expect(bounds?.endExclusiveIso).toBe('2027-01-01T00:00:00+05:30');
  });

  test('computeMonthForecast uses IST month boundaries and excludes demo entries', () => {
    const txs: ExpenseListItem[] = [
      {
        id: 'tx-1',
        family_id: 'fam-1',
        user_id: 'u-1',
        type: 'expense',
        amount: 500,
        category_id: 'cat-1',
        vendor_id: null,
        owner_name: 'Tester',
        note: 'Swiggy',
        occurred_at: '2026-11-30T19:00:00.000Z', // 2026-12-01 00:30 IST
        status: 'confirmed',
        is_private: false,
        is_demo: false,
        deleted_at: null,
        created_at: '2026-11-30T19:00:00.000Z',
        category_name: 'Food',
      } as unknown as ExpenseListItem,
      {
        id: 'tx-demo',
        family_id: 'fam-1',
        user_id: 'u-1',
        type: 'expense',
        amount: 9999,
        category_id: 'cat-1',
        vendor_id: null,
        owner_name: 'Tester',
        note: 'Demo',
        occurred_at: '2026-12-02T10:00:00.000Z',
        status: 'confirmed',
        is_private: false,
        is_demo: true,
        deleted_at: null,
        created_at: '2026-12-02T10:00:00.000Z',
        category_name: 'Food',
      } as unknown as ExpenseListItem,
    ];

    const forecast = computeMonthForecast({
      transactions: txs,
      reminders: [],
      monthKey: '2026-12',
      now: new Date('2026-12-10T10:00:00.000Z'),
    });

    expect(forecast.spendSoFarPaise).toBe(50000);
    expect(getIstNowParts(new Date('2026-12-10T20:00:00.000Z')).day).toBe(11);
  });
});
