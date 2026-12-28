import { maskSensitiveSms } from './smsParser';

export const MAX_STATEMENT_FILE_BYTES = 5 * 1024 * 1024; // 5 MB cap
export const MAX_STATEMENT_PDF_PAGES = 20;

export type StatementDirection = 'debit' | 'credit';
export type StatementRowKind = 'expense' | 'transfer' | 'refund' | 'ignored_credit';

export interface ParsedStatementRow {
  rowIndex: number;
  dateStr: string; // YYYY-MM-DD (IST)
  occurredAtIso: string;
  description: string;
  payee: string | null;
  amount: number;
  direction: StatementDirection;
  rowKind: StatementRowKind;
  referenceNo: string | null;
  balance: number | null;
  fingerprint: string;
  uncertain: boolean;
}

export interface StatementParseResult {
  rows: ParsedStatementRow[];
  parsedDebitTotal: number;
  parsedCreditTotal: number;
  unreadRowCount: number;
  unreadWarnings: string[];
  balanceWarnings: string[];
}

function splitCsvLine(line: string): string[] {
  const cells: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      cells.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  cells.push(cur.trim());
  return cells;
}

const MONTHS: Record<string, string> = {
  jan: '01',
  feb: '02',
  mar: '03',
  apr: '04',
  may: '05',
  jun: '06',
  jul: '07',
  aug: '08',
  sep: '09',
  oct: '10',
  nov: '11',
  dec: '12',
};

export function parseIndianStatementDate(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;

  // YYYY-MM-DD
  let m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (m) {
    return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  }

  // DD/MM/YYYY or DD-MM-YYYY or DD/MM/YY
  m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})/);
  if (m) {
    const year = m[3].length === 2 ? `20${m[3]}` : m[3];
    const dd = m[1].padStart(2, '0');
    const mm = m[2].padStart(2, '0');
    if (Number(mm) >= 1 && Number(mm) <= 12 && Number(dd) >= 1 && Number(dd) <= 31) {
      return `${year}-${mm}-${dd}`;
    }
  }

  // DD-MMM-YYYY or DD MMM YYYY (e.g. 28-Dec-2026)
  m = s.match(/^(\d{1,2})[-/\s]([A-Za-z]{3})[-/\s](\d{2,4})/);
  if (m) {
    const mm = MONTHS[m[2].toLowerCase()];
    if (mm) {
      const year = m[3].length === 2 ? `20${m[3]}` : m[3];
      return `${year}-${mm}-${m[1].padStart(2, '0')}`;
    }
  }

  return null;
}

export function parseMoneyCell(raw: string | undefined): number | null {
  if (!raw) return null;
  const cleaned = raw.replace(/[₹,\s]/g, '').replace(/(?:cr|dr)$/i, '').trim();
  if (!cleaned || cleaned === '-' || cleaned === '--') return null;
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num < 0) return null;
  return Math.round(num * 100) / 100;
}

export function computeStatementRowFingerprint(params: {
  dateStr: string;
  amount: number;
  direction: StatementDirection;
  referenceNo: string | null;
  balance: number | null;
}): string {
  const refPart = params.referenceNo ? params.referenceNo.trim().toUpperCase() : '';
  const balPart = params.balance !== null ? params.balance.toFixed(2) : '';
  const norm = `${params.dateStr}|${params.amount.toFixed(2)}|${params.direction}|${refPart}|${balPart}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < norm.length; i++) {
    const c = norm.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const hex = `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
  return `stmt:${hex}`;
}

export function extractStatementPayee(description: string): string | null {
  const clean = description.replace(/\s+/g, ' ').trim();
  if (!clean) return null;

  // UPI/DR/123456/SWIGGY/... or UPI-ZOMATO-...
  const upiSlash = clean.match(/\bupi\/(?:dr|cr)?\/?[0-9]*\/([A-Za-z0-9 .&_-]{2,40})/i);
  if (upiSlash?.[1]) return upiSlash[1].trim();

  const upiDash = clean.match(/\bupi-([A-Za-z0-9 .&_-]{2,40}?)(?:-|\s|$)/i);
  if (upiDash?.[1]) return upiDash[1].trim();

  const atMatch = clean.match(/\b(?:at|to|from)\s+([A-Za-z0-9][A-Za-z0-9 .&_-]{1,35})/i);
  if (atMatch?.[1]) return atMatch[1].trim();

  return clean.slice(0, 48);
}

