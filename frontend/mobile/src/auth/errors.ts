const OFFLINE_MESSAGE = 'No internet connection. Check your network and try again.';

export function formatAuthError(err: unknown): string {
  if (!err) return 'Something went wrong. Please try again.';

  const rawMessage =
    typeof err === 'string'
      ? err
      : err instanceof Error
        ? `${err.name} ${err.message}`
        : typeof err === 'object' && 'message' in err
          ? `${String((err as { name?: unknown }).name ?? '')} ${String((err as { message?: unknown }).message ?? '')}`
          : '';

  const lower = rawMessage.toLowerCase();

  if (
    lower.includes('network request failed') ||
    lower.includes('failed to fetch') ||
    lower.includes('fetch failed') ||
    lower.includes('network error') ||
    lower.includes('authretryablefetcherror') ||
    lower.includes('timed out') ||
    lower.includes('econnrefused') ||
    lower.includes('unable to resolve host')
  ) {
    return OFFLINE_MESSAGE;
  }

  if (typeof err === 'object' && err !== null && 'message' in err) {
    const msg = String((err as { message?: unknown }).message ?? '').trim();
    if (msg) return msg;
  }

  return rawMessage.trim() || 'Something went wrong. Please try again.';
}
