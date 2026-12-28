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

  test('readInboxSmsPaginated fetches beyond 500 messages using beforeMs cursor', async () => {
    const mockRead = jest.fn(async (_sinceMs: number, maxCount: number, beforeMs: number) => {
      if (beforeMs === 0) {
        return Array.from({ length: maxCount }, (_, i) => ({
          id: `m-${i}`,
          address: 'VM-HDFCBK',
          body: `Debited Rs.${100 + i}`,
          dateMs: 2000000 - i * 1000,
        }));
      }
      return [
        {
          id: 'm-last-1',
          address: 'VM-HDFCBK',
          body: 'Debited Rs.50',
          dateMs: beforeMs - 1000,
        },
      ];
    });

    NativeModules.XpenZaSmsReader = { readInboxSms: mockRead };

    const result = await readInboxSmsPaginated(0, 500, 5000);
    expect(mockRead).toHaveBeenCalledTimes(2);
    expect(mockRead).toHaveBeenNthCalledWith(1, 0, 500, 0);
    expect(mockRead).toHaveBeenNthCalledWith(2, 0, 500, 2000000 - 499 * 1000);
    expect(result.length).toBe(501);
  });
});
