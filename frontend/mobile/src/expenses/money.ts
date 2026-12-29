// Integer-paise money helpers to avoid floating-point rounding errors.

export const MAX_AMOUNT_PAISE = 9_999_999_999; // ₹9,99,99,999.99

export function parseAmountToPaise(raw: string): number | null {
  const cleaned = raw.trim().replace(/,/g, '').replace(/^₹\s*/, '');
  if (!cleaned) return null;
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;

  const [rupeesPart, paisePart = ''] = cleaned.split('.');
  const rupees = Number.parseInt(rupeesPart, 10);
  const paise = Number.parseInt(paisePart.padEnd(2, '0'), 10);
  if (!Number.isSafeInteger(rupees) || !Number.isSafeInteger(paise)) return null;

  const totalPaise = rupees * 100 + paise;
  if (totalPaise <= 0 || totalPaise > MAX_AMOUNT_PAISE) return null;
  return totalPaise;
}

export function formatInrPaise(
  paise: number,
  options?: { sign?: 'auto' | 'none'; type?: 'expense' | 'income' | 'refund' | 'transfer' }
): string {
  const absRupees = Math.abs(Math.trunc(paise)) / 100;
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: absRupees % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(absRupees);

  if (options?.sign === 'auto' && options.type) {
    if (options.type === 'expense') return `-₹${formatted}`;
    if (options.type === 'income' || options.type === 'refund') return `+₹${formatted}`;
  }
  return `₹${formatted}`;
}

export function paiseToAmountString(paise: number): string {
  const abs = Math.abs(Math.trunc(paise));
  const r = Math.floor(abs / 100);
  const p = abs % 100;
  const sign = paise < 0 ? '-' : '';
  return `${sign}${r}.${String(p).padStart(2, '0')}`;
}

export function amountNumberToPaise(amount: number): number {
  return Math.round(amount * 100);
}

export function formatIstDateTime(isoUtc: string): string {
  const date = new Date(isoUtc);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}

export function generateClientUuid(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}
