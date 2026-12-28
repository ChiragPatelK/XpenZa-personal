import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import * as smsBridge from '../smsBridge';
import {
  getLastSmsSyncMs,
  getSmsContinuationState,
  runSmsSync,
  setLastSmsSyncMs,
  setSmsContinuationState,
} from '../smsClient';

jest.mock('../../lib/supabase', () => ({
  supabase: {
    rpc: jest.fn(),
  },
}));

jest.mock('expo-secure-store', () => {
  const store = new Map<string, string>();
  return {
    getItemAsync: jest.fn(async (k: string) => store.get(k) ?? null),
    setItemAsync: jest.fn(async (k: string, v: string) => {
      store.set(k, v);
    }),
    deleteItemAsync: jest.fn(async (k: string) => {
      store.delete(k);
    }),
  };
});

describe('SMS Synchronization Continuation & Restart (Phase 7)', () => {
  const origOS = Platform.OS;

  beforeEach(async () => {
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    jest.spyOn(smsBridge, 'hasSmsPermission').mockResolvedValue(true);
    await setSmsContinuationState(null);
    await setLastSmsSyncMs(1000);
    await SecureStore.deleteItemAsync('xpenza_sms_last_sync_ms');
  });

  afterEach(() => {
    Object.defineProperty(Platform, 'OS', { value: origOS, configurable: true });
    jest.restoreAllMocks();
  });

  test('persists continuation cursor when hasMore=true and advances last_sync_ms only on final clean batch', async () => {
    const readSpy = jest
      .spyOn(smsBridge, 'readInboxSmsPageBatch')
      .mockResolvedValueOnce({
        messages: [],
        hasMore: true,
        nextCursor: { beforeMs: 500_000, beforeId: '42' },
      })
      .mockResolvedValueOnce({
        messages: [],
        hasMore: false,
        nextCursor: null,
      });

    const cats = [{ id: 'c1', name: 'Food' }];
    const first = await runSmsSync({ categories: cats, vendorRules: [] });
    expect(first).not.toBeNull();

    const contAfterFirst = await getSmsContinuationState();
    expect(contAfterFirst).not.toBeNull();
    expect(contAfterFirst?.beforeMs).toBe(500_000);
    expect(contAfterFirst?.beforeId).toBe('42');
    // Checkpoint MUST NOT advance while hasMore is true
    expect(await getLastSmsSyncMs()).toBeNull();

    // Simulate app restart & resume
    const second = await runSmsSync({ categories: cats, vendorRules: [] });
    expect(second).not.toBeNull();
    expect(readSpy).toHaveBeenNthCalledWith(
      2,
      contAfterFirst!.sinceMs,
      expect.objectContaining({ beforeMs: 500_000, beforeId: '42' })
    );
    expect(await getSmsContinuationState()).toBeNull();
    expect(await getLastSmsSyncMs()).toBe(contAfterFirst!.upperBoundMs);
  });
});
