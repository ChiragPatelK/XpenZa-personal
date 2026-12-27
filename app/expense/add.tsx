import React, { useMemo, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { ArrowLeft, BookmarkPlus, Camera, Check, Image as ImageIcon, Lock, Zap } from 'lucide-react-native';
import { Button, Card, Chip, DateTimePickerField, ImageViewerModal, Input, Toast } from '../../src/components';
import { useExpenses } from '../../src/expenses/ExpensesProvider';
import {
  amountNumberToPaise,
  generateClientUuid,
  parseAmountToPaise,
} from '../../src/expenses/money';
import { useFamily } from '../../src/family/FamilyProvider';
import { useTheme } from '../../src/theme/ThemeProvider';

const PAYMENT_TAGS = ['UPI', 'Cash', 'Card', 'Bank'] as const;

export default function AddExpenseScreen() {
  const router = useRouter();
  const { theme } = useTheme();
  const { colors, fonts, spacing } = theme;
  const { family } = useFamily();
  const { categories, templates, addExpense, saveQuickTemplate } = useExpenses();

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
    const paise = parseAmountToPaise(amountText);
    if (!paise) {
      setToast({ message: 'Enter a valid amount above ₹0', tone: 'red' });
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
            variant="surface"
            icon={<ArrowLeft size={18} color={colors.text} strokeWidth={2.5} />}
            onPress={() => router.back()}
          />
          <Text style={[styles.title, { color: colors.text, fontFamily: fonts.bold }]}>
            Add expense
          </Text>
        </View>

        {!family ? (
          <Card tone="red">
            <Text style={[styles.warnText, { color: colors.onAccent, fontFamily: fonts.bold }]}>
              Create or join a family in the Family tab before adding expenses.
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

        {templates.length > 0 ? (
          <View style={{ gap: spacing.sm }}>
            <Text style={[styles.sectionTitle, { color: colors.text, fontFamily: fonts.bold }]}>
              One-tap quick add
            </Text>
            <View style={styles.wrapRow}>
              {templates.map((t) => (
                <Chip
                  key={t.id}
                  label={`${t.label} · ₹${Number(t.amount)}`}
                  tone="yellow"
                  selected
                  icon={<Zap size={16} color={colors.onAccent} strokeWidth={2.5} />}
                  onPress={() => void handleQuickTemplateTap(t.label, t.amount, t.category_id)}
                />
              ))}
            </View>
          </View>
        ) : null}

        <Card tone="surface">
          <View style={{ gap: spacing.md }}>
            <Input
              label="Amount (₹)"
              placeholder="0.00"
              value={amountText}
              onChangeText={setAmountText}
              keyboardType="decimal-pad"
              autoFocus
              testID="input-expense-amount"
            />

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

            <Button
              label="Save expense"
              variant="primary"
              fullWidth
              loading={saving}
              disabled={!family}
              testID="save-expense-button"
              icon={<Check size={18} color={colors.onAccent} strokeWidth={2.5} />}
              onPress={handleSave}
            />
          </View>
        </Card>

        <Card tone="surface">
          <View style={{ gap: spacing.md }}>
            <Text style={[styles.sectionTitle, { color: colors.text, fontFamily: fonts.bold }]}>
              Details (optional)
            </Text>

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

            <Input
              label="Note"
              placeholder="e.g. Petrol, Lunch, Auto"
              value={note}
              onChangeText={setNote}
              testID="input-expense-note"
            />

            <DateTimePickerField valueIso={occurredAtIso} onChangeIso={setOccurredAtIso} />

            <Chip
              label={isPrivate ? 'Private: amount only to others' : 'Visible to family (per settings)'}
              tone="pink"
              selected={isPrivate}
              icon={<Lock size={16} color={isPrivate ? colors.onAccent : colors.text} strokeWidth={2.5} />}
              onPress={() => setIsPrivate((prev) => !prev)}
            />

            <View style={styles.wrapRow}>
              <Button
                label="Camera"
                variant="surface"
                icon={<Camera size={18} color={colors.text} strokeWidth={2.5} />}
                onPress={pickFromCamera}
              />
              <Button
                label="Gallery"
                variant="surface"
                icon={<ImageIcon size={18} color={colors.text} strokeWidth={2.5} />}
                onPress={pickFromGallery}
              />
              <Button
                label="Save as quick template"
                variant="secondary"
                icon={<BookmarkPlus size={18} color={colors.text} strokeWidth={2.5} />}
                onPress={handleSaveTemplate}
              />
            </View>

            {receiptUri ? (
              <View style={styles.receiptPreview}>
                <Pressable onPress={() => setViewerOpen(true)}>
                  <Image source={{ uri: receiptUri }} style={styles.receiptImage} />
                </Pressable>
                <Button label="Remove photo" variant="red" onPress={() => setReceiptUri(null)} />
              </View>
            ) : null}
          </View>
        </Card>
      </ScrollView>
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
  title: { fontSize: 24 },
  warnText: { fontSize: 14, lineHeight: 20 },
  sectionTitle: { fontSize: 16 },
  label: { fontSize: 14 },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  receiptPreview: { gap: 8, alignItems: 'flex-start' },
  receiptImage: { width: 160, height: 160, borderRadius: 6, borderWidth: 2, borderColor: '#111111' },
});
