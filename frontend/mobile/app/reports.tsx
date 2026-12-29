import React, { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { ArrowLeft, FileSpreadsheet, FileText } from 'lucide-react-native';
import { useAuth } from '../src/auth/AuthProvider';
import { Button, Card, Chip, Input, Toast } from '../src/components';
import { useExpenses } from '../src/expenses/ExpensesProvider';
import { calculateTotalsPaise } from '../src/expenses/history';
import { useFamily } from '../src/family/FamilyProvider';
import {
  exportMonthlyCsv,
  exportMonthlyPdf,
  filterReportTransactions,
  ReportPeriod,
} from '../src/reports/reportExport';
import { useTheme } from '../src/theme/ThemeProvider';
import { getIstMonthKey, isValidCalendarDateKey, isValidMonthKey, shiftIstMonthKey } from '../src/utils/istDate';

type PeriodMode = 'this_month' | 'last_month' | 'custom';

export default function ReportsScreen() {
  const router = useRouter();
  const { theme } = useTheme();
  const { colors, fonts, spacing } = theme;
  const { user } = useAuth();
  const { family } = useFamily();
  const { expenses } = useExpenses();

  const currentMonth = getIstMonthKey();
  const prevMonth = shiftIstMonthKey(currentMonth, -1);

  const [mode, setMode] = useState<PeriodMode>('this_month');
  const [startDate, setStartDate] = useState(`${currentMonth}-01`);
  const [endDate, setEndDate] = useState(`${currentMonth}-28`);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<{ message: string; tone: 'green' | 'red' } | null>(null);

  const period = useMemo<ReportPeriod | null>(() => {
    if (mode === 'this_month') return { label: currentMonth, monthKey: currentMonth };
    if (mode === 'last_month') return { label: prevMonth, monthKey: prevMonth };
    if (isValidCalendarDateKey(startDate) && isValidCalendarDateKey(endDate) && startDate.trim() <= endDate.trim()) {
      return {
        label: `${startDate.trim()}_to_${endDate.trim()}`,
        startDateKey: startDate.trim(),
        endDateKey: endDate.trim(),
      };
    }
    return null;
  }, [mode, currentMonth, prevMonth, startDate, endDate]);

  const preview = useMemo(() => {
    if (!period) return null;
    const rows = filterReportTransactions(expenses, period);
    const totals = calculateTotalsPaise(rows);
    const catTotals = new Map<string, number>();
    for (const r of rows) {
      if (r.type !== 'expense' && r.type !== 'refund') continue;
      const label = r.is_private ? 'Private' : (r.category_name ?? 'Other');
      const delta = r.type === 'expense' ? Number(r.amount) : -Number(r.amount);
      catTotals.set(label, (catTotals.get(label) ?? 0) + delta);
    }
    const categoriesBreakdown = Array.from(catTotals.entries())
      .map(([name, amount]) => ({ name, amount }))
      .filter((c) => c.amount > 0)
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 6);

    return {
      count: rows.length,
      netSpend: totals.netExpensePaise / 100,
      income: totals.incomePaise / 100,
      categoriesBreakdown,
    };
  }, [expenses, period]);

  const validateAndRun = async (fn: (p: ReportPeriod) => Promise<void>) => {
    if (!period || (period.monthKey && !isValidMonthKey(period.monthKey))) {
      setToast({ message: 'Enter a valid date range (YYYY-MM-DD)', tone: 'red' });
      return;
    }
    if (!preview || preview.count === 0) {
      setToast({ message: 'No entries in this period to export', tone: 'red' });
      return;
    }
    setBusy(true);
    try {
      await fn(period);
    } catch (err) {
      setToast({ message: err instanceof Error ? err.message : 'Export failed', tone: 'red' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
      <ScrollView contentContainerStyle={[styles.scroll, { padding: spacing.lg, gap: spacing.lg }]}>
        <View style={styles.headerRow}>
          <Button
            label="Back"
            variant="surface"
            icon={<ArrowLeft size={18} color={colors.text} strokeWidth={2.5} />}
            onPress={() => router.back()}
          />
          <Text style={[styles.title, { color: colors.text, fontFamily: fonts.bold }]}>
            Export Reports
          </Text>
        </View>

        <Card tone="surface">
          <View style={{ gap: spacing.md }}>
            <View style={styles.chipRow}>
              <Chip label={`This month (${currentMonth})`} selected={mode === 'this_month'} onPress={() => setMode('this_month')} />
              <Chip label={`Last month (${prevMonth})`} selected={mode === 'last_month'} onPress={() => setMode('last_month')} />
              <Chip label="Custom range" selected={mode === 'custom'} onPress={() => setMode('custom')} />
            </View>

            {mode === 'custom' ? (
              <View style={{ gap: spacing.sm }}>
                <Input label="Start Date (YYYY-MM-DD)" value={startDate} onChangeText={setStartDate} placeholder="2026-12-01" />
                <Input label="End Date (YYYY-MM-DD)" value={endDate} onChangeText={setEndDate} placeholder="2026-12-31" />
              </View>
            ) : null}

            {preview ? (
              <Card tone="wallet">
                <View style={{ gap: 6 }}>
                  <Text style={[styles.previewTitle, { color: colors.walletCardText, fontFamily: fonts.bold }]}>
                    Summary ({preview.count} entries)
                  </Text>
                  <Text style={[styles.previewSub, { color: 'rgba(255,255,255,0.85)', fontFamily: fonts.medium }]}>
                    Net Spend: ₹{preview.netSpend.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    {' · '}
                    Income: ₹{preview.income.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </Text>
                  {preview.categoriesBreakdown.length > 0 ? (
                    <Text style={[styles.previewSub, { color: 'rgba(255,255,255,0.75)', fontFamily: fonts.regular }]}>
                      Top: {preview.categoriesBreakdown.map((c) => `${c.name} (₹${c.amount.toFixed(0)})`).join(', ')}
                    </Text>
                  ) : null}
                </View>
              </Card>
            ) : null}

            <Button
              label="Export PDF Report"
              variant="primary"
              fullWidth
              loading={busy}
              icon={<FileText size={18} color={colors.onAccent} strokeWidth={2.5} />}
              onPress={() =>
                void validateAndRun((p) =>
                  exportMonthlyPdf(expenses, p, family?.name || 'My Family', user?.id ?? null)
                )
              }
            />
            <Button
              label="Export CSV Report"
              variant="blue"
              fullWidth
              loading={busy}
              icon={<FileSpreadsheet size={18} color={colors.onAccent} strokeWidth={2.5} />}
              onPress={() =>
                void validateAndRun((p) => exportMonthlyCsv(expenses, p, user?.id ?? null))
              }
            />
          </View>
        </Card>
      </ScrollView>
      {toast ? (
        <View style={styles.toastBox}>
          <Toast visible tone={toast.tone} message={toast.message} onDismiss={() => setToast(null)} />
        </View>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { flexGrow: 1 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  title: { fontSize: 22 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  previewTitle: { fontSize: 15 },
  previewSub: { fontSize: 13 },
  previewBody: { fontSize: 13 },
  toastBox: { position: 'absolute', left: 16, right: 16, bottom: 24 },
});
