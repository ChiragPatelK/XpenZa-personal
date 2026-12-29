import { File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import type { ExpenseListItem } from '../expenses/ExpensesProvider';
import { calculateTotalsPaise, isMaskedPrivateEntry } from '../expenses/history';
import { getIstDateKey, isInIstDateRange, isValidMonthKey } from '../utils/istDate';

function csvEscape(v: string): string {
  if (/[",\n\r]/.test(v)) return `"${v.replace(/"/g, '""')}"`;
  return v;
}

export interface ReportPeriod {
  label: string;
  monthKey?: string;
  startDateKey?: string;
  endDateKey?: string;
}

export function filterReportTransactions(
  expenses: ExpenseListItem[],
  period: string | ReportPeriod,
  scope: 'family' | 'personal' = 'family',
  currentUserId?: string | null
): ExpenseListItem[] {
  const p: ReportPeriod = typeof period === 'string' ? { label: period, monthKey: period } : period;
  return expenses.filter((e) => {
    if (e.deleted_at || e.is_demo || e.status === 'flagged') return false;
    if (e.type !== 'expense' && e.type !== 'refund') return false;
    if (scope === 'family' && e.is_private) return false;
    if (scope === 'personal' && e.is_private && e.user_id !== currentUserId) return false;
    if (p.startDateKey && p.endDateKey) {
      return isInIstDateRange(e.occurred_at, p.startDateKey, p.endDateKey);
    }
    if (p.monthKey && isValidMonthKey(p.monthKey)) {
      return getIstDateKey(e.occurred_at).startsWith(p.monthKey);
    }
    return false;
  });
}

export function buildMonthlyCsv(
  expenses: ExpenseListItem[],
  period: string | ReportPeriod,
  currentUserId: string | null
): string {
  const rows = filterReportTransactions(expenses, period);
  const header = 'Date,Owner,Type,Category,Note,Payment Method,Amount (INR)';
  const lines = rows.map((e) => {
    const masked = isMaskedPrivateEntry(e, currentUserId);
    return [
      getIstDateKey(e.occurred_at) || e.occurred_at.slice(0, 10),
      csvEscape(e.owner_name),
      e.type,
      csvEscape(masked ? 'Private' : e.category_name || 'Other'),
      csvEscape(masked ? 'Private entry' : e.note || ''),
      csvEscape(masked ? '' : e.payment_method || ''),
      Number(e.amount).toFixed(2),
    ].join(',');
  });
  return [header, ...lines].join('\n');
}

export function buildMonthlyReportHtml(
  expenses: ExpenseListItem[],
  period: string | ReportPeriod,
  familyName: string,
  currentUserId: string | null
): string {
  const label = typeof period === 'string' ? period : period.label;
  const rows = filterReportTransactions(expenses, period);
  const totals = calculateTotalsPaise(rows);
  const trs = rows
    .map((e) => {
      const masked = isMaskedPrivateEntry(e, currentUserId);
      const cat = masked ? 'Private' : e.category_name || 'Other';
      const note = masked ? 'Private entry' : e.note || '-';
      const dk = getIstDateKey(e.occurred_at) || e.occurred_at.slice(0, 10);
      return `<tr><td>${dk}</td><td>${e.owner_name}</td><td>${e.type}</td><td>${cat}</td><td>${note}</td><td style="text-align:right">₹${Number(e.amount).toFixed(2)}</td></tr>`;
    })
    .join('');

  return `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><style>
body{font-family:sans-serif;padding:24px;color:#111}
h1{margin:0 0 6px}
.box{border:2px solid #111;padding:12px;margin:12px 0;background:#FFF8E7}
table{width:100%;border-collapse:collapse;margin-top:12px}
th,td{border:1px solid #111;padding:6px 8px;font-size:12px;text-align:left}
th{background:#FFD600}
</style></head>
<body>
<h1>XpenZa Monthly Report — ${label}</h1>
<div>Family: ${familyName}</div>
<div class="box">
  <strong>Net Spend:</strong> ₹${(totals.netExpensePaise / 100).toFixed(2)} &nbsp;|&nbsp;
  <strong>Income:</strong> ₹${(totals.incomePaise / 100).toFixed(2)}
</div>
<table>
  <thead><tr><th>Date (IST)</th><th>Member</th><th>Type</th><th>Category</th><th>Note</th><th>Amount</th></tr></thead>
  <tbody>${trs || '<tr><td colspan="6">No entries for this period.</td></tr>'}</tbody>
</table>
</body>
</html>`;
}

export async function exportMonthlyCsv(
  expenses: ExpenseListItem[],
  period: string | ReportPeriod,
  currentUserId: string | null
): Promise<void> {
  const label = typeof period === 'string' ? period : period.label;
  const csv = buildMonthlyCsv(expenses, period, currentUserId);
  const file = new File(Paths.cache, `xpenza-report-${label.replace(/[^a-zA-Z0-9_-]/g, '_')}.csv`);
  file.write(csv);
  try {
    await Sharing.shareAsync(file.uri, {
      mimeType: 'text/csv',
      dialogTitle: `XpenZa ${label} CSV Report`,
    });
  } finally {
    try {
      file.delete();
    } catch {
      // ignore temp cleanup error
    }
  }
}

export async function exportMonthlyPdf(
  expenses: ExpenseListItem[],
  period: string | ReportPeriod,
  familyName: string,
  currentUserId: string | null
): Promise<void> {
  const label = typeof period === 'string' ? period : period.label;
  const html = buildMonthlyReportHtml(expenses, period, familyName, currentUserId);
  const { uri } = await Print.printToFileAsync({ html });
  try {
    await Sharing.shareAsync(uri, {
      mimeType: 'application/pdf',
      dialogTitle: `XpenZa ${label} PDF Report`,
    });
  } finally {
    try {
      new File(uri).delete();
    } catch {
      // ignore temp cleanup error
    }
  }
}