export function extractStatementReference(description: string, explicitRef?: string): string | null {
  const cleanExplicit = explicitRef?.trim().replace(/[^A-Za-z0-9]/g, '');
  if (cleanExplicit && cleanExplicit.length >= 6 && !/^0+$/.test(cleanExplicit)) {
    return cleanExplicit.toUpperCase();
  }
  const m =
    description.match(/\b(?:utr|rrn|ref(?:\s*no)?|upi)[/:.\s-]*([A-Za-z0-9]{8,24})\b/i) ||
    description.match(/\/([0-9]{10,16})\//);
  return m?.[1] ? m[1].toUpperCase() : null;
}

export function classifyStatementRow(
  direction: StatementDirection,
  description: string
): StatementRowKind {
  if (direction === 'credit') {
    if (/\b(?:refund|reversal|rev\/|chargeback|cashback|cb\/)\b/i.test(description)) {
      return 'refund';
    }
    return 'ignored_credit';
  }
  // Debit: ATM withdrawals and self-transfers / CC bill payments are transfers, not spending
  if (
    /\b(?:atm|atw|nwd|cash\s*withdrawal|self\s*transfer|to\s*self|own\s*a\/c|credit\s*card\s*bill|cc\s*bill)\b/i.test(
      description
    )
  ) {
    return 'transfer';
  }
  return 'expense';
}

export function validateRunningBalances(rows: ParsedStatementRow[]): string[] {
  const withBal = rows.filter((r) => r.balance !== null);
  if (withBal.length < 2) return [];

  // Detect chronological order (oldest-first vs newest-first)
  const isAscending = withBal[0].dateStr <= withBal[withBal.length - 1].dateStr;
  const ordered = isAscending ? withBal : [...withBal].reverse();
  const warnings: string[] = [];

  for (let i = 1; i < ordered.length; i++) {
    const prev = ordered[i - 1];
    const cur = ordered[i];
    if (prev.balance === null || cur.balance === null) continue;
    const expected =
      cur.direction === 'debit'
        ? Math.round((prev.balance - cur.amount) * 100) / 100
        : Math.round((prev.balance + cur.amount) * 100) / 100;
    if (Math.abs(expected - cur.balance) > 0.05) {
      warnings.push(
        `Row ${cur.rowIndex} (${cur.dateStr}): balance ₹${cur.balance.toFixed(2)} differs from expected ₹${expected.toFixed(2)}`
      );
    }
  }
  return warnings;
}

export function parseCsvStatement(csvText: string): StatementParseResult {
  const cleanText = csvText.replace(/^\uFEFF/, '');
  const rawLines = cleanText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const unreadWarnings: string[] = [];
  let headerIdx = -1;
  let headers: string[] = [];

  for (let i = 0; i < Math.min(rawLines.length, 15); i++) {
    const cols = splitCsvLine(rawLines[i]).map((c) => c.toLowerCase());
    const hasDate = cols.some((c) => c.includes('date'));
    const hasAmt = cols.some(
      (c) =>
        c.includes('debit') ||
        c.includes('credit') ||
        c.includes('withdrawal') ||
        c.includes('deposit') ||
        c === 'amount'
    );
    if (hasDate && hasAmt) {
      headerIdx = i;
      headers = cols;
      break;
    }
  }

  if (headerIdx === -1) {
    return {
      rows: [],
      parsedDebitTotal: 0,
      parsedCreditTotal: 0,
      unreadRowCount: rawLines.length,
      unreadWarnings: ['Could not find Date and Debit/Credit columns in CSV header.'],
      balanceWarnings: [],
    };
  }

  const colIdx = (preds: ((h: string) => boolean)[]) => {
    for (const p of preds) {
      const idx = headers.findIndex(p);
      if (idx !== -1) return idx;
    }
    return -1;
  };

  const dateCol = colIdx([(h) => h.includes('txn date') || h.includes('transaction date'), (h) => h.includes('date')]);
  const descCol = colIdx([
    (h) => h.includes('narration') || h.includes('particulars') || h.includes('description') || h.includes('remarks'),
    (h) => h.includes('detail'),
  ]);
  const refCol = colIdx([(h) => h.includes('ref') || h.includes('utr') || h.includes('chq')]);
  const debitCol = colIdx([(h) => h.includes('debit') || h.includes('withdrawal') || h === 'dr']);
  const creditCol = colIdx([(h) => h.includes('credit') || h.includes('deposit') || h === 'cr']);
  const amtCol = colIdx([(h) => h === 'amount' || h.includes('txn amount')]);
  const typeCol = colIdx([(h) => h === 'type' || h.includes('dr/cr')]);
  const balCol = colIdx([(h) => h.includes('balance')]);

  const rows: ParsedStatementRow[] = [];
  let parsedDebitTotal = 0;
  let parsedCreditTotal = 0;
  let unreadRowCount = 0;

  for (let i = headerIdx + 1; i < rawLines.length; i++) {
    const line = rawLines[i];
    if (/^(?:opening|closing)\s+balance|^total\b/i.test(line)) continue;

    const cells = splitCsvLine(line);
    const dateStr = parseIndianStatementDate(cells[dateCol] ?? '');
    if (!dateStr) {
      unreadRowCount++;
      unreadWarnings.push(`Line ${i + 1}: ${maskSensitiveSms(line).slice(0, 70)}`);
      continue;
    }

    const description = (descCol >= 0 ? cells[descCol] : '') || '';
    const refRaw = refCol >= 0 ? cells[refCol] : undefined;
    const balance = balCol >= 0 ? parseMoneyCell(cells[balCol]) : null;

    let amount: number | null = null;
    let direction: StatementDirection = 'debit';

    const debitVal = debitCol >= 0 ? parseMoneyCell(cells[debitCol]) : null;
    const creditVal = creditCol >= 0 ? parseMoneyCell(cells[creditCol]) : null;

    if (debitVal !== null && debitVal > 0) {
      amount = debitVal;
      direction = 'debit';
    } else if (creditVal !== null && creditVal > 0) {
      amount = creditVal;
      direction = 'credit';
    } else if (amtCol >= 0) {
      const amtVal = parseMoneyCell(cells[amtCol]);
      if (amtVal !== null && amtVal > 0) {
        amount = amtVal;
        const typeStr = (typeCol >= 0 ? cells[typeCol] : cells[amtCol] || '').toLowerCase();
        direction = /\bcr\b|credit/.test(typeStr) ? 'credit' : 'debit';
      }
    }

    if (amount === null || amount <= 0) {
      unreadRowCount++;
      unreadWarnings.push(`Line ${i + 1} (${dateStr}): missing amount`);
      continue;
    }

    if (direction === 'debit') parsedDebitTotal = Math.round((parsedDebitTotal + amount) * 100) / 100;
    else parsedCreditTotal = Math.round((parsedCreditTotal + amount) * 100) / 100;

    const referenceNo = extractStatementReference(description, refRaw);
    const rowKind = classifyStatementRow(direction, description);
    const fingerprint = computeStatementRowFingerprint({
      dateStr,
      amount,
      direction,
      referenceNo,
      balance,
    });

    rows.push({
      rowIndex: i + 1,
      dateStr,
      occurredAtIso: `${dateStr}T12:00:00+05:30`,
      description,
      payee: extractStatementPayee(description),
      amount,
      direction,
      rowKind,
      referenceNo,
      balance,
      fingerprint,
      uncertain: false,
    });
  }

  return {
    rows,
    parsedDebitTotal,
    parsedCreditTotal,
    unreadRowCount,
    unreadWarnings,
    balanceWarnings: validateRunningBalances(rows),
  };
}
