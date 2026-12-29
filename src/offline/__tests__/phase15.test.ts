import { computeBudgetDashboard } from '../../budgets/calculations';
import { generateYearPerfData } from '../../demo/sampleData';
import { calculateTotalsPaise, groupByIstDay } from '../../expenses/history';
import { supabase } from '../../lib/supabase';
import { buildMonthlyCsv, buildMonthlyReportHtml } from '../../reports/reportExport';
import {
  computeBackoffIso,
  deleteOfflineExpense,
  enqueueOfflineExpense,
  flushOfflineQueue,
  getOfflineQueue,
  isNetworkOfflineError,
  updateOfflineExpense,
} from '../offlineQueue';

const mockDbRows = new Map<string, Record<string, unknown>>();
jest.mock('expo-sqlite', () => ({
  openDatabaseAsync: jest.fn(async () => ({
    execAsync: jest.fn(async () => undefined),
    withTransactionAsync: jest.fn(async (fn: () => Promise<void>) => fn()),
    getAllAsync: jest.fn(async (_sql: string, params: unknown[] = []) => {
      const [uid, fid] = params as [string, string | undefined];
      return [...mockDbRows.values()].filter(
        (r) => r.user_id === uid && (!fid || r.family_id === fid)
      );
    }),
    runAsync: jest.fn(async (sql: string, params: unknown[] = []) => {
      if (sql.startsWith('INSERT')) {
        const [
          client_id, user_id, family_id, amount_paise, category_id,
          occurred_at_iso, payment_method, note, is_private, receipt_uri, queued_at,
        ] = params;
        if (!mockDbRows.has(String(client_id))) {
          mockDbRows.set(String(client_id), {
            client_id, user_id, family_id, amount_paise, category_id,
            occurred_at_iso, payment_method, note, is_private, receipt_uri,
            sync_status: 'pending', retry_count: 0, next_retry_at: null, last_error: null, queued_at,
          });
        }
      } else if (sql.startsWith('UPDATE offline_expenses') && sql.includes('amount_paise = ?')) {
        const [amount_paise, category_id, occurred_at_iso, payment_method, note, is_private, client_id, user_id] = params;
        const row = mockDbRows.get(String(client_id));
        if (row && row.user_id === user_id) {
          Object.assign(row, {
            amount_paise, category_id, occurred_at_iso, payment_method, note, is_private,
            sync_status: 'pending', next_retry_at: null, last_error: null,
          });
        }
      } else if (sql.startsWith('UPDATE offline_expenses') && sql.includes("sync_status = 'failed'")) {
        const [last_error, client_id, user_id] = params;
        const row = mockDbRows.get(String(client_id));
        if (row && row.user_id === user_id) {
          Object.assign(row, { sync_status: 'failed', last_error });
        }
      } else if (sql.startsWith('UPDATE offline_expenses') && sql.includes('retry_count = ?')) {
        const [retry_count, next_retry_at, last_error, client_id, user_id] = params;
        const row = mockDbRows.get(String(client_id));
        if (row && row.user_id === user_id) {
          Object.assign(row, { retry_count, next_retry_at, last_error });
        }
      } else if (sql.startsWith('DELETE FROM offline_expenses')) {
        const [client_id, user_id] = params;
        const row = mockDbRows.get(String(client_id));
        if (row && row.user_id === user_id) mockDbRows.delete(String(client_id));
      }
    }),
  })),
}));

jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(async () => undefined),
  deleteItemAsync: jest.fn(async () => undefined),
}));

jest.mock('expo-print', () => ({ printToFileAsync: jest.fn() }));
jest.mock('expo-sharing', () => ({ shareAsync: jest.fn() }));

jest.mock('../../lib/supabase', () => ({
  supabase: {
    rpc: jest.fn(),
    from: jest.fn(),
    storage: { from: jest.fn() },
  },
}));

describe('Phase 15 / V2 Phase 2 Offline SQLite Queue, Reports & 1-Year Performance', () => {
  beforeEach(() => {
    mockDbRows.clear();
    jest.clearAllMocks();
  });

  test('1. Offline SQLite queue isolates users, supports edit/delete, and flushes via save_manual_expense', async () => {
    expect(isNetworkOfflineError(new Error('Network request failed'))).toBe(true);
    expect(computeBackoffIso(1, 0)).toBe('1970-01-01T00:00:10.000Z');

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
    await enqueueOfflineExpense({
      clientId: 'off-other-user',
      userId: 'u-2',
      familyId: 'f-2',
      amountPaise: 50000,
      categoryId: 'c-food',
      occurredAtIso: '2026-12-28T10:00:00+05:30',
      note: 'Other user',
      isPrivate: false,
      queuedAt: '2026-12-28T10:00:00Z',
    });

    // Per-user isolation
    expect(await getOfflineQueue('u-1', 'f-1')).toHaveLength(1);
    expect(await getOfflineQueue('u-2', 'f-2')).toHaveLength(1);

    // Edit pending item
    await updateOfflineExpense('off-1', 'u-1', {
      amountPaise: 30000,
      categoryId: 'c-food',
      occurredAtIso: '2026-12-28T10:00:00+05:30',
      note: 'Edited Chai',
      isPrivate: false,
    });
    expect((await getOfflineQueue('u-1', 'f-1'))[0].amountPaise).toBe(30000);

    (supabase.rpc as jest.Mock).mockResolvedValue({ data: { id: 'srv-tx-1' }, error: null });
    const res = await flushOfflineQueue('u-1', 'f-1');
    expect(res).toEqual({ synced: 1, failed: 0, remaining: 0 });
    expect(await getOfflineQueue('u-1', 'f-1')).toHaveLength(0);
    // Other user's record untouched
    expect(await getOfflineQueue('u-2', 'f-2')).toHaveLength(1);

    await deleteOfflineExpense('off-other-user', 'u-2');
    expect(await getOfflineQueue('u-2', 'f-2')).toHaveLength(0);
  });

  test('2. Permanent validation failure marks item failed instead of infinite retry', async () => {
    await enqueueOfflineExpense({
      clientId: 'off-bad',
      userId: 'u-1',
      familyId: 'f-1',
      amountPaise: 10000,
      categoryId: 'bad-cat',
      occurredAtIso: '2026-12-28T10:00:00+05:30',
      isPrivate: false,
      queuedAt: '2026-12-28T10:00:00Z',
    });

    (supabase.rpc as jest.Mock).mockResolvedValue({
      data: null,
      error: { message: 'Invalid category for your family' },
    });

    const res = await flushOfflineQueue('u-1', 'f-1');
    expect(res).toEqual({ synced: 0, failed: 1, remaining: 1 });
    const q = await getOfflineQueue('u-1', 'f-1');
    expect(q[0].syncStatus).toBe('failed');
    expect(q[0].lastError).toContain('Invalid category');
  });

  test('3. CSV & PDF HTML reports mask private entries of other users', () => {
    const yearData = generateYearPerfData();
    const monthKey = yearData[yearData.length - 1].occurred_at.slice(0, 7);
    const csv = buildMonthlyCsv(yearData, monthKey, 'u-1');
    const html = buildMonthlyReportHtml(yearData, monthKey, 'Patel Family', 'u-1');

    expect(csv).toContain('Date,Owner,Type,Category,Note,Payment Method,Amount (INR)');
    expect(csv).not.toContain('Private');
    expect(html).toContain('XpenZa Monthly Report');
    expect(html).toContain('Patel Family');
  });

  test('4. 1 full year of generated data (1,095 entries) computes Home/Budget under 2 seconds', () => {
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
