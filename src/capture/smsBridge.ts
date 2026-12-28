import { NativeModules, PermissionsAndroid, Platform } from 'react-native';

export interface RawSmsMessage {
  id: string;
  address: string;
  body: string;
  dateMs: number;
}

interface SmsReaderNativeModule {
  readInboxSms(sinceMs: number, maxCount: number): Promise<RawSmsMessage[]>;
}

const nativeReader: SmsReaderNativeModule | undefined =
  NativeModules.XpenZaSmsReader;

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

export async function readInboxSms(sinceMs: number, maxCount = 300): Promise<RawSmsMessage[]> {
  if (Platform.OS !== 'android' || !nativeReader) return [];
  const rows = await nativeReader.readInboxSms(sinceMs, maxCount);
  if (!Array.isArray(rows)) return [];
  return rows.filter(
    (r) => r && typeof r.body === 'string' && typeof r.address === 'string'
  );
}
