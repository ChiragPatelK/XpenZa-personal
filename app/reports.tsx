import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { ArrowLeft, FileSpreadsheet, FileText } from 'lucide-react-native';
import { useAuth } from '../src/auth/AuthProvider';
import { getIstMonthKey } from '../src/budgets/calculations';
import { Button, Card, Input, Toast } from '../src/components';
import { useExpenses } from '../src/expenses/ExpensesProvider';
import { useFamily } from '../src/family/FamilyProvider';
import { exportMonthlyCsv, exportMonthlyPdf } from '../src/reports/reportExport';
import { useTheme } from '../src/theme/ThemeProvider';

export default function ReportsScreen() {
  const router = useRouter();
  const { theme } = useTheme();
  const { colors, fonts, spacing } = theme;
  const { user } = useAuth();
  const { family } = useFamily();
  const { expenses } = useExpenses();

  const [monthKey, setMonthKey] = useState(getIstMonthKey());
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<{ message: string; tone: 'green' | 'red' } | null>(null);

  const handleCsv = async () => {
    if (!/^\d{4}-\d{2}$/.test(monthKey.trim())) {
      setToast({ message: 'Enter month as YYYY-MM', tone: 'red' });
      return;
    }
    setBusy(true);
    try {
      await exportMonthlyCsv(expenses, monthKey.trim(), user?.id ?? null);
    } catch (err) {
      setToast({ message: err instanceof Error ? err.message : 'CSV export failed', tone: 'red' });
    } finally {
      setBusy(false);
    }
  };

  const handlePdf = async () => {
    if (!/^\d{4}-\d{2}$/.test(monthKey.trim())) {
      setToast({ message: 'Enter month as YYYY-MM', tone: 'red' });
      return;
    }
    setBusy(true);
    try {
      await exportMonthlyPdf(expenses, monthKey.trim(), family?.name || 'My Family', user?.id ?? null);
    } catch (err) {
      setToast({ message: err instanceof Error ? err.message : 'PDF export failed', tone: 'red' });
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
            <Input
              label="Month (YYYY-MM)"
              value={monthKey}
              onChangeText={setMonthKey}
              placeholder="2026-12"
            />
            <Button
              label="Export PDF Report"
              variant="primary"
              fullWidth
              loading={busy}
              icon={<FileText size={18} color={colors.onAccent} strokeWidth={2.5} />}
              onPress={() => void handlePdf()}
            />
            <Button
              label="Export CSV Report"
              variant="blue"
              fullWidth
              loading={busy}
              icon={<FileSpreadsheet size={18} color={colors.onAccent} strokeWidth={2.5} />}
              onPress={() => void handleCsv()}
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
  toastBox: { position: 'absolute', left: 16, right: 16, bottom: 24 },
});
