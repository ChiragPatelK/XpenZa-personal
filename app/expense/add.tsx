import React, { useMemo, useState } from 'react';
import {
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ArrowLeft, BookmarkPlus, Camera, Check, ChevronDown, ChevronUp, Image as ImageIcon, Lock, Zap } from 'lucide-react-native';
import { Button, Card, Chip, DateTimePickerField, ImageViewerModal, Input, Toast } from '../../src/components';
import { useExpenses } from '../../src/expenses/ExpensesProvider';
import {
  amountNumberToPaise,
  generateClientUuid,
  parseAmountToPaise,
} from '../../src/expenses/money';
import { useFamily } from '../../src/family/FamilyProvider';
import { addIncome } from '../../src/money/familyMoney';
import { useTheme } from '../../src/theme/ThemeProvider';

const PAYMENT_TAGS = ['UPI', 'Cash', 'Card', 'Bank'] as const;

export default function AddExpenseScreen() {
  const { mode: initialModeParam } = useLocalSearchParams<{ mode?: string }>();
  const router = useRouter();
  const { theme } = useTheme();
  const { colors, fonts, radii, spacing } = theme;
  const { family } = useFamily();
  const { categories, templates, addExpense, refreshExpenses, saveQuickTemplate } = useExpenses();

  const [entryType, setEntryType] = useState<'expense' | 'income'>(
    initialModeParam === 'income' ? 'income' : 'expense'
  );
  const [showMoreOptions, setShowMoreOptions] = useState(false);
  const [clientId] = useState(() => generateClientUuid());
  const [amountText, setAmountText] = useState('');
  const [categoryId, setCategoryId] = useState<string>('');
  const [occurredAtIso, setOccurredAtIso] = useState(() => new Date().toISOString());
  const [paymentMethod, setPaymentMethod] = useState<string>('UPI');
  const [note, setNote] = useState('');
  const [isPrivate, setIsPrivate] = useState(false);
  const [receiptUri, setReceiptUri] = useState<string | null>(null);
  const [viewerOpen, setViewerOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<{ message: string; tone: 'green' | 'red' | 'yellow' } | null>(
    null
  );

  const effectiveCategoryId = useMemo(
    () => categoryId || categories[0]?.id || '',
    [categoryId, categories]
  );

  const handleSave = async () => {
    if (saving) return;
    const paise = parseAmountToPaise(amountText);
    if (!paise) {
      setToast({ message: 'Enter a valid amount above ₹0', tone: 'red' });
      return;
    }

    if (entryType === 'income') {
      setSaving(true);
      try {
        const res = await addIncome({
          amount: paise / 100,
          occurredAtIso,
          note: note.trim() || undefined,
          paymentMethod,
          isPrivate,
          clientId,
        });
        if (res.error) {
          setToast({ message: res.error, tone: 'red' });
          return;
        }
        await refreshExpenses();
        router.back();
      } finally {
        setSaving(false);
      }
      return;
    }

    if (!effectiveCategoryId) {
      setToast({ message: 'Select a category', tone: 'red' });
      return;
    }

    setSaving(true);
    try {
      const res = await addExpense({
        clientId,
        amountPaise: paise,
        categoryId: effectiveCategoryId,
        occurredAtIso,
        paymentMethod,
        note,
        isPrivate,
        receiptUri,
      });

      if (res.error) {
        setToast({ message: res.error, tone: 'red' });
        return;
      }
      if (res.receiptWarning) {
        setToast({ message: res.receiptWarning, tone: 'yellow' });
      }
      router.back();
    } finally {
      setSaving(false);
    }
  };

  const handleQuickTemplateTap = async (
    label: string,
    amount: number,
    tplCategoryId: string | null
  ) => {
    const cat = tplCategoryId || effectiveCategoryId;
    if (!cat) return;
    setSaving(true);
    try {
      const res = await addExpense({
        clientId: generateClientUuid(),
        amountPaise: amountNumberToPaise(Number(amount)),
        categoryId: cat,
        occurredAtIso: new Date().toISOString(),
        paymentMethod: 'UPI',
        note: label,
        isPrivate: false,
      });
      if (res.error) {
        setToast({ message: res.error, tone: 'red' });
      } else {
        router.back();
      }
    } finally {
      setSaving(false);
    }
  };

  const handleSaveTemplate = async () => {
    const paise = parseAmountToPaise(amountText);
    if (!paise || !effectiveCategoryId) {
      setToast({ message: 'Enter amount and category first', tone: 'red' });
      return;
    }
    const catName = categories.find((c) => c.id === effectiveCategoryId)?.name ?? 'Expense';
    const label = note.trim() || catName;
    const res = await saveQuickTemplate(label, paise, effectiveCategoryId);
    if (res.error) setToast({ message: res.error, tone: 'red' });
    else setToast({ message: `Saved quick template "${label}"`, tone: 'green' });
  };

  const pickFromCamera = async () => {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      setToast({
        message: 'Camera permission denied. You can still save the expense without a photo.',
        tone: 'yellow',
      });
      return;
    }
    const res = await ImagePicker.launchCameraAsync({ quality: 0.7 });
    if (!res.canceled && res.assets[0]?.uri) {
      setReceiptUri(res.assets[0].uri);
    }
  };

  const pickFromGallery = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setToast({
        message: 'Gallery permission denied. You can still save the expense without a photo.',
        tone: 'yellow',
      });
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({ quality: 0.7 });
    if (!res.canceled && res.assets[0]?.uri) {
      setReceiptUri(res.assets[0].uri);
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={{ flex: 1 }}
      >
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[
            styles.scroll,
            { padding: spacing.lg, gap: spacing.lg, paddingBottom: spacing.xxl },
          ]}
        >
          <View style={styles.headerRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close"
              onPress={() => router.back()}
              style={[
                styles.closeBtn,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                  borderRadius: radii.md,
                },
              ]}
            >
              <ArrowLeft size={20} color={colors.text} strokeWidth={2.2} />
            </Pressable>
            <View
              style={[
                styles.segmented,
                {
                  backgroundColor: colors.surfaceAlt,
                  borderRadius: radii.md,
                },
              ]}
            >
              {(['expense', 'income'] as const).map((t) => {
                const active = entryType === t;
                return (
                  <Pressable
                    key={t}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: active }}
                    onPress={() => setEntryType(t)}
                    style={[
                      styles.segmentItem,
                      {
                        backgroundColor: active ? colors.surface : 'transparent',
                        borderRadius: radii.sm,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.segmentLabel,
                        {
                          color: active ? colors.text : colors.textMuted,
                          fontFamily: active ? fonts.bold : fonts.medium,
                        },
                      ]}
                    >
                      {t === 'expense' ? 'Expense' : 'Income'}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {!family ? (
            <Card tone="red">
              <Text style={[styles.warnText, { color: colors.onAccent, fontFamily: fonts.bold }]}>
                Create or join a family in the Family tab before adding entries.
              </Text>
            </Card>
          ) : null}

          {toast ? (
            <Toast
              visible
              message={toast.message}
              tone={toast.tone}
              onDismiss={() => setToast(null)}
            />
          ) : null}

          <Card tone="surface">
            <View style={styles.amountHero}>
              <Text style={[styles.currencySign, { color: colors.textMuted, fontFamily: fonts.bold }]}>
                ₹
              </Text>
              <TextInput
                testID="input-expense-amount"
                accessibilityLabel="Amount in rupees"
                placeholder="0"
                placeholderTextColor={colors.textMuted}
                value={amountText}
                onChangeText={setAmountText}
                keyboardType="decimal-pad"
                autoFocus
                style={[
                  styles.amountInput,
                  {
                    color: entryType === 'income' ? colors.green : colors.text,
                    fontFamily: fonts.bold,
                  },
                ]}
              />
            </View>
          </Card>

          {entryType === 'expense' && templates.length > 0 ? (
            <View style={{ gap: spacing.sm }}>
              <Text style={[styles.sectionTitle, { color: colors.textMuted, fontFamily: fonts.bold }]}>
                Quick add
              </Text>
              <View style={styles.wrapRow}>
                {templates.map((t) => (
                  <Chip
                    key={t.id}
                    label={`${t.label} · ₹${Number(t.amount)}`}
                    tone="yellow"
                    selected
                    icon={<Zap size={15} color="#171717" strokeWidth={2.2} />}
                    onPress={() => void handleQuickTemplateTap(t.label, t.amount, t.category_id)}
                  />
                ))}
              </View>
            </View>
          ) : null}

          {entryType === 'expense' ? (
            <Card tone="surface">
              <View style={{ gap: spacing.md }}>
                <Text style={[styles.label, { color: colors.text, fontFamily: fonts.bold }]}>
                  Category
                </Text>
                <View style={styles.wrapRow}>
                  {categories.map((cat) => (
                    <Chip
                      key={cat.id}
                      label={cat.name}
                      tone="blue"
                      selected={effectiveCategoryId === cat.id}
                      onPress={() => setCategoryId(cat.id)}
                    />
                  ))}
                </View>
              </View>
            </Card>
          ) : null}

          <Card tone="surface">
            <View style={{ gap: spacing.md }}>
              <Input
                label={entryType === 'income' ? 'Source / Note' : 'Merchant or Note'}
                placeholder={entryType === 'income' ? 'e.g. Salary, Freelance' : 'e.g. Swiggy, Petrol, Auto'}
                value={note}
                onChangeText={setNote}
                testID="input-expense-note"
              />

              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded: showMoreOptions }}
                onPress={() => setShowMoreOptions((p) => !p)}
                style={styles.moreToggle}
              >
                <Text style={[styles.label, { color: colors.primary, fontFamily: fonts.bold }]}>
                  {showMoreOptions ? 'Hide extra options' : 'Payment, date, privacy & receipt'}
                </Text>
                {showMoreOptions ? (
                  <ChevronUp size={18} color={colors.primary} strokeWidth={2.2} />
                ) : (
                  <ChevronDown size={18} color={colors.primary} strokeWidth={2.2} />
                )}
              </Pressable>

              {showMoreOptions ? (
                <View style={{ gap: spacing.md }}>
                  <View style={styles.wrapRow}>
                    {PAYMENT_TAGS.map((tag) => (
                      <Chip
                        key={tag}
                        label={tag}
                        tone="green"
                        selected={paymentMethod === tag}
                        onPress={() => setPaymentMethod(tag)}
                      />
                    ))}
                  </View>

                  <DateTimePickerField valueIso={occurredAtIso} onChangeIso={setOccurredAtIso} />

                  <Chip
                    label={isPrivate ? 'Private: amount only to others' : 'Visible to family (per settings)'}
                    tone="pink"
                    selected={isPrivate}
                    icon={<Lock size={16} color={colors.text} strokeWidth={2.2} />}
                    onPress={() => setIsPrivate((prev) => !prev)}
                  />

                  {entryType === 'expense' ? (
                    <View style={styles.wrapRow}>
                      <Button
                        label="Camera"
                        variant="surface"
                        icon={<Camera size={18} color={colors.text} strokeWidth={2.2} />}
                        onPress={pickFromCamera}
                      />
                      <Button
                        label="Gallery"
                        variant="surface"
                        icon={<ImageIcon size={18} color={colors.text} strokeWidth={2.2} />}
                        onPress={pickFromGallery}
                      />
                      <Button
                        label="Save template"
                        variant="secondary"
                        icon={<BookmarkPlus size={18} color={colors.text} strokeWidth={2.2} />}
                        onPress={handleSaveTemplate}
                      />
                    </View>
                  ) : null}

                  {receiptUri ? (
                    <View style={styles.receiptPreview}>
                      <Pressable onPress={() => setViewerOpen(true)}>
                        <Image source={{ uri: receiptUri }} style={[styles.receiptImage, { borderColor: colors.border }]} />
                      </Pressable>
                      <Button label="Remove photo" variant="red" onPress={() => setReceiptUri(null)} />
                    </View>
                  ) : null}
                </View>
              ) : null}
            </View>
          </Card>
        </ScrollView>

        <View
          style={[
            styles.footer,
            {
              backgroundColor: colors.surface,
              borderTopColor: colors.border,
              paddingHorizontal: spacing.lg,
              paddingVertical: spacing.md,
            },
          ]}
        >
          <Button
            label={entryType === 'income' ? 'Save income' : 'Save expense'}
            variant="primary"
            fullWidth
            loading={saving}
            disabled={!family}
            testID="save-expense-button"
            icon={<Check size={18} color="#171717" strokeWidth={2.5} />}
            onPress={handleSave}
          />
        </View>
      </KeyboardAvoidingView>
      <ImageViewerModal
        visible={viewerOpen}
        uri={receiptUri}
        onClose={() => setViewerOpen(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { flexGrow: 1 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  closeBtn: {
    width: 44,
    height: 44,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmented: {
    flex: 1,
    flexDirection: 'row',
    padding: 4,
  },
  segmentItem: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentLabel: { fontSize: 15 },
  amountHero: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    gap: 6,
  },
  currencySign: { fontSize: 32 },
  amountInput: {
    fontSize: 40,
    minWidth: 100,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  warnText: { fontSize: 14, lineHeight: 20 },
  sectionTitle: { fontSize: 14 },
  label: { fontSize: 14 },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  moreToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  receiptPreview: { gap: 8, alignItems: 'flex-start' },
  receiptImage: { width: 160, height: 160, borderRadius: 12, borderWidth: 1 },
  footer: { borderTopWidth: 1 },
});
