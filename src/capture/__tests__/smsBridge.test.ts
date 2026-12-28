import { NativeModules, Platform } from 'react-native';
import { readInboxSmsPaginated } from '../smsBridge';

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
    // Ordered DESC by (dateMs, id)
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
});
