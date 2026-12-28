import { NativeModules, PermissionsAndroid, Platform } from 'react-native';

export interface RawSmsMessage {
  id: string;
  address: string;
  body: string;
  dateMs: number;
}

interface SmsReaderNativeModule {
  readInboxSms(sinceMs: number, maxCount: number, beforeMs: number): Promise<RawSmsMessage[]>;
}

function getNativeReader(): SmsReaderNativeModule | undefined {
  return NativeModules.XpenZaSmsReader as SmsReaderNativeModule | undefined;
}

export async function hasSmsPermission(): Promise<boolean> {
  if (Platform.OS !== 'android') return false;
  return PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.READ_SMS);
}

export async function requestSmsPermission(): Promise<'granted' | 'denied' | 'never_ask_again'> {
  if (Platform.OS !== 'android') return 'denied';
  const result = await PermissionsAndroid.request(
    PermissionsAndroid.PERMISSIONS.READ_SMS,
    {
      title: 'Read bank & payment SMS',
      message:
        'XpenZa reads only bank and payment SMS to auto-log expenses on your phone. OTPs and personal chats are ignored and never uploaded.',
      buttonPositive: 'Allow',
      buttonNegative: 'Not now',
    }
  );
  if (result === PermissionsAndroid.RESULTS.GRANTED) return 'granted';
  if (result === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN) return 'never_ask_again';
  return 'denied';
}

export async function readInboxSms(
  sinceMs: number,
  maxCount = 500,
  beforeMs = 0
): Promise<RawSmsMessage[]> {
  const nativeReader = getNativeReader();
  if (Platform.OS !== 'android' || !nativeReader) return [];
  const rows = await nativeReader.readInboxSms(sinceMs, maxCount, beforeMs);
  if (!Array.isArray(rows)) return [];
  return rows.filter(
    (r) => r && typeof r.body === 'string' && typeof r.address === 'string'
  );
}

/**
 * Reads all inbox SMS since `sinceMs` using cursor pagination (`beforeMs`),
 * avoiding the Android native 500-message per-query cap.
 */
export async function readInboxSmsPaginated(
  sinceMs: number,
  pageSize = 500,
  maxTotal = 5000
): Promise<RawSmsMessage[]> {
  const all: RawSmsMessage[] = [];
  const seenIds = new Set<string>();
  let beforeMs = 0;

  while (all.length < maxTotal) {
    const batchLimit = Math.min(pageSize, maxTotal - all.length);
    const page = await readInboxSms(sinceMs, batchLimit, beforeMs);
    if (page.length === 0) break;

    let minDateMs = Infinity;
    let added = 0;
    for (const msg of page) {
      const key = `${msg.id}:${msg.dateMs}`;
      if (!seenIds.has(key)) {
        seenIds.add(key);
        all.push(msg);
        added++;
      }
      if (msg.dateMs < minDateMs) {
        minDateMs = msg.dateMs;
      }
    }

    if (page.length < batchLimit || added === 0 || !Number.isFinite(minDateMs)) {
      break;
    }
    beforeMs = minDateMs;
  }

  return all;
}
