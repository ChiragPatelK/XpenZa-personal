import React, { useMemo, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { AlertTriangle, ArrowLeft, Camera, Check, Image as ImageIcon, Lock, Plus, Trash2 } from 'lucide-react-native';
import { useAuth } from '../../src/auth/AuthProvider';
import { scanBillImage } from '../../src/capture/billClient';
import {
  BillLineItemInput,
  buildBillFingerprint,
  computeBillBreakdown,
  findMatchingBillPayment,
  formatBillGroupNote,
} from '../../src/capture/billMath';
import { Amount, Button, Card, Chip, DateTimePickerField, ImageViewerModal, Input, Toast } from '../../src/components';
import { useExpenses } from '../../src/expenses/ExpensesProvider';
import {
  amountNumberToPaise,
  generateClientUuid,
  paiseToAmountString,
  parseAmountToPaise,
} from '../../src/expenses/money';
import { useTheme } from '../../src/theme/ThemeProvider';

interface EditableBillItem {
  id: string;
  name: string;
  amountText: string;
  categoryId: string;
}

export default function BillScanScreen() {
  const router = useRouter();
  const { theme } = useTheme();
  const { colors, fonts, spacing } = theme;
  const { user } = useAuth();
  const { expenses, categories, saveBillScan, checkDuplicateFingerprint } = useExpenses();

  const [batchClientId] = useState(() => generateClientUuid());
  const [imageUri, setImageUri] = useState<string | null>(null);
  const [viewerOpen, setViewerOpen] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [saving, setSaving] = useState(false);
  const [unreadableReason, setUnreadableReason] = useState<string | null>(null);
  const [duplicateWarning, setDuplicateWarning] = useState<string | null>(null);

  const [hasScanned, setHasScanned] = useState(false);
  const [vendorName, setVendorName] = useState('');
  const [occurredAtIso, setOccurredAtIso] = useState(() => new Date().toISOString());
  const [items, setItems] = useState<EditableBillItem[]>([]);
  const [taxIncluded, setTaxIncluded] = useState(false);
  const [taxText, setTaxText] = useState('0');
  const [serviceChargeText, setServiceChargeText] = useState('0');
  const [discountText, setDiscountText] = useState('0');
  const [roundOffText, setRoundOffText] = useState('0');
  const [billTotalText, setBillTotalText] = useState('0');
  const [isPrivate, setIsPrivate] = useState(false);
  const [toast, setToast] = useState<{ message: string; tone: 'green' | 'red' | 'yellow' } | null>(
    null
  );

  const catNameMap = useMemo(() => new Map(categories.map((c) => [c.id, c.name])), [categories]);
  const fallbackCatId = categories.find((c) => c.name === 'Other')?.id ?? categories[0]?.id ?? '';

  const parsedItems: BillLineItemInput[] = useMemo(
    () =>
      items.map((it) => ({
        id: it.id,
        name: it.name,
        amountPaise: parseAmountToPaise(it.amountText) ?? 0,
        categoryId: it.categoryId || fallbackCatId,
        categoryName: catNameMap.get(it.categoryId || fallbackCatId) ?? 'Other',
      })),
    [items, fallbackCatId, catNameMap]
  );

  const breakdown = useMemo(() => {
    const parseNonNeg = (s: string) => {
      const n = Number.parseFloat(s.replace(/,/g, ''));
      return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : 0;
    };
    const parseSigned = (s: string) => {
      const n = Number.parseFloat(s.replace(/,/g, ''));
      return Number.isFinite(n) ? Math.round(n * 100) : 0;
    };

    return computeBillBreakdown({
      items: parsedItems,
      taxPaise: parseNonNeg(taxText),
      taxIncludedInItems: taxIncluded,
      serviceChargePaise: parseNonNeg(serviceChargeText),
      discountPaise: parseNonNeg(discountText),
      roundOffPaise: parseSigned(roundOffText),
      billTotalPaise: parseNonNeg(billTotalText),
    });
  }, [parsedItems, taxText, taxIncluded, serviceChargeText, discountText, roundOffText, billTotalText]);

  const handleImagePicked = async (asset: ImagePicker.ImagePickerAsset) => {
    setImageUri(asset.uri);
    setUnreadableReason(null);
    setDuplicateWarning(null);
    setToast(null);

    if (!asset.base64) {
      setToast({ message: 'Could not read image data. Try another photo.', tone: 'red' });
      return;
    }
    if (asset.base64.length > 5_200_000) {
      setToast({ message: 'Image is too large. Take a closer/smaller photo.', tone: 'red' });
      return;
    }

    setScanning(true);
    try {
      const res = await scanBillImage({
        imageBase64: asset.base64,
        mimeType: asset.mimeType ?? 'image/jpeg',
      });

      if (res.error || !res.bill) {
        setToast({ message: res.error ?? 'Could not scan bill.', tone: 'yellow' });
        return;
      }

      if (!res.bill.readable) {
        setHasScanned(false);
        setUnreadableReason(res.bill.reason ?? 'The photo is blurry or not a readable bill.');
        return;
      }

      const catByName = new Map(categories.map((c) => [c.name.toLowerCase(), c.id]));
      const iso = res.bill.occurred_at ?? new Date().toISOString();
      const billTotPaise = amountNumberToPaise(res.bill.bill_total);

      setVendorName(res.bill.vendor_name ?? '');
      setOccurredAtIso(iso);
      setTaxIncluded(res.bill.tax_included_in_items);
      setTaxText(String(res.bill.tax));
      setServiceChargeText(String(res.bill.service_charge));
      setDiscountText(String(res.bill.discount));
      setRoundOffText(String(res.bill.round_off));
      setBillTotalText(String(res.bill.bill_total));
      setItems(
        res.bill.items.map((it, idx) => ({
          id: `bi-${idx}-${Date.now()}`,
          name: it.name,
          amountText: String(it.amount),
          categoryId: catByName.get(it.category_name.toLowerCase()) ?? fallbackCatId,
        }))
      );
      setHasScanned(true);

      const fp = buildBillFingerprint(iso, billTotPaise, res.bill.vendor_name);
      const [fpExists, matchingTx] = await Promise.all([
        checkDuplicateFingerprint(fp),
        Promise.resolve(findMatchingBillPayment(expenses, user?.id ?? null, iso, billTotPaise)),
      ]);
      if (fpExists || matchingTx) {
        setDuplicateWarning(
          `A matching bill or ₹${res.bill.bill_total} payment already exists for this date. Review before saving.`
        );
      }
    } finally {
      setScanning(false);
    }
  };

  const pickCamera = async () => {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      setToast({
        message: 'Camera permission denied. Use Gallery or enter the expense manually.',
        tone: 'yellow',
      });
      return;
    }
    const res = await ImagePicker.launchCameraAsync({ quality: 0.55, base64: true });
    if (!res.canceled && res.assets[0]) {
      await handleImagePicked(res.assets[0]);
    }
  };

  const pickGallery = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setToast({
        message: 'Gallery permission denied. Enter the expense manually.',
        tone: 'yellow',
      });
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({ quality: 0.55, base64: true });
    if (!res.canceled && res.assets[0]) {
      await handleImagePicked(res.assets[0]);
    }
  };

  const handleSave = async () => {
    if (breakdown.groups.length === 0 || breakdown.computedTotalPaise <= 0) {
      setToast({ message: 'Add at least one item with amount above ₹0', tone: 'red' });
      return;
    }

    setSaving(true);
    try {
      const fp = buildBillFingerprint(occurredAtIso, breakdown.billTotalPaise, vendorName);
      const res = await saveBillScan({
        batchClientId,
        receiptUri: imageUri,
        occurredAtIso,
        billTotalPaise: breakdown.billTotalPaise,
        computedTotalPaise: breakdown.computedTotalPaise,
        isPrivate,
        fingerprint: fp,
        groups: breakdown.groups.map((g) => ({
          categoryId: g.categoryId,
          amountPaise: g.amountPaise,
          note: formatBillGroupNote(
            vendorName,
            g.categoryName,
            parsedItems.filter((it) => it.categoryId === g.categoryId)
          ),
        })),
        items: parsedItems
          .filter((it) => it.amountPaise > 0)
          .map((it) => ({
            categoryId: it.categoryId,
            name: it.name,
            amountPaise: it.amountPaise,
          })),
      });

      if (res.error) {
        setToast({ message: res.error, tone: 'red' });
        return;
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
            variant="surface"
            icon={<ArrowLeft size={18} color={colors.text} strokeWidth={2.5} />}
            onPress={() => router.back()}
          />
          <Text style={[styles.title, { color: colors.text, fontFamily: fonts.bold }]}>
            Scan bill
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
            <Text style={[styles.subText, { color: colors.textMuted, fontFamily: fonts.medium }]}>
              Take a photo or choose from gallery. Mixed categories are split into one expense per
              category with the same date and time.
            </Text>
            <View style={styles.rowGap}>
              <Button
                label="Camera"
                variant="primary"
                loading={scanning}
                icon={<Camera size={18} color={colors.onAccent} strokeWidth={2.5} />}
                onPress={pickCamera}
              />
              <Button
                label="Gallery"
                variant="secondary"
                loading={scanning}
                icon={<ImageIcon size={18} color={colors.primary} strokeWidth={2.2} />}
                onPress={pickGallery}
              />
            </View>
            {imageUri ? (
              <Pressable onPress={() => setViewerOpen(true)}>
                <Image source={{ uri: imageUri }} style={styles.preview} />
              </Pressable>
            ) : null}
          </View>
        </Card>

        {unreadableReason ? (
          <Card tone="pink">
            <View style={{ gap: spacing.sm }}>
              <Text style={[styles.cardTitle, { color: colors.onAccent, fontFamily: fonts.bold }]}>
                Could not read this bill
              </Text>
              <Text style={[styles.subText, { color: colors.onAccent, fontFamily: fonts.medium }]}>
                {unreadableReason}
              </Text>
              <Button
                label="Enter manually instead"
                variant="surface"
                onPress={() => router.push('/expense/add')}
              />
            </View>
          </Card>
        ) : null}

        {duplicateWarning ? (
          <Card tone="yellow">
            <View style={styles.warnRow}>
              <AlertTriangle size={20} color={colors.onAccent} strokeWidth={2.5} />
              <Text style={[styles.warnText, { color: colors.onAccent, fontFamily: fonts.bold }]}>
                {duplicateWarning}
              </Text>
            </View>
          </Card>
        ) : null}

        {hasScanned ? (
          <>
            <Card tone="surface">
              <View style={{ gap: spacing.md }}>
                <Input
                  label="Merchant / Vendor"
                  value={vendorName}
                  onChangeText={setVendorName}
                  placeholder="e.g. DMart"
                />
                <DateTimePickerField valueIso={occurredAtIso} onChangeIso={setOccurredAtIso} />
                <Input
                  label="Bill total (₹)"
                  value={billTotalText}
                  onChangeText={setBillTotalText}
                  keyboardType="decimal-pad"
                />
                <Chip
                  label={
                    taxIncluded
                      ? 'GST included in item prices (not added again)'
                      : 'Add tax separately'
                  }
                  tone="blue"
                  selected={taxIncluded}
                  onPress={() => setTaxIncluded((p) => !p)}
                />
                {!taxIncluded ? (
                  <Input
                    label="Tax / GST (₹)"
                    value={taxText}
                    onChangeText={setTaxText}
                    keyboardType="decimal-pad"
                  />
                ) : null}
                <View style={styles.rowGap}>
                  <View style={{ flex: 1 }}>
                    <Input
                      label="Service charge"
                      value={serviceChargeText}
                      onChangeText={setServiceChargeText}
                      keyboardType="decimal-pad"
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Input
                      label="Discount"
                      value={discountText}
                      onChangeText={setDiscountText}
                      keyboardType="decimal-pad"
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Input
                      label="Round-off"
                      value={roundOffText}
                      onChangeText={setRoundOffText}
                      keyboardType="numbers-and-punctuation"
                    />
                  </View>
                </View>
              </View>
            </Card>

            <View style={{ gap: spacing.md }}>
              <View style={styles.between}>
                <Text style={[styles.sectionTitle, { color: colors.text, fontFamily: fonts.bold }]}>
                  Items ({items.length})
                </Text>
                <Button
                  label="Add item"
                  variant="secondary"
                  icon={<Plus size={16} color={colors.text} strokeWidth={2.5} />}
                  onPress={() =>
                    setItems((prev) => [
                      ...prev,
                      { id: `bi-${Date.now()}`, name: 'Item', amountText: '0', categoryId: fallbackCatId },
                    ])
                  }
                />
              </View>

              {items.map((it, idx) => (
                <Card key={it.id} tone="surface">
                  <View style={{ gap: spacing.sm }}>
                    <View style={styles.between}>
                      <Text style={[styles.subText, { color: colors.textMuted, fontFamily: fonts.bold }]}>
                        Item #{idx + 1}
                      </Text>
                      <Button
                        label="Remove"
                        variant="red"
                        icon={<Trash2 size={16} color={colors.onAccent} strokeWidth={2.5} />}
                        onPress={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                      />
                    </View>
                    <Input
                      label="Name"
                      value={it.name}
                      onChangeText={(val) =>
                        setItems((prev) => prev.map((x, i) => (i === idx ? { ...x, name: val } : x)))
                      }
                    />
                    <Input
                      label="Amount (₹)"
                      value={it.amountText}
                      onChangeText={(val) =>
                        setItems((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, amountText: val } : x))
                        )
                      }
                      keyboardType="decimal-pad"
                    />
                    <View style={styles.wrapRow}>
                      {categories.map((c) => (
                        <Chip
                          key={c.id}
                          label={c.name}
                          tone="blue"
                          selected={it.categoryId === c.id}
                          onPress={() =>
                            setItems((prev) =>
                              prev.map((x, i) => (i === idx ? { ...x, categoryId: c.id } : x))
                            )
                          }
                        />
                      ))}
                    </View>
                  </View>
                </Card>
              ))}
            </View>

            <Card tone={breakdown.isMatched ? 'green' : 'red'}>
              <Text style={[styles.cardTitle, { color: colors.onAccent, fontFamily: fonts.bold }]}>
                {breakdown.isMatched
                  ? 'Totals match'
                  : `Mismatch by ₹${paiseToAmountString(Math.abs(breakdown.diffPaise))}`}
              </Text>
              <Text style={[styles.subText, { color: colors.onAccent, fontFamily: fonts.medium }]}>
                Items: ₹{paiseToAmountString(breakdown.itemsSumPaise)} + Tax: ₹
                {paiseToAmountString(breakdown.effectiveTaxPaise)} = ₹
                {paiseToAmountString(breakdown.computedTotalPaise)} · Bill: ₹
                {paiseToAmountString(breakdown.billTotalPaise)}
              </Text>
              {!breakdown.isMatched ? (
                <Text style={[styles.subText, { color: colors.onAccent, fontFamily: fonts.bold }]}>
                  Fix the difference above, or save as flagged (excluded from totals until reviewed).
                </Text>
              ) : null}
            </Card>

            <Card tone="surface">
              <View style={{ gap: spacing.sm }}>
                <Text style={[styles.sectionTitle, { color: colors.text, fontFamily: fonts.bold }]}>
                  Expenses to create ({breakdown.groups.length})
                </Text>
                {breakdown.groups.map((g) => (
                  <View key={g.categoryId} style={styles.between}>
                    <Text style={[styles.subText, { color: colors.text, fontFamily: fonts.bold }]}>
                      {g.categoryName} ({g.itemsCount} items)
                    </Text>
                    <Amount value={g.amountPaise / 100} size="md" />
                  </View>
                ))}
                <Chip
                  label={isPrivate ? 'Private: amount only to others' : 'Family visible'}
                  tone="pink"
                  selected={isPrivate}
                  icon={
                    <Lock
                      size={15}
                      color={isPrivate ? colors.onAccent : colors.text}
                      strokeWidth={2.5}
                    />
                  }
                  onPress={() => setIsPrivate((p) => !p)}
                />
              </View>
            </Card>

            <Button
              label={
                breakdown.isMatched
                  ? `Save ${breakdown.groups.length} ${breakdown.groups.length === 1 ? 'expense' : 'expenses'}`
                  : `Save as flagged (${breakdown.groups.length})`
              }
              variant={breakdown.isMatched ? 'primary' : 'red'}
              fullWidth
              loading={saving}
              icon={<Check size={18} color={colors.onAccent} strokeWidth={2.5} />}
              onPress={handleSave}
            />
          </>
        ) : null}
      </ScrollView>
      <ImageViewerModal
        visible={viewerOpen}
        uri={imageUri}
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
  sectionTitle: { fontSize: 18 },
  cardTitle: { fontSize: 16 },
  subText: { fontSize: 14, lineHeight: 20 },
  rowGap: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  preview: { width: '100%', height: 180, borderRadius: 6, borderWidth: 2, borderColor: '#111111' },
  warnRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  warnText: { flex: 1, fontSize: 14 },
});
