import { File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import type { ExpenseListItem } from '../expenses/ExpensesProvider';
import { calculateTotalsPaise, isMaskedPrivateEntry } from '../expenses/history';

function csvEscape(v: string): string {
  if (/[",\n\r]/.test(v)) return `"${v.replace(/"/g, '""')}"`;
  return v;
}

export function buildMonthlyCsv(
  expenses: ExpenseListItem[],
  monthKey: string,
  currentUserId: string | null
): string {
  const rows = expenses.filter((e) => !e.deleted_at && e.occurred_at.startsWith(monthKey));
  const header = 'Date,Owner,Type,Category,Note,Payment Method,Amount (INR)';
  const lines = rows.map((e) => {
    const masked = isMaskedPrivateEntry(e, currentUserId);
    return [
      e.occurred_at.slice(0, 10),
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
  monthKey: string,
  familyName: string,
  currentUserId: string | null
): string {
  const rows = expenses.filter((e) => !e.deleted_at && e.occurred_at.startsWith(monthKey));
  const totals = calculateTotalsPaise(rows);
  const trs = rows
    .map((e) => {
      const masked = isMaskedPrivateEntry(e, currentUserId);
      const cat = masked ? 'Private' : e.category_name || 'Other';
      const note = masked ? 'Private entry' : e.note || '-';
      return `<tr><td>${e.occurred_at.slice(0, 10)}</td><td>${e.owner_name}</td><td>${e.type}</td><td>${cat}</td><td>${note}</td><td style="text-align:right">₹${Number(e.amount).toFixed(2)}</td></tr>`;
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
<h1>XpenZa Monthly Report — ${monthKey}</h1>
<div>Family: ${familyName}</div>
<div class="box">
  <strong>Net Spend:</strong> ₹${(totals.netExpensePaise / 100).toFixed(2)} &nbsp;|&nbsp;
  <strong>Income:</strong> ₹${(totals.incomePaise / 100).toFixed(2)}
</div>
<table>
  <thead><tr><th>Date</th><th>Member</th><th>Type</th><th>Category</th><th>Note</th><th>Amount</th></tr></thead>
  <tbody>${trs || '<tr><td colspan="6">No entries for this month.</td></tr>'}</tbody>
</table>
</body>
</html>`;
}

export async function exportMonthlyCsv(
  expenses: ExpenseListItem[],
  monthKey: string,
  currentUserId: string | null
): Promise<void> {
  const csv = buildMonthlyCsv(expenses, monthKey, currentUserId);
  const file = new File(Paths.cache, `xpenza-report-${monthKey}.csv`);
  file.write(csv);
  await Sharing.shareAsync(file.uri, {
    mimeType: 'text/csv',
    dialogTitle: `XpenZa ${monthKey} CSV Report`,
  });
}

export async function exportMonthlyPdf(
  expenses: ExpenseListItem[],
  monthKey: string,
  familyName: string,
  currentUserId: string | null
): Promise<void> {
  const html = buildMonthlyReportHtml(expenses, monthKey, familyName, currentUserId);
  const { uri } = await Print.printToFileAsync({ html });
  await Sharing.shareAsync(uri, {
    mimeType: 'application/pdf',
    dialogTitle: `XpenZa ${monthKey} PDF Report`,
  });
}
