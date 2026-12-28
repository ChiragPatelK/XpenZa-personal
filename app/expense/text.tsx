import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { ChevronLeft, Check, Lock, Sparkles } from 'lucide-react-native';
import { parseExpenseText } from '../../src/capture/textClient';
import type { ParsedExpenseDraft } from '../../src/capture/textParser';
import { Amount, Button, Card, Chip, DateTimePickerField, Input, Toast } from '../../src/components';
import { useExpenses } from '../../src/expenses/ExpensesProvider';
import { formatIstDateTime, paiseToAmountString, parseAmountToPaise } from '../../src/expenses/money';
import { useTheme } from '../../src/theme/ThemeProvider';

interface EditableDraft extends ParsedExpenseDraft {
  amountInput: string;
  isPrivate: boolean;
  alwaysUseRule: boolean;
  ruleMatchText: string;
}

export default function TextEntryScreen() {
  const router = useRouter();
  const { theme } = useTheme();
  const { colors, fonts, spacing } = theme;
  const { categories, vendors, vendorRules, saveCapturedExpense, saveVendorRule } = useExpenses();

  const [sentence, setSentence] = useState('');
  const [parsing, setParsing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [drafts, setDrafts] = useState<EditableDraft[]>([]);
  const [toast, setToast] = useState<{ message: string; tone: 'green' | 'red' | 'yellow' } | null>(
    null
  );

  const handleParse = async () => {
    if (!sentence.trim()) {
      setToast({ message: 'Type an expense in English, Hindi, or Hinglish', tone: 'red' });
      return;
    }
    setParsing(true);
    setToast(null);
    try {
      const res = await parseExpenseText({
        sentence,
        vendorRules,
        vendors,
        categories,
      });
      if (res.warning) {
        setToast({ message: res.warning, tone: 'yellow' });
      }
      setDrafts(
        res.drafts.map((d) => ({
          ...d,
          amountInput: d.amountPaise ? paiseToAmountString(d.amountPaise) : '',
          isPrivate: false,
          alwaysUseRule: false,
          ruleMatchText: d.matchKey ?? '',
        }))
      );
    } finally {
      setParsing(false);
    }
  };

  const updateDraft = (idx: number, patch: Partial<EditableDraft>) => {
    setDrafts((prev) => prev.map((d, i) => (i === idx ? { ...d, ...patch } : d)));
  };

  const handleSaveAll = async () => {
    if (drafts.length === 0) return;

    for (let i = 0; i < drafts.length; i++) {
      const paise = parseAmountToPaise(drafts[i].amountInput);
      if (!paise) {
        setToast({
          message: `Draft #${i + 1} is missing an amount. Enter amount above ₹0.`,
          tone: 'red',
        });
        return;
      }
    }

    setSaving(true);
    const savedIds = new Set<string>();
    try {
      for (const draft of drafts) {
        const paise = parseAmountToPaise(draft.amountInput)!;
        const status = draft.confidence === 'low' ? 'flagged' : 'confirmed';

        const res = await saveCapturedExpense({
          clientId: draft.clientId,
          amountPaise: paise,
          categoryId: draft.categoryId,
          vendorId: draft.vendorId,
          occurredAtIso: draft.occurredAtIso,
          paymentMethod: draft.paymentMethod,
          note: draft.note,
          isPrivate: draft.isPrivate,
          status,
          channel: 'text',
        });

        if (res.error) {
          if (savedIds.size > 0) {
            setDrafts((prev) => prev.filter((d) => !savedIds.has(d.clientId)));
          }
          setToast({
            message:
              savedIds.size > 0
                ? `Saved ${savedIds.size} draft(s), but failed on remaining: ${res.error}`
                : res.error,
            tone: 'red',
          });
          return;
        }

        savedIds.add(draft.clientId);

        if (draft.alwaysUseRule && draft.ruleMatchText.trim()) {
          const ruleRes = await saveVendorRule(
            draft.ruleMatchText.trim(),
            draft.vendorId,
            draft.categoryId
          );
          if (ruleRes.error) {
            setDrafts((prev) => prev.filter((d) => !savedIds.has(d.clientId)));
            setToast({
              message: `Expense saved, but rule not updated: ${ruleRes.error}`,
              tone: 'yellow',
            });
            return;
          }
        }
      }

      router.back();
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          styles.scroll,
          { padding: spacing.lg, gap: spacing.lg, paddingBottom: spacing.xxl },
        ]}
      >
        <View style={styles.headerRow}>
          <Button
            label="Back"
            variant="secondary"
            icon={<ChevronLeft size={18} color={colors.primary} strokeWidth={2.2} />}
            onPress={() => router.back()}
          />
          <Text style={[styles.title, { color: colors.text, fontFamily: fonts.bold }]}>
            Text entry
          </Text>
        </View>

        {toast ? (
          <Toast
            visible
            message={toast.message}
            tone={toast.tone}
            onDismiss={() => setToast(null)}
          />
        ) : null}

        <Card tone="surface">
          <View style={{ gap: spacing.md }}>
            <Input
              label="What did you spend?"
              placeholder="e.g. 200 petrol pe kharcha kiya, kal 120 chai"
              value={sentence}
              onChangeText={setSentence}
              multiline
              hint="Supports English, Hindi, and Hinglish. Multiple expenses in one line become separate drafts."
              testID="input-text-sentence"
            />
            <Button
              label="Review entries"
              variant="primary"
              fullWidth
              loading={parsing}
              testID="parse-text-button"
              icon={<Sparkles size={18} color={colors.onAccent} strokeWidth={2.5} />}
              onPress={handleParse}
            />
            {toast?.tone === 'yellow' || toast?.tone === 'red' ? (
              <Button
                label="Enter manually instead"
                variant="surface"
                fullWidth
                onPress={() => router.push('/expense/add')}
              />
            ) : null}
          </View>
        </Card>

        {drafts.length > 0 ? (
          <View style={{ gap: spacing.md }}>
            <Text style={[styles.sectionTitle, { color: colors.text, fontFamily: fonts.bold }]}>
              Review drafts ({drafts.length})
            </Text>

            {drafts.map((draft, idx) => {
              const paise = parseAmountToPaise(draft.amountInput);
              return (
                <Card key={draft.clientId} tone={draft.confidence === 'low' ? 'pink' : 'surface'}>
                  <View style={{ gap: spacing.md }}>
                    <View style={styles.rowBetween}>
                      <Text
                        style={[
                          styles.draftTitle,
                          {
                            color: draft.confidence === 'low' ? colors.onAccent : colors.text,
                            fontFamily: fonts.bold,
                          },
                        ]}
                      >
                        Draft #{idx + 1} · {draft.confidence === 'low' ? 'Needs check' : 'Ready'}
                      </Text>
                      {paise ? (
                        <Amount
                          value={paise / 100}
                          size="md"
                          onAccentBackground={draft.confidence === 'low'}
                        />
                      ) : null}
                    </View>

                    <Text
                      style={[
                        styles.meta,
                        {
                          color: draft.confidence === 'low' ? colors.onAccent : colors.textMuted,
                          fontFamily: fonts.medium,
                        },
                      ]}
                    >
                      {formatIstDateTime(draft.occurredAtIso)} · Source: {draft.source}
                    </Text>

                    <Input
                      label="Amount (₹)"
                      placeholder="Missing — enter amount"
                      value={draft.amountInput}
                      onChangeText={(val) => updateDraft(idx, { amountInput: val })}
                      keyboardType="decimal-pad"
                      error={!paise ? 'Amount required above ₹0' : undefined}
                    />

                    <Input
                      label="Note"
                      value={draft.note}
                      onChangeText={(val) => updateDraft(idx, { note: val })}
                    />

                    <DateTimePickerField
                      valueIso={draft.occurredAtIso}
                      onChangeIso={(iso) => updateDraft(idx, { occurredAtIso: iso })}
                    />

                    <View style={styles.wrapRow}>
                      {categories.map((cat) => (
                        <Chip
                          key={cat.id}
                          label={cat.name}
                          tone="blue"
                          selected={draft.categoryId === cat.id}
                          onPress={() =>
                            updateDraft(idx, {
                              categoryId: cat.id,
                              categoryName: cat.name,
                              confidence: 'high',
                            })
                          }
                        />
                      ))}
                    </View>

                    <View style={styles.wrapRow}>
                      <Chip
                        label={draft.isPrivate ? 'Private' : 'Family visible'}
                        tone="yellow"
                        selected={draft.isPrivate}
                        icon={
                          <Lock
                            size={15}
                            color={draft.isPrivate ? colors.onAccent : colors.text}
                            strokeWidth={2.5}
                          />
                        }
                        onPress={() => updateDraft(idx, { isPrivate: !draft.isPrivate })}
                      />
                      <Chip
                        label="Always use this rule"
                        tone="green"
                        selected={draft.alwaysUseRule}
                        onPress={() => updateDraft(idx, { alwaysUseRule: !draft.alwaysUseRule })}
                      />
                    </View>

                    {draft.alwaysUseRule ? (
                      <Input
                        label="Remember vendor/keyword as"
                        placeholder="e.g. raju chai, petrol"
                        value={draft.ruleMatchText}
                        onChangeText={(val) => updateDraft(idx, { ruleMatchText: val })}
                      />
                    ) : null}
                  </View>
                </Card>
              );
            })}

            <Button
              label={`Save ${drafts.length} ${drafts.length === 1 ? 'entry' : 'entries'}`}
              variant="primary"
              fullWidth
              loading={saving}
              testID="save-text-drafts-button"
              icon={<Check size={18} color={colors.onAccent} strokeWidth={2.5} />}
              onPress={handleSaveAll}
            />
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { flexGrow: 1 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  title: { fontSize: 24 },
  sectionTitle: { fontSize: 18 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  draftTitle: { fontSize: 16 },
  meta: { fontSize: 13 },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
