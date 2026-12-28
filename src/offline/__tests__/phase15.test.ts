import * as SecureStore from 'expo-secure-store';
import { computeBudgetDashboard } from '../../budgets/calculations';
import { generateYearPerfData } from '../../demo/sampleData';
import { calculateTotalsPaise, groupByIstDay } from '../../expenses/history';
import { supabase } from '../../lib/supabase';
import { buildMonthlyCsv, buildMonthlyReportHtml } from '../../reports/reportExport';
import {
  enqueueOfflineExpense,
  flushOfflineQueue,
  getOfflineQueue,
  isNetworkOfflineError,
} from '../offlineQueue';

const mockStoreMap = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async (k: string) => mockStoreMap.get(k) ?? null),
  setItemAsync: jest.fn(async (k: string, v: string) => {
    mockStoreMap.set(k, v);
  }),
}));

jest.mock('expo-print', () => ({ printToFileAsync: jest.fn() }));
jest.mock('expo-sharing', () => ({ shareAsync: jest.fn() }));

jest.mock('../../lib/supabase', () => ({
  supabase: {
    from: jest.fn(),
  },
}));

describe('Phase 15 Offline Queue, Reports & 1-Year Performance', () => {
  beforeEach(() => {
    mockStoreMap.clear();
    jest.clearAllMocks();
  });

  test('1. Offline queue persists expense and flushes idempotently on reconnect', async () => {
    expect(isNetworkOfflineError(new Error('Network request failed'))).toBe(true);

    await enqueueOfflineExpense({
      clientId: 'off-1',
      userId: 'u-1',
      familyId: 'f-1',
      amountPaise: 25000,
      categoryId: 'c-food',
      occurredAtIso: '2026-12-28T10:00:00+05:30',
      note: 'Offline Chai',
      isPrivate: false,
      queuedAt: '2026-12-28T10:00:00Z',
    });
    expect(await getOfflineQueue()).toHaveLength(1);
    expect(SecureStore.setItemAsync).toHaveBeenCalled();

    const insertMock = jest.fn().mockResolvedValue({ error: null });
    (supabase.from as jest.Mock).mockReturnValue({ insert: insertMock });

    const res = await flushOfflineQueue();
    expect(res).toEqual({ synced: 1, remaining: 0 });
    expect(await getOfflineQueue()).toHaveLength(0);
  });

  test('2. CSV & PDF HTML reports mask private entries of other users', () => {
    const yearData = generateYearPerfData();
    const monthKey = yearData[yearData.length - 1].occurred_at.slice(0, 7);
    const csv = buildMonthlyCsv(yearData, monthKey, 'u-1');
    const html = buildMonthlyReportHtml(yearData, monthKey, 'Patel Family', 'u-1');

    expect(csv).toContain('Date,Owner,Type,Category,Note,Payment Method,Amount (INR)');
    expect(csv).toContain('Private');
    expect(html).toContain('XpenZa Monthly Report');
    expect(html).toContain('Patel Family');
  });

  test('3. 1 full year of generated data (1,095 entries) computes Home/Budget under 2 seconds', () => {
    const t0 = Date.now();
    const data = generateYearPerfData();
    expect(data).toHaveLength(1095);

    const totals = calculateTotalsPaise(data);
    const groups = groupByIstDay(data);
    const dash = computeBudgetDashboard({
      transactions: data,
      budgets: [],
      categories: [],
      monthKey: '2026-12',
      scope: 'family',
      currentUserId: 'u-1',
    });

    const elapsedMs = Date.now() - t0;
    expect(totals.netExpensePaise).toBeGreaterThan(0);
    expect(groups.length).toBeGreaterThan(300);
    expect(dash.totalNetSpendPaise).toBeGreaterThan(0);
    expect(elapsedMs).toBeLessThan(2000);
  });
});
