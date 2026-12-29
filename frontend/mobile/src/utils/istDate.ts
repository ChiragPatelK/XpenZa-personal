// Centralized Asia/Kolkata (IST, UTC+05:30) date & calendar helpers.
// All financial period comparisons must use these helpers rather than UTC string slicing.

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

export function isValidMonthKey(monthKey: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(monthKey.trim());
}

export function isValidCalendarDateKey(dateKey: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey.trim());
  if (!m) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1) return false;
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

export function getIstNowParts(now = new Date()): {
  year: number;
  month: number; // 1..12
  day: number; // 1..31
  monthKey: string;
  dateKey: string;
} {
  const ist = new Date(now.getTime() + IST_OFFSET_MS);
  const year = ist.getUTCFullYear();
  const month = ist.getUTCMonth() + 1;
  const day = ist.getUTCDate();
  const mm = String(month).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  return {
    year,
    month,
    day,
    monthKey: `${year}-${mm}`,
    dateKey: `${year}-${mm}-${dd}`,
  };
}

export function getIstMonthKey(now = new Date()): string {
  return getIstNowParts(now).monthKey;
}

export function getIstDateKey(isoOrDate: string | Date): string {
  const dt = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(dt.getTime())) return '';
  return getIstNowParts(dt).dateKey;
}

export function getDaysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/**
 * Start-inclusive, end-exclusive IST bounds for a calendar month (YYYY-MM).
 */
export function getIstMonthBounds(monthKey: string): {
  startIso: string;
  endExclusiveIso: string;
  daysInMonth: number;
} {
  if (!isValidMonthKey(monthKey)) {
    throw new Error(`Invalid month key: ${monthKey}`);
  }
  const [y, m] = monthKey.split('-').map(Number);
  const daysInMonth = getDaysInMonth(y, m);
  const nextY = m === 12 ? y + 1 : y;
  const nextM = m === 12 ? 1 : m + 1;
  return {
    startIso: `${monthKey}-01T00:00:00+05:30`,
    endExclusiveIso: `${nextY}-${String(nextM).padStart(2, '0')}-01T00:00:00+05:30`,
    daysInMonth,
  };
}

export function shiftIstMonthKey(monthKey: string, deltaMonths: number): string {
  if (!isValidMonthKey(monthKey)) return getIstMonthKey();
  const [y, m] = monthKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + deltaMonths, 1));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function isInIstDateRange(
  isoUtc: string,
  startDateKey: string,
  endDateKey: string
): boolean {
  const dk = getIstDateKey(isoUtc);
  if (!dk) return false;
  return dk >= startDateKey && dk <= endDateKey;
}
