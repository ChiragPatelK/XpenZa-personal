import { NativeModules, Platform } from 'react-native';
import { readInboxSmsPaginated } from '../smsBridge';

describe('SMS Bridge Pagination (Phase 6)', () => {
  const origOS = Platform.OS;

  beforeEach(() => {
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
  });

  afterEach(() => {
    Object.defineProperty(Platform, 'OS', { value: origOS, configurable: true });
    delete NativeModules.XpenZaSmsReader;
  });

  test('readInboxSmsPaginated fetches beyond 5,000 messages and preserves same-timestamp boundaries', async () => {
    const total = 5200;
    const allMsgs = Array.from({ length: total }, (_, i) => ({
      id: `m-${i}`,
      address: 'VM-HDFCBK',
      body: `Debited Rs.${100 + (i % 50)}`,
      // Every 2 messages share a timestamp
      dateMs: 10_000_000 - Math.floor(i / 2) * 1000,
    }));

    const mockRead = jest.fn(async (_sinceMs: number, maxCount: number, beforeMs: number) => {
      const filtered = beforeMs === 0 ? allMsgs : allMsgs.filter((m) => m.dateMs <= beforeMs);
      return filtered.slice(0, maxCount);
    });

    NativeModules.XpenZaSmsReader = { readInboxSms: mockRead };

    const result = await readInboxSmsPaginated(0, 500, 20000);
    expect(mockRead.mock.calls.length).toBeGreaterThan(10);
    expect(result.length).toBe(5200);
  });
});
