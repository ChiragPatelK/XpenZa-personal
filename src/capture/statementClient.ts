import { File } from 'expo-file-system';
import { supabase } from '../lib/supabase';
import {
  MAX_STATEMENT_FILE_BYTES,
  parseCsvStatement,
  ParsedStatementRow,
  validateRunningBalances,
} from './statementParser';

export type StatementMatchStatus =
  | 'already_imported'
  | 'matched'
  | 'possible'
  | 'missing'
  | 'refund_review'
  | 'ignored';

export interface MatchedStatementRow extends ParsedStatementRow {
  matchStatus: StatementMatchStatus;
  matchedTransactionId?: string | null;
  matchedNote?: string | null;
  matchedOccurredAt?: string | null;
  categoryId: string;
  categoryName: string;
  selected: boolean;
  possibleAction?: 'merge' | 'keep_both' | 'skip';
}

export interface StatementLoadResult {
  rows: MatchedStatementRow[];
  parsedDebitTotal: number;
  parsedCreditTotal: number;
  unreadRowCount: number;
  unreadWarnings: string[];
  balanceWarnings: string[];
  needsPassword?: boolean;
  wrongPassword?: boolean;
  error?: string;
}

function makeClientUuid(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function inferStatementCategory(
  payee: string | null,
  description: string,
  rowKind: ParsedStatementRow['rowKind'],
  categories: { id: string; name: string }[],
  vendorRules: { match_text: string; category_id: string | null }[]
): { id: string; name: string } {
  const other = categories.find((c) => c.name.toLowerCase() === 'other') ?? categories[0];
  if (rowKind === 'transfer' || rowKind === 'ignored_credit') {
    return other;
  }

  const target = `${payee ?? ''} ${description}`.toLowerCase();
  for (const rule of vendorRules) {
    const needle = rule.match_text.trim().toLowerCase();
    if (needle && rule.category_id && target.includes(needle)) {
      const cat = categories.find((c) => c.id === rule.category_id);
      if (cat) return cat;
    }
  }

  const keywordMap: [RegExp, string][] = [
    [/swiggy|zomato|dominos|pizza|cafe|restaurant|bakery/i, 'Food'],
    [/zepto|blinkit|instamart|bigbasket|dmart|reliance\s*fresh|grocer/i, 'Groceries'],
    [/petrol|diesel|fuel|hpcl|bpcl|iocl|shell/i, 'Fuel'],
    [/railsbi|irctc|rail|uber|ola|rapido|metro|flight|indigo|makemytrip/i, 'Travel'],
    [/amazon|amzn|flipkart|myntra|ajio|nykaa|meesho/i, 'Shopping'],
    [/airtel|jio|vi|bsnl|bescom|tata\s*power|electricity|water|gas|broadband/i, 'Bills'],
    [/apollo|pharma|medplus|1mg|hospital|clinic/i, 'Health'],
  ];

  for (const [pat, catName] of keywordMap) {
    if (pat.test(target)) {
      const cat = categories.find((c) => c.name.toLowerCase() === catName.toLowerCase());
      if (cat) return cat;
    }
  }

  return other;
}

export async function loadAndMatchStatement(params: {
  uri: string;
  name: string;
  sizeBytes?: number | null;
  password?: string;
  categories: { id: string; name: string }[];
  vendorRules: { match_text: string; category_id: string | null }[];
}): Promise<StatementLoadResult> {
  const { uri, name, sizeBytes, password, categories, vendorRules } = params;
  const empty: StatementLoadResult = {
    rows: [],
    parsedDebitTotal: 0,
    parsedCreditTotal: 0,
    unreadRowCount: 0,
    unreadWarnings: [],
    balanceWarnings: [],
  };

  if (typeof sizeBytes === 'number' && sizeBytes > MAX_STATEMENT_FILE_BYTES) {
    return { ...empty, error: 'File exceeds the 5 MB limit.' };
  }

  const isPdf = name.toLowerCase().endsWith('.pdf');
  let rawRows: ParsedStatementRow[] = [];
  let parsedDebitTotal = 0;
  let parsedCreditTotal = 0;
  let unreadRowCount = 0;
  let unreadWarnings: string[] = [];
  let balanceWarnings: string[] = [];

  if (isPdf) {
    const base64 = await new File(uri).base64();
    const { data, error } = await supabase.functions.invoke('parse-statement', {
      body: { pdfBase64: base64, password: password || undefined },
    });

    if (error || !data || data.error) {
      let errPayload = data as { needsPassword?: boolean; wrongPassword?: boolean; error?: string } | null;
      if (!errPayload && error && typeof error === 'object' && 'context' in error) {
        const ctx = (error as { context?: { json?: () => Promise<unknown> } }).context;
        if (ctx && typeof ctx.json === 'function') {
          try {
            errPayload = (await ctx.json()) as typeof errPayload;
          } catch {
            // ignore non-JSON HTTP error body
          }
        }
      }
      return {
        ...empty,
        needsPassword: Boolean(errPayload?.needsPassword),
        wrongPassword: Boolean(errPayload?.wrongPassword),
        error: errPayload?.error || error?.message || 'Could not parse PDF statement.',
      };
    }

    rawRows = Array.isArray(data.rows) ? data.rows : [];
    parsedDebitTotal = Number(data.parsedDebitTotal ?? 0);
    parsedCreditTotal = Number(data.parsedCreditTotal ?? 0);
    unreadRowCount = Number(data.unreadRowCount ?? 0);
    unreadWarnings = Array.isArray(data.unreadWarnings) ? data.unreadWarnings : [];
    const serverBalWarnings = Array.isArray(data.balanceWarnings) ? data.balanceWarnings : [];
    balanceWarnings = [...serverBalWarnings, ...validateRunningBalances(rawRows)];
  } else {
    const csvText = await new File(uri).text();
    const parsed = parseCsvStatement(csvText);
    rawRows = parsed.rows;
    parsedDebitTotal = parsed.parsedDebitTotal;
    parsedCreditTotal = parsed.parsedCreditTotal;
    unreadRowCount = parsed.unreadRowCount;
    unreadWarnings = parsed.unreadWarnings;
    balanceWarnings = parsed.balanceWarnings;
  }

  if (rawRows.length === 0) {
    return {
      ...empty,
      unreadRowCount,
      unreadWarnings,
      balanceWarnings,
      error: unreadWarnings[0] || 'No transaction rows found in this statement.',
    };
  }

  const { data: matchData, error: matchErr } = await supabase.rpc('match_statement_rows', {
    p_rows: rawRows.map((r) => ({
      fingerprint: r.fingerprint,
      referenceNo: r.referenceNo,
      amount: r.amount,
      direction: r.direction,
      occurredAtIso: r.occurredAtIso,
      rowKind: r.rowKind,
    })),
  });

  if (matchErr || !Array.isArray(matchData)) {
    return {
      ...empty,
      error: matchErr?.message || 'Failed to match statement rows against your expenses.',
    };
  }

  const matchedRows: MatchedStatementRow[] = rawRows.map((r, idx) => {
    const m = matchData[idx] ?? {};
    const status = (m.matchStatus || 'missing') as StatementMatchStatus;
    const cat = inferStatementCategory(r.payee, r.description, r.rowKind, categories, vendorRules);
    return {
      ...r,
      matchStatus: status,
      matchedTransactionId: m.matchedTransactionId ?? null,
      matchedNote: m.matchedNote ?? null,
      matchedOccurredAt: m.matchedOccurredAt ?? null,
      categoryId: cat.id,
      categoryName: cat.name,
      selected: status === 'missing',
      possibleAction: status === 'possible' ? 'skip' : undefined,
    };
  });

  return {
    rows: matchedRows,
    parsedDebitTotal,
    parsedCreditTotal,
    unreadRowCount,
    unreadWarnings,
    balanceWarnings,
  };
}

export async function confirmStatementSelection(
  rows: MatchedStatementRow[]
): Promise<{ imported: number; skipped: number; error?: string }> {
  const items: Record<string, unknown>[] = [];

  for (const r of rows) {
    if (r.matchStatus === 'missing' && r.selected) {
      items.push({
        clientId: makeClientUuid(),
        amount: r.amount,
        occurredAtIso: r.occurredAtIso,
        categoryId: r.categoryId,
        payee: r.payee || r.description.slice(0, 48),
        referenceNo: r.referenceNo,
        fingerprint: r.fingerprint,
        action: r.rowKind === 'transfer' ? 'import_transfer' : 'import_expense',
        uncertain: r.uncertain,
      });
    } else if (r.matchStatus === 'possible' && r.possibleAction && r.possibleAction !== 'skip') {
      items.push({
        clientId: makeClientUuid(),
        amount: r.amount,
        occurredAtIso: r.occurredAtIso,
        categoryId: r.categoryId,
        payee: r.payee || r.description.slice(0, 48),
        referenceNo: r.referenceNo,
        fingerprint: r.fingerprint,
        action: r.possibleAction === 'merge' ? 'merge_existing' : 'import_expense',
        mergeTargetId: r.possibleAction === 'merge' ? r.matchedTransactionId : null,
        uncertain: r.possibleAction === 'keep_both' || r.uncertain,
      });
    } else if (r.matchStatus === 'refund_review' && r.selected) {
      items.push({
        clientId: makeClientUuid(),
        amount: r.amount,
        occurredAtIso: r.occurredAtIso,
        categoryId: r.categoryId,
        payee: r.payee || r.description.slice(0, 48),
        referenceNo: r.referenceNo,
        fingerprint: r.fingerprint,
        action: 'import_refund',
        refundOfId: r.matchedTransactionId ?? null,
        uncertain: false,
      });
    }
  }

  if (items.length === 0) {
    return { imported: 0, skipped: 0, error: 'Select at least one row to import.' };
  }

  const { data, error } = await supabase.rpc('confirm_statement_import', { p_items: items });
  if (error || !data) {
    return { imported: 0, skipped: 0, error: error?.message || 'Statement import failed.' };
  }
  return {
    imported: Number(data.imported ?? 0),
    skipped: Number(data.skipped ?? 0),
  };
}
