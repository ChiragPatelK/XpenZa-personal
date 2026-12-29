import { NativeModules, Platform } from 'react-native';
import { readInboxSmsPageBatch, readInboxSmsPaginated } from '../smsBridge';

describe('SMS Bridge Composite Pagination (Phase 1)', () => {
  const origOS = Platform.OS;

  beforeEach(() => {
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
  });

  afterEach(() => {
    Object.defineProperty(Platform, 'OS', { value: origOS, configurable: true });
    delete NativeModules.XpenZaSmsReader;
  });

  test('paginates > 5,000 messages including 600 messages sharing identical timestamps without skips or repeats', async () => {
    const total = 5200;
    const allMsgs = Array.from({ length: total }, (_, idx) => {
      const numericId = total - idx;
      const dateMs = idx < 600 ? 9_999_999 : 9_999_000 - Math.floor((idx - 600) / 3) * 1000;
      return {
        id: String(numericId),
        address: 'VM-HDFCBK',
        body: `Debited Rs.${100 + (idx % 50)}`,
        dateMs,
      };
    });

    const mockRead = jest.fn(
      async (_sinceMs: number, maxCount: number, beforeMs: number, beforeId: string) => {
        const filtered =
          beforeMs === 0
            ? allMsgs
            : allMsgs.filter(
                (m) =>
                  m.dateMs < beforeMs ||
                  (m.dateMs === beforeMs && Number(m.id) < Number(beforeId))
              );
        return filtered.slice(0, maxCount);
      }
    );

    NativeModules.XpenZaSmsReader = { readInboxSms: mockRead };

    const result = await readInboxSmsPaginated(0, 500, 20000);
    expect(mockRead.mock.calls.length).toBeGreaterThan(10);
    expect(result.length).toBe(5200);
    expect(new Set(result.map((r) => r.id)).size).toBe(5200);
  });

  test('resumes > 20,000 message inbox across bounded batches with continuation cursor without missing any message', async () => {
    const total = 20_500;
    const allMsgs = Array.from({ length: total }, (_, idx) => ({
      id: String(total - idx),
      address: 'VM-HDFCBK',
      body: `Debited Rs.${100 + (idx % 25)}`,
      dateMs: 50_000_000 - idx,
    }));

    const mockRead = jest.fn(
      async (_sinceMs: number, maxCount: number, beforeMs: number, beforeId: string) => {
        const filtered =
          beforeMs === 0
            ? allMsgs
            : allMsgs.filter(
                (m) =>
                  m.dateMs < beforeMs ||
                  (m.dateMs === beforeMs && Number(m.id) < Number(beforeId))
              );
        return filtered.slice(0, maxCount);
      }
    );

    NativeModules.XpenZaSmsReader = { readInboxSms: mockRead };

    const firstBatch = await readInboxSmsPageBatch(0, { pageSize: 500, maxMessages: 20_000 });
    expect(firstBatch.messages.length).toBe(20_000);
    expect(firstBatch.hasMore).toBe(true);
    expect(firstBatch.nextCursor).not.toBeNull();

    const secondBatch = await readInboxSmsPageBatch(0, {
      beforeMs: firstBatch.nextCursor!.beforeMs,
      beforeId: firstBatch.nextCursor!.beforeId,
      pageSize: 500,
      maxMessages: 20_000,
    });
    expect(secondBatch.messages.length).toBe(500);
    expect(secondBatch.hasMore).toBe(false);
    expect(secondBatch.nextCursor).toBeNull();

    const combined = [...firstBatch.messages, ...secondBatch.messages];
    expect(new Set(combined.map((m) => m.id)).size).toBe(20_500);
  });
});
