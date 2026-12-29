import { NativeModules, PermissionsAndroid, Platform } from 'react-native';

export interface RawSmsMessage {
  id: string;
  address: string;
  body: string;
  dateMs: number;
}

interface SmsReaderNativeModule {
  readInboxSms(
    sinceMs: number,
    maxCount: number,
    beforeMs: number,
    beforeId: string
  ): Promise<RawSmsMessage[]>;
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
  beforeMs = 0,
  beforeId = ''
): Promise<RawSmsMessage[]> {
  const nativeReader = getNativeReader();
  if (Platform.OS !== 'android' || !nativeReader) return [];
  const rows = await nativeReader.readInboxSms(sinceMs, maxCount, beforeMs, beforeId);
  if (!Array.isArray(rows)) return [];
  return rows.filter(
    (r) => r && typeof r.body === 'string' && typeof r.address === 'string'
  );
}

export interface SmsCursor {
  beforeMs: number;
  beforeId: string;
}

export interface SmsPaginationResult {
  messages: RawSmsMessage[];
  hasMore: boolean;
  nextCursor: SmsCursor | null;
}

/**
 * Reads a bounded batch of inbox SMS since `sinceMs` starting from an optional
 * composite `(beforeMs, beforeId)` cursor. Signals `hasMore` when `maxMessages`
 * is reached before exhausting the inbox so callers can persist a continuation
 * checkpoint and resume safely without skipping older messages.
 */
export async function readInboxSmsPageBatch(
  sinceMs: number,
  options?: {
    beforeMs?: number;
    beforeId?: string;
    pageSize?: number;
    maxMessages?: number;
  }
): Promise<SmsPaginationResult> {
  const pageSize = options?.pageSize ?? 500;
  const maxMessages = options?.maxMessages ?? 5000;
  const all: RawSmsMessage[] = [];
  const seenIds = new Set<string>();
  let beforeMs = options?.beforeMs ?? 0;
  let beforeId = options?.beforeId ?? '';
  let hasMore = false;

  while (all.length < maxMessages) {
    const batchLimit = Math.min(pageSize, maxMessages - all.length);
    const page = await readInboxSms(sinceMs, batchLimit, beforeMs, beforeId);
    if (page.length === 0) break;

    let added = 0;
    for (const msg of page) {
      const key = `${msg.id}:${msg.dateMs}`;
      if (!seenIds.has(key)) {
        seenIds.add(key);
        all.push(msg);
        added++;
      }
    }

    const tail = page[page.length - 1];
    if (page.length < batchLimit || added === 0 || !tail) {
      break;
    }

    beforeMs = tail.dateMs;
    beforeId = tail.id;

    if (all.length >= maxMessages) {
      hasMore = true;
      break;
    }
  }

  return {
    messages: all,
    hasMore,
    nextCursor: hasMore ? { beforeMs, beforeId } : null,
  };
}

/**
 * Backward-compatible wrapper returning up to `maxTotal` messages.
 */
export async function readInboxSmsPaginated(
  sinceMs: number,
  pageSize = 500,
  maxTotal = 20000
): Promise<RawSmsMessage[]> {
  const res = await readInboxSmsPageBatch(sinceMs, { pageSize, maxMessages: maxTotal });
  return res.messages;
}
