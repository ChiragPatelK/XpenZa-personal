import React, { useMemo, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as DocumentPicker from 'expo-document-picker';
import { useRouter } from 'expo-router';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  FileSpreadsheet,
  Lock,
} from 'lucide-react-native';
import { Button, Card, Toast } from '../../src/components';
import {
  confirmStatementSelection,
  loadAndMatchStatement,
  MatchedStatementRow,
  StatementLoadResult,
} from '../../src/capture/statementClient';
import { useExpenses } from '../../src/expenses/ExpensesProvider';
import { useTheme } from '../../src/theme/ThemeProvider';

export default function StatementImportScreen() {
  const router = useRouter();
  const { theme } = useTheme();
  const { colors, fonts, spacing } = theme;
  const { categories, vendorRules, refreshExpenses } = useExpenses();

  const [pickedFile, setPickedFile] = useState<{
    uri: string;
    name: string;
    size?: number | null;
  } | null>(null);
  const [password, setPassword] = useState('');
  const [needsPassword, setNeedsPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [importing, setImporting] = useState(false);
  const [result, setResult] = useState<StatementLoadResult | null>(null);
  const [rows, setRows] = useState<MatchedStatementRow[]>([]);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const runLoad = async (
    file: { uri: string; name: string; size?: number | null },
    pwd?: string
  ) => {
    setLoading(true);
    try {
      const res = await loadAndMatchStatement({
        uri: file.uri,
        name: file.name,
        sizeBytes: file.size,
        password: pwd,
        categories,
        vendorRules,
      });
      // Never retain password in state after request completes
      setPassword('');
      if (res.needsPassword) {
        setNeedsPassword(true);
        setToastMsg(res.error || 'Enter PDF password.');
        return;
      }
      setNeedsPassword(false);
      setResult(res);
      setRows(res.rows);
      if (res.error) {
        setToastMsg(res.error);
      } else {
        setToastMsg(`Parsed ${res.rows.length} rows.`);
      }
    } finally {
      setLoading(false);
    }
  };

  const handlePickFile = async () => {
    const picked = await DocumentPicker.getDocumentAsync({
      type: ['text/csv', 'text/comma-separated-values', 'application/pdf', '*/*'],
      copyToCacheDirectory: true,
    });
    if (picked.canceled || !picked.assets?.[0]) return;
    const asset = picked.assets[0];
    const file = { uri: asset.uri, name: asset.name, size: asset.size };
    setPickedFile(file);
    setResult(null);
    setRows([]);
    await runLoad(file);
  };

  const grouped = useMemo(() => {
    return {
      missing: rows.filter((r) => r.matchStatus === 'missing'),
      possible: rows.filter((r) => r.matchStatus === 'possible'),
      refunds: rows.filter((r) => r.matchStatus === 'refund_review'),
      matched: rows.filter(
        (r) => r.matchStatus === 'matched' || r.matchStatus === 'already_imported'
      ),
      ignored: rows.filter((r) => r.matchStatus === 'ignored'),
    };
  }, [rows]);

  const toggleSelect = (rowIdx: number) => {
    setRows((prev) =>
      prev.map((r) => (r.rowIndex === rowIdx ? { ...r, selected: !r.selected } : r))
    );
  };

  const setPossibleAction = (rowIdx: number, action: 'merge' | 'keep_both' | 'skip') => {
    setRows((prev) =>
      prev.map((r) => (r.rowIndex === rowIdx ? { ...r, possibleAction: action } : r))
    );
  };

  const handleConfirmImport = async () => {
    if (importing) return;
    setImporting(true);
    try {
      const res = await confirmStatementSelection(rows);
      if (res.error) {
        setToastMsg(res.error);
        return;
      }
      await refreshExpenses();
      setToastMsg(`Imported ${res.imported} entries (${res.skipped} already synced).`);
      if (pickedFile) {
        await runLoad(pickedFile);
      }
    } finally {
      setImporting(false);
    }
  };

  return (
    <SafeAreaView
      style={[styles.safe, { backgroundColor: colors.background }]}
      edges={['top', 'bottom']}
    >
      <ScrollView
        contentContainerStyle={[
          styles.scroll,
          { padding: spacing.lg, gap: spacing.lg, paddingBottom: spacing.xxl },
        ]}
      >
        <View style={styles.headerRow}>
          <Button
            label="Back"
            variant="surface"
            icon={<ArrowLeft size={18} color={colors.text} strokeWidth={2.5} />}
            onPress={() => router.back()}
          />
          <Text style={[styles.title, { color: colors.text, fontFamily: fonts.bold }]}>
            Import statement
          </Text>
        </View>

        <Card tone="surface">
          <View style={{ gap: spacing.md }}>
            <View style={styles.rowIcon}>
              <FileSpreadsheet size={22} color={colors.text} strokeWidth={2.5} />
              <Text style={[styles.cardTitle, { color: colors.text, fontFamily: fonts.bold }]}>
                CSV or PDF bank statement
              </Text>
            </View>
            <Text style={[styles.body, { color: colors.textMuted, fontFamily: fonts.medium }]}>
              Max 5 MB (20 PDF pages). Files and PDF passwords are used once and never stored or
              logged.
            </Text>
            <Button
              label={loading ? 'Reading statement...' : pickedFile ? `Change file (${pickedFile.name})` : 'Choose CSV or PDF'}
              variant="primary"
              fullWidth
              disabled={loading}
              testID="statement-pick-button"
              onPress={() => void handlePickFile()}
            />
          </View>
        </Card>

        {needsPassword && pickedFile ? (
          <Card tone="yellow">
            <View style={{ gap: spacing.sm }}>
              <View style={styles.rowIcon}>
                <Lock size={20} color={colors.onAccent} strokeWidth={2.5} />
                <Text style={[styles.cardTitle, { color: colors.onAccent, fontFamily: fonts.bold }]}>
                  PDF password required
                </Text>
              </View>
              <TextInput
                value={password}
                onChangeText={setPassword}
                secureTextEntry
                placeholder="Enter PDF password (used once, never saved)"
                placeholderTextColor={colors.textMuted}
                style={[
                  styles.input,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                    color: colors.text,
                    fontFamily: fonts.medium,
                  },
                ]}
              />
              <Button
                label={loading ? 'Unlocking...' : 'Unlock & Parse PDF'}
                variant="primary"
                fullWidth
                disabled={loading || !password}
                onPress={() => void runLoad(pickedFile, password)}
              />
            </View>
          </Card>
        ) : null}

        {result && !result.error ? (
          <>
            <Card tone="green">
              <View style={{ gap: spacing.xs }}>
                <View style={styles.rowIcon}>
                  <CheckCircle2 size={20} color={colors.onAccent} strokeWidth={2.5} />
                  <Text
                    style={[styles.cardTitle, { color: colors.onAccent, fontFamily: fonts.bold }]}
                  >
                    Statement summary ({rows.length} rows)
                  </Text>
                </View>
                <Text style={[styles.body, { color: colors.onAccent, fontFamily: fonts.medium }]}>
                  Debits: ₹{result.parsedDebitTotal.toFixed(2)} · Credits: ₹
                  {result.parsedCreditTotal.toFixed(2)}
                </Text>
                <Text style={[styles.body, { color: colors.onAccent, fontFamily: fonts.medium }]}>
                  Missing: {grouped.missing.length} · Possible: {grouped.possible.length} ·
                  Refunds: {grouped.refunds.length}
                </Text>
                <Text style={[styles.body, { color: colors.onAccent, fontFamily: fonts.medium }]}>
                  Matched: {grouped.matched.length} · Ignored credits: {grouped.ignored.length}
                </Text>
              </View>
            </Card>

            {result.unreadRowCount > 0 || result.balanceWarnings.length > 0 ? (
              <Card tone="yellow">
                <View style={{ gap: spacing.xs }}>
                  <View style={styles.rowIcon}>
                    <AlertTriangle size={20} color={colors.onAccent} strokeWidth={2.5} />
                    <Text
                      style={[styles.cardTitle, { color: colors.onAccent, fontFamily: fonts.bold }]}
                    >
                      Warnings
                    </Text>
                  </View>
                  {result.unreadRowCount > 0 ? (
                    <Text
                      style={[styles.body, { color: colors.onAccent, fontFamily: fonts.medium }]}
                    >
                      {result.unreadRowCount} unread row(s): {result.unreadWarnings[0]}
                    </Text>
                  ) : null}
                  {result.balanceWarnings.length > 0 ? (
                    <Text
                      style={[styles.body, { color: colors.onAccent, fontFamily: fonts.medium }]}
                    >
                      Running balance check: {result.balanceWarnings[0]}
                    </Text>
                  ) : null}
                </View>
              </Card>
            ) : null}

            {grouped.missing.length > 0 ? (
              <View style={{ gap: spacing.sm }}>
                <Text style={[styles.sectionTitle, { color: colors.text, fontFamily: fonts.bold }]}>
                  Missing entries ({grouped.missing.length})
                </Text>
                {grouped.missing.map((r) => (
                  <TouchableOpacity
                    key={`${r.rowIndex}-${r.fingerprint}`}
                    onPress={() => toggleSelect(r.rowIndex)}
                    style={[
                      styles.rowCard,
                      {
                        backgroundColor: r.selected ? colors.yellow : colors.surface,
                        borderColor: colors.border,
                      },
                    ]}
                  >
                    <Text style={{ color: r.selected ? colors.onAccent : colors.text, fontFamily: fonts.bold, fontSize: 15 }}>
                      {r.selected ? '☑' : '☐'} ₹{r.amount.toFixed(2)} · {r.payee || r.description}
                    </Text>
                    <Text style={{ color: r.selected ? colors.onAccent : colors.textMuted, fontFamily: fonts.medium, fontSize: 12 }}>
                      {r.dateStr} · {r.rowKind === 'transfer' ? 'Transfer (ATM/Self/CC Bill)' : r.categoryName}
                      {r.uncertain ? ' · Uncertain' : ''}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            ) : null}

            {grouped.possible.length > 0 ? (
              <View style={{ gap: spacing.sm }}>
                <Text style={[styles.sectionTitle, { color: colors.text, fontFamily: fonts.bold }]}>
                  Possible matches (±3 days) ({grouped.possible.length})
                </Text>
                {grouped.possible.map((r) => (
                  <Card key={`${r.rowIndex}-${r.fingerprint}`} tone="yellow">
                    <View style={{ gap: spacing.xs }}>
                      <Text style={[styles.cardTitle, { color: colors.onAccent, fontFamily: fonts.bold }]}>
                        ₹{r.amount.toFixed(2)} · {r.payee || r.description}
                      </Text>
                      <Text style={[styles.body, { color: colors.onAccent, fontFamily: fonts.medium }]}>
                        {r.dateStr} · Matches: {r.matchedNote || 'Existing entry'}
                      </Text>
                      <View style={styles.chipRow}>
                        {(['skip', 'merge', 'keep_both'] as const).map((act) => {
                          const active = r.possibleAction === act;
                          return (
                            <TouchableOpacity
                              key={act}
                              onPress={() => setPossibleAction(r.rowIndex, act)}
                              style={[
                                styles.chip,
                                {
                                  backgroundColor: active ? colors.green : colors.surface,
                                  borderColor: colors.border,
                                },
                              ]}
                            >
                              <Text
                                style={{
                                  color: active ? colors.onAccent : colors.text,
                                  fontFamily: fonts.bold,
                                  fontSize: 12,
                                }}
                              >
                                {act === 'skip' ? 'Skip' : act === 'merge' ? 'Merge' : 'Keep both'}
                              </Text>
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                    </View>
                  </Card>
                ))}
              </View>
            ) : null}

            {grouped.refunds.length > 0 ? (
              <View style={{ gap: spacing.sm }}>
                <Text style={[styles.sectionTitle, { color: colors.text, fontFamily: fonts.bold }]}>
                  Refunds &amp; cashbacks ({grouped.refunds.length})
                </Text>
                {grouped.refunds.map((r) => (
                  <TouchableOpacity
                    key={`${r.rowIndex}-${r.fingerprint}`}
                    onPress={() => toggleSelect(r.rowIndex)}
                    style={[
                      styles.rowCard,
                      {
                        backgroundColor: r.selected ? colors.green : colors.surface,
                        borderColor: colors.border,
                      },
                    ]}
                  >
                    <Text style={{ color: r.selected ? colors.onAccent : colors.text, fontFamily: fonts.bold, fontSize: 15 }}>
                      {r.selected ? '☑' : '☐'} +₹{r.amount.toFixed(2)} · {r.payee || r.description}
                    </Text>
                    <Text style={{ color: r.selected ? colors.onAccent : colors.textMuted, fontFamily: fonts.medium, fontSize: 12 }}>
                      {r.dateStr} · {r.matchedNote ? `Links to: ${r.matchedNote}` : 'Add as refund'}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            ) : null}

            <Button
              label={importing ? 'Importing...' : 'Confirm & Import Selected'}
              variant="primary"
              fullWidth
              disabled={importing}
              testID="statement-confirm-button"
              onPress={() => void handleConfirmImport()}
            />
          </>
        ) : null}
      </ScrollView>

      {toastMsg ? (
        <View style={styles.toastBox}>
          <Toast visible tone="green" message={toastMsg} onDismiss={() => setToastMsg(null)} />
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
  sectionTitle: { fontSize: 18 },
  rowIcon: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardTitle: { fontSize: 16, flex: 1 },
  body: { fontSize: 14, lineHeight: 20 },
  input: {
    minHeight: 56,
    borderWidth: 2,
    borderRadius: 10,
    paddingHorizontal: 12,
    fontSize: 15,
  },
  rowCard: {
    minHeight: 56,
    padding: 12,
    borderWidth: 2,
    borderRadius: 10,
    justifyContent: 'center',
    gap: 4,
  },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  chip: {
    minHeight: 44,
    paddingHorizontal: 12,
    justifyContent: 'center',
    borderWidth: 2,
    borderRadius: 8,
  },
  toastBox: { position: 'absolute', left: 16, right: 16, bottom: 24 },
});
