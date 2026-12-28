import React, { useMemo, useState } from 'react';
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  BookmarkPlus,
  Camera,
  ChevronRight,
  Delete,
  FileText,
  Image as ImageIcon,
  Lock,
  Tag,
  User,
  Wallet,
  Zap,
} from 'lucide-react-native';
import { useAuth } from '../../src/auth/AuthProvider';
import {
  BottomSheet,
  Button,
  CaptureAction,
  Card,
  CategoryIconBadge,
  Chip,
  DateTimePickerField,
  ImageViewerModal,
  Input,
  QuickCaptureSheet,
  Toast,
} from '../../src/components';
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
const KEYPAD_ROWS = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  ['.', '0', 'back'],
] as const;

export default function AddExpenseScreen() {
  const { mode: initialModeParam } = useLocalSearchParams<{ mode?: string }>();
  const router = useRouter();
  const { theme } = useTheme();
  const { colors, fonts, radii, spacing } = theme;
  const { user, profile } = useAuth();
  const { family } = useFamily();
  const { categories, templates, addExpense, refreshExpenses, saveQuickTemplate } = useExpenses();

  const [entryType, setEntryType] = useState<'expense' | 'income'>(
    initialModeParam === 'income' ? 'income' : 'expense'
  );
  const [showDetails, setShowDetails] = useState(false);
  const [catSheetOpen, setCatSheetOpen] = useState(false);
  const [importSheetOpen, setImportSheetOpen] = useState(false);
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

  const effectiveCategory = useMemo(
    () => categories.find((c) => c.id === categoryId) ?? categories[0] ?? null,
    [categoryId, categories]
  );
  const effectiveCategoryId = effectiveCategory?.id ?? '';

  const handleKeyPress = (key: string) => {
    if (key === 'back') {
      setAmountText((prev) => prev.slice(0, -1));
      return;
    }
    if (key === '.') {
      setAmountText((prev) => (prev.includes('.') ? prev : prev === '' ? '0.' : `${prev}.`));
      return;
    }
    setAmountText((prev) => {
      const next = prev === '0' ? key : `${prev}${key}`;
      const dotIdx = next.indexOf('.');
      if (dotIdx !== -1 && next.length - dotIdx > 3) return prev;
      if (next.replace('.', '').length > 9) return prev;
      return next;
    });
  };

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
    if (!cat || saving) return;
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
      if (res.error) setToast({ message: res.error, tone: 'red' });
      else router.back();
    } finally {
      setSaving(false);
    }
  };

  const handleSaveTemplate = async () => {
    const paise = parseAmountToPaise(amountText);
    if (!paise || !effectiveCategoryId) {
      setToast({ message: 'Enter amount and category to save template', tone: 'red' });
      return;
    }
    const label = note.trim() || effectiveCategory?.name || 'Quick expense';
    const res = await saveQuickTemplate(label, paise, effectiveCategoryId);
    if (res.error) setToast({ message: res.error, tone: 'red' });
    else setToast({ message: `Saved quick template "${label}"`, tone: 'green' });
  };

  const pickFromCamera = async () => {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      setToast({ message: 'Camera permission denied — expense can still be saved without photo.', tone: 'yellow' });
      return;
    }
    const res = await ImagePicker.launchCameraAsync({ quality: 0.7, mediaTypes: ['images'] });
    if (!res.canceled && res.assets[0]?.uri) setReceiptUri(res.assets[0].uri);
  };

  const pickFromGallery = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setToast({ message: 'Gallery permission denied.', tone: 'yellow' });
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({ quality: 0.7, mediaTypes: ['images'] });
    if (!res.canceled && res.assets[0]?.uri) setReceiptUri(res.assets[0].uri);
  };

  const handleImportSelect = (action: CaptureAction) => {
    setImportSheetOpen(false);
    if (action === 'income') {
      setEntryType('income');
    } else if (action === 'bill') {
      router.replace('/expense/bill');
    } else if (action === 'screenshot') {
      router.replace('/expense/screenshot');
    } else if (action === 'text') {
      router.replace('/expense/text');
    } else if (action === 'sms') {
      router.replace('/expense/sms');
    } else if (action === 'statement') {
      router.replace('/expense/statement');
    }
  };

  const displayName = profile?.name || user?.email?.split('@')[0] || 'You';
  const formattedAmount = amountText === '' ? '0' : amountText;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
      <View style={styles.handleRow}>
        <View style={[styles.handle, { backgroundColor: colors.border }]} />
      </View>

      <View style={[styles.topBar, { paddingHorizontal: spacing.lg }]}>
        <Pressable accessibilityRole="button" onPress={() => router.back()} style={styles.topAction}>
          <Text style={[styles.topActionText, { color: colors.primary, fontFamily: fonts.medium }]}>
            Cancel
          </Text>
        </Pressable>
        <Text style={[styles.topTitle, { color: colors.text, fontFamily: fonts.bold }]}>
          Add entry
        </Text>
        <Pressable accessibilityRole="button" onPress={() => setImportSheetOpen(true)} style={styles.topActionRight}>
          <Text style={[styles.topActionText, { color: colors.primary, fontFamily: fonts.medium }]}>
            Scan / Import
          </Text>
        </Pressable>
      </View>

      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal: spacing.lg, gap: spacing.md, paddingBottom: spacing.lg }}
      >
        <View style={[styles.segmented, { backgroundColor: colors.surfaceAlt, borderRadius: radii.md }]}>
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
                  { backgroundColor: active ? colors.primary : 'transparent', borderRadius: radii.sm },
                ]}
              >
                <Text
                  style={[
                    styles.segmentLabel,
                    { color: active ? '#FFFFFF' : colors.textMuted, fontFamily: fonts.bold },
                  ]}
                >
                  {t === 'expense' ? 'Expense' : 'Income'}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {toast ? (
          <Toast visible message={toast.message} tone={toast.tone} onDismiss={() => setToast(null)} />
        ) : null}

        <View style={styles.amountHero}>
          <Text
            testID="input-expense-amount"
            numberOfLines={1}
            adjustsFontSizeToFit
            style={[styles.heroDigits, { color: colors.text, fontFamily: fonts.bold }]}
          >
            ₹{formattedAmount}
          </Text>
        </View>

        <Card tone="surface" padded={false}>
          {entryType === 'expense' ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => setCatSheetOpen(true)}
              style={[styles.rowItem, { borderBottomWidth: 1, borderBottomColor: colors.border }]}
            >
              <CategoryIconBadge categoryName={effectiveCategory?.name ?? 'Other'} size={32} />
              <Text style={[styles.rowLabel, { color: colors.text, fontFamily: fonts.medium }]}>
                Category
              </Text>
              <Text style={[styles.rowValue, { color: colors.textMuted, fontFamily: fonts.regular }]}>
                {effectiveCategory?.name ?? 'Other'}
              </Text>
              <ChevronRight size={18} color={colors.textMuted} strokeWidth={2} />
            </Pressable>
          ) : null}

          <View style={[styles.rowItem, { borderBottomWidth: 1, borderBottomColor: colors.border }]}>
            <View style={[styles.iconBox, { backgroundColor: '#E8F0FE' }]}>
              <User size={17} color="#1967D2" strokeWidth={2} />
            </View>
            <Text style={[styles.rowLabel, { color: colors.text, fontFamily: fonts.medium }]}>
              {entryType === 'income' ? 'Received by' : 'Paid by'}
            </Text>
            <Text style={[styles.rowValue, { color: colors.textMuted, fontFamily: fonts.regular }]}>
              {displayName}
            </Text>
          </View>

          <View style={styles.rowItem}>
            <View style={[styles.iconBox, { backgroundColor: '#E6F4EA' }]}>
              <Wallet size={17} color="#1E8E3E" strokeWidth={2} />
            </View>
            <Text style={[styles.rowLabel, { color: colors.text, fontFamily: fonts.medium }]}>
              Wallet
            </Text>
            <Text style={[styles.rowValue, { color: colors.textMuted, fontFamily: fonts.regular }]}>
              {family?.name ?? 'No family'}
            </Text>
          </View>
        </Card>

        <Pressable
          accessibilityRole="button"
          onPress={() => setShowDetails((p) => !p)}
          style={styles.addDetailsBtn}
        >
          <FileText size={16} color={colors.primary} strokeWidth={2} />
          <Text style={[styles.addDetailsText, { color: colors.primary, fontFamily: fonts.medium }]}>
            {showDetails ? 'Hide details' : 'Add details'}
          </Text>
        </Pressable>

        {showDetails ? (
          <Card tone="surface">
            <View style={{ gap: spacing.md }}>
              <Input
                label={entryType === 'income' ? 'Source / Note' : 'Merchant or Note'}
                placeholder={entryType === 'income' ? 'e.g. Salary' : 'e.g. Swiggy, Petrol'}
                value={note}
                onChangeText={setNote}
                testID="input-expense-note"
              />
              <View style={styles.wrapRow}>
                {PAYMENT_TAGS.map((tag) => (
                  <Chip
                    key={tag}
                    label={tag}
                    tone="blue"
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
                icon={<Lock size={15} color={colors.text} strokeWidth={2} />}
                onPress={() => setIsPrivate((prev) => !prev)}
              />
              {entryType === 'expense' ? (
                <View style={styles.wrapRow}>
                  <Button label="Camera" variant="surface" icon={<Camera size={16} color={colors.text} strokeWidth={2} />} onPress={pickFromCamera} />
                  <Button label="Gallery" variant="surface" icon={<ImageIcon size={16} color={colors.text} strokeWidth={2} />} onPress={pickFromGallery} />
                  <Button label="Template" variant="secondary" icon={<BookmarkPlus size={16} color={colors.primary} strokeWidth={2} />} onPress={handleSaveTemplate} />
                </View>
              ) : null}
              {templates.length > 0 && entryType === 'expense' ? (
                <View style={styles.wrapRow}>
                  {templates.map((t) => (
                    <Chip
                      key={t.id}
                      label={`${t.label} · ₹${Number(t.amount)}`}
                      tone="yellow"
                      selected
                      icon={<Zap size={14} color="#171717" strokeWidth={2} />}
                      onPress={() => void handleQuickTemplateTap(t.label, t.amount, t.category_id)}
                    />
                  ))}
                </View>
              ) : null}
              {receiptUri ? (
                <Pressable onPress={() => setViewerOpen(true)}>
                  <Image source={{ uri: receiptUri }} style={[styles.receiptImage, { borderColor: colors.border }]} />
                </Pressable>
              ) : null}
            </View>
          </Card>
        ) : null}

        {!showDetails ? (
          <View style={styles.keypad}>
            {KEYPAD_ROWS.map((row, rIdx) => (
              <View key={rIdx} style={styles.keypadRow}>
                {row.map((k) => (
                  <Pressable
                    key={k}
                    accessibilityRole="button"
                    accessibilityLabel={k === 'back' ? 'Backspace' : k}
                    onPress={() => handleKeyPress(k)}
                    style={({ pressed }) => [
                      styles.keyBtn,
                      {
                        backgroundColor: colors.surface,
                        opacity: pressed ? 0.7 : 1,
                      },
                    ]}
                  >
                    {k === 'back' ? (
                      <Delete size={20} color={colors.text} strokeWidth={2} />
                    ) : (
                      <Text style={[styles.keyText, { color: colors.text, fontFamily: fonts.bold }]}>
                        {k}
                      </Text>
                    )}
                  </Pressable>
                ))}
              </View>
            ))}
          </View>
        ) : null}
      </ScrollView>

      <View style={[styles.footer, { paddingHorizontal: spacing.lg, paddingBottom: spacing.md }]}>
        <Button
          label={entryType === 'income' ? 'Save income' : 'Save expense'}
          variant="primary"
          fullWidth
          loading={saving}
          disabled={!family}
          testID="save-expense-button"
          onPress={handleSave}
        />
      </View>

      <BottomSheet visible={catSheetOpen} title="Choose category" onClose={() => setCatSheetOpen(false)}>
        <View style={{ gap: spacing.xs }}>
          {categories.map((cat) => (
            <Pressable
              key={cat.id}
              onPress={() => {
                setCategoryId(cat.id);
                setCatSheetOpen(false);
              }}
              style={[
                styles.catOption,
                {
                  backgroundColor: effectiveCategoryId === cat.id ? colors.softPrimary : colors.surface,
                  borderRadius: radii.md,
                },
              ]}
            >
              <CategoryIconBadge categoryName={cat.name} size={32} />
              <Text style={[styles.rowLabel, { color: colors.text, fontFamily: fonts.bold }]}>
                {cat.name}
              </Text>
              {effectiveCategoryId === cat.id ? <Tag size={16} color={colors.primary} strokeWidth={2} /> : null}
            </Pressable>
          ))}
        </View>
      </BottomSheet>

      <QuickCaptureSheet
        visible={importSheetOpen}
        onClose={() => setImportSheetOpen(false)}
        onSelectAction={(action) => handleImportSelect(action)}
      />

      <ImageViewerModal visible={viewerOpen} uri={receiptUri} onClose={() => setViewerOpen(false)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  handleRow: { alignItems: 'center', paddingTop: 8, paddingBottom: 4 },
  handle: { width: 38, height: 4, borderRadius: 2 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
  },
  topAction: { minWidth: 70, paddingVertical: 6 },
  topActionRight: { minWidth: 70, alignItems: 'flex-end', paddingVertical: 6 },
  topActionText: { fontSize: 15 },
  topTitle: { fontSize: 17 },
  segmented: { flexDirection: 'row', padding: 3 },
  segmentItem: { flex: 1, paddingVertical: 8, alignItems: 'center' },
  segmentLabel: { fontSize: 14 },
  amountHero: { alignItems: 'center', justifyContent: 'center', paddingVertical: 8 },
  heroDigits: { fontSize: 42, lineHeight: 48, fontVariant: ['tabular-nums'] },
  rowItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 12,
  },
  iconBox: { width: 32, height: 32, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  rowLabel: { flex: 1, fontSize: 15 },
  rowValue: { fontSize: 15 },
  addDetailsBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 4 },
  addDetailsText: { fontSize: 15 },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  receiptImage: { width: 120, height: 120, borderRadius: 10, borderWidth: 1 },
  keypad: { gap: 8, marginTop: 4 },
  keypadRow: { flexDirection: 'row', gap: 8 },
  keyBtn: {
    flex: 1,
    height: 48,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyText: { fontSize: 20, fontVariant: ['tabular-nums'] },
  footer: { paddingTop: 6 },
  catOption: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 12,
  },
});
