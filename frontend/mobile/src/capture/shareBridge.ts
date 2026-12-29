import { DeviceEventEmitter, NativeModules, Platform } from 'react-native';

export interface SharedImagePayload {
  uri?: string;
  base64?: string;
  mimeType?: string;
  imageHash?: string;
  error?: string;
}

const nativeShare = NativeModules.XpenZaShareIntent as
  | {
      getInitialShare: () => Promise<SharedImagePayload | null>;
      clearTempFile: (uri: string | null) => void;
    }
  | undefined;

let latestSharedPayload: SharedImagePayload | null = null;

export function setActiveSharedPayload(payload: SharedImagePayload | null): void {
  latestSharedPayload = payload;
}

export function consumeActiveSharedPayload(): SharedImagePayload | null {
  const current = latestSharedPayload;
  latestSharedPayload = null;
  return current;
}

export async function getInitialSharedImage(): Promise<SharedImagePayload | null> {
  if (Platform.OS !== 'android' || !nativeShare?.getInitialShare) return null;
  try {
    return await nativeShare.getInitialShare();
  } catch {
    return null;
  }
}

export function subscribeToSharedImages(
  cb: (payload: SharedImagePayload) => void
): () => void {
  if (Platform.OS !== 'android') return () => {};
  const sub = DeviceEventEmitter.addListener('XpenZaShareReceived', cb);
  return () => sub.remove();
}

export function clearSharedTempFile(uri?: string | null): void {
  if (!uri || Platform.OS !== 'android' || !nativeShare?.clearTempFile) return;
  try {
    nativeShare.clearTempFile(uri);
  } catch {
    // ignore cleanup failure
  }
}

// Lightweight FNV-1a + length fingerprint fallback when native SHA-256 isn't provided (e.g. Gallery)
export function fallbackImageFingerprint(base64: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x811c9dc5;
  for (let i = 0; i < base64.length; i++) {
    const c = base64.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    if (i % 3 === 0) {
      h2 ^= c;
      h2 = Math.imul(h2, 0x01000193);
    }
  }
  return `fnv_${(h1 >>> 0).toString(16)}_${(h2 >>> 0).toString(16)}_${base64.length}`;
}
