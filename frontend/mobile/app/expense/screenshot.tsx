import React, { useCallback, useEffect, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { ArrowLeft, Check, Image as ImageIcon, Lock, Share2 } from 'lucide-react-native';
import { parsePaymentScreenshot } from '../../src/capture/screenshotClient';
import {
  SharedImagePayload,
  clearSharedTempFile,
  consumeActiveSharedPayload,
  fallbackImageFingerprint,
} from '../../src/capture/shareBridge';
import {
  Button,
  Card,
  Chip,
  DateTimePickerField,
  ImageViewerModal,
  Input,
  Toast,
} from '../../src/components';
import { useExpenses } from '../../src/expenses/ExpensesProvider';
import {
  formatIstDateTime,
  generateClientUuid,
  parseAmountToPaise,
} from '../../src/expenses/money';
import { useTheme } from '../../src/theme/ThemeProvider';

export default function ScreenshotReviewScreen() {
  const router = useRouter();
  const { theme } = useTheme();
  const { colors, fonts, spacing } = theme;
  const { categories, saveScreenshotCapture, splitTransaction } = useExpenses();

  const [clientId] = useState(() => generateClientUuid());
  const [imageUri, setImageUri] = useState<string | null>(null);
  const [tempUriToClean, setTempUriToClean] = useState<string | null>(null);
  const [imageHash, setImageHash] = useState<string | null>(null);
  const [viewerOpen, setViewerOpen] = useState(false);

  const [scanning, setScanning] = useState(false);
  const [saving, setSaving] = useState(false);
  const [rejectionReason, setRejectionReason] = useState<string | null>(null);
  const [duplicateMsg, setDuplicateMsg] = useState<string | null>(null);
  const [mergePrompt, setMergePrompt] = useState<{
    candidateId: string;
    candidateNote: string | null;
    candidateOccurredAt: string | null;
  } | null>(null);
  const [mergedUndoInfo, setMergedUndoInfo] = useState<{
    keepId: string;
    captureId: string;
  } | null>(null);

  const [hasParsed, setHasParsed] = useState(false);
  const [amountText, setAmountText] = useState('');
  const [payee, setPayee] = useState('');
  const [occurredAtIso, setOccurredAtIso] = useState<string | null>(null);
  const [referenceNo, setReferenceNo] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('UPI');
  const [categoryId, setCategoryId] = useState('');
  const [isPrivate, setIsPrivate] = useState(false);
  const [toast, setToast] = useState<{ message: string; tone: 'green' | 'red' | 'yellow' } | null>(
    null
  );

  const fallbackCatId = categories.find((c) => c.name === 'Other')?.id ?? categories[0]?.id ?? '';

  const processImage = useCallback(
    async (payload: SharedImagePayload) => {
      if (payload.error) {
        setToast({ message: payload.error, tone: 'red' });
        return;
      }
      if (!payload.base64) return;

      setImageUri(payload.uri ?? null);
      if (payload.uri) setTempUriToClean(payload.uri);
      setImageHash(payload.imageHash ?? fallbackImageFingerprint(payload.base64));
      setRejectionReason(null);
      setDuplicateMsg(null);
      setMergePrompt(null);
      setHasParsed(false);

      setScanning(true);
      try {
        const res = await parsePaymentScreenshot({
          imageBase64: payload.base64,
          mimeType: payload.mimeType ?? 'image/jpeg',
        });

        if (res.error || !res.screenshot) {
          setToast({ message: res.error ?? 'Could not scan screenshot.', tone: 'yellow' });
          return;
        }

        if (!res.screenshot.accepted) {
          setRejectionReason(
            res.screenshot.rejection_reason ?? 'Not a completed payment screenshot.'
          );
          return;
        }

        const catByName = new Map(categories.map((c) => [c.name.toLowerCase(), c.id]));
        setAmountText(res.screenshot.amount ? String(res.screenshot.amount) : '');
        setPayee(res.screenshot.payee ?? '');
        setOccurredAtIso(res.screenshot.occurred_at);
        setReferenceNo(res.screenshot.reference_no ?? '');
        setPaymentMethod(res.screenshot.payment_method ?? 'UPI');
        setCategoryId(
          catByName.get(res.screenshot.category_name.toLowerCase()) ?? fallbackCatId
        );
        setHasParsed(true);
      } finally {
        setScanning(false);
      }
    },
    [categories, fallbackCatId]
  );

  useEffect(() => {
    const payload = consumeActiveSharedPayload();
    if (!payload) return;
    const t = setTimeout(() => {
      void processImage(payload);
    }, 0);
    return () => clearTimeout(t);
  }, [processImage]);

  useEffect(() => {
    return () => {
      if (tempUriToClean) {
        clearSharedTempFile(tempUriToClean);
      }
    };
  }, [tempUriToClean]);

  const pickGallery = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setToast({ message: 'Gallery permission denied.', tone: 'yellow' });
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({ quality: 0.55, base64: true });
    if (!res.canceled && res.assets[0]?.base64) {
      await processImage({
        uri: res.assets[0].uri,
        base64: res.assets[0].base64,
        mimeType: res.assets[0].mimeType ?? 'image/jpeg',
      });
    }
  };

  const handleSave = async (resolution: 'auto' | 'merge' | 'keep_both' = 'auto') => {
    const paise = parseAmountToPaise(amountText);
    if (!paise) {
      setToast({ message: 'Amount is required above ₹0 (never guessed)', tone: 'red' });
      return;
    }
    if (!occurredAtIso) {
      setToast({ message: 'Pick the payment date and time (never guessed)', tone: 'red' });
      return;
    }

    setSaving(true);
    try {
      const res = await saveScreenshotCapture({
        clientId,
        amountPaise: paise,
        categoryId: categoryId || fallbackCatId,
        occurredAtIso,
        payee,
        paymentMethod,
        referenceNo: referenceNo.trim() || null,
        imageHash,
        isPrivate,
        resolution,
        mergeTargetId: resolution === 'merge' ? mergePrompt?.candidateId ?? null : null,
      });

      if (res.error) {
        setToast({ message: res.error, tone: 'red' });
        return;
      }

      if (res.outcome === 'duplicate' || res.outcome === 'duplicate_image') {
        setDuplicateMsg(
          res.outcome === 'duplicate_image'
            ? 'Same screenshot already recorded — skipped to prevent double counting.'
            : 'Payment with this reference number already exists — skipped to prevent double counting.'
        );
        return;
      }

      if (res.outcome === 'needs_choice' && res.candidateId) {
        setMergePrompt({
          candidateId: res.candidateId,
          candidateNote: res.candidateNote ?? null,
          candidateOccurredAt: res.candidateOccurredAt ?? null,
        });
        return;
      }

      if (res.outcome === 'merged' && res.transactionId && res.captureId) {
        setMergePrompt(null);
        setMergedUndoInfo({ keepId: res.transactionId, captureId: res.captureId });
        setToast({ message: 'Merged with existing payment', tone: 'green' });
        return;
      }

      if (tempUriToClean) clearSharedTempFile(tempUriToClean);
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
            Share screenshot
          </Text>
        </View>

        {toast ? (
          <Toast
            visible
            message={toast.message}
            tone={toast.tone}
            actionLabel={mergedUndoInfo ? 'Undo' : undefined}
            onAction={
              mergedUndoInfo
                ? async () => {
                    await splitTransaction(mergedUndoInfo.keepId, mergedUndoInfo.captureId);
                    setMergedUndoInfo(null);
                    setToast(null);
                    router.back();
                  }
                : undefined
            }
            onDismiss={() => setToast(null)}
          />
        ) : null}

        <Card tone="surface">
          <View style={{ gap: spacing.md }}>
            <View style={styles.rowGap}>
              <Share2 size={20} color={colors.text} strokeWidth={2.5} />
              <Text style={[styles.subText, { color: colors.text, fontFamily: fonts.bold, flex: 1 }]}>
                In GPay, PhonePe, or Paytm, tap Share → XpenZa, or pick a screenshot below.
              </Text>
            </View>
            <Button
              label="Pick screenshot from gallery"
              variant="pink"
              loading={scanning}
              icon={<ImageIcon size={18} color={colors.onAccent} strokeWidth={2.5} />}
              onPress={pickGallery}
            />
            {imageUri ? (
              <Pressable onPress={() => setViewerOpen(true)}>
                <Image source={{ uri: imageUri }} style={styles.preview} />
              </Pressable>
            ) : null}
          </View>
        </Card>

        {rejectionReason ? (
          <Card tone="red">
            <View style={{ gap: spacing.sm }}>
              <Text style={[styles.cardTitle, { color: colors.onAccent, fontFamily: fonts.bold }]}>
                Not recorded as expense
              </Text>
              <Text style={[styles.subText, { color: colors.onAccent, fontFamily: fonts.medium }]}>
                {rejectionReason}
              </Text>
            </View>
          </Card>
        ) : null}

        {duplicateMsg ? (
          <Card tone="yellow">
            <Text style={[styles.cardTitle, { color: colors.onAccent, fontFamily: fonts.bold }]}>
              {duplicateMsg}
            </Text>
          </Card>
        ) : null}

        {mergePrompt ? (
          <Card tone="blue">
            <View style={{ gap: spacing.sm }}>
              <Text style={[styles.cardTitle, { color: colors.onAccent, fontFamily: fonts.bold }]}>
                Possible duplicate within 10 minutes
              </Text>
              <Text style={[styles.subText, { color: colors.onAccent, fontFamily: fonts.medium }]}>
                Existing: {mergePrompt.candidateNote || 'Expense'}{' '}
                {mergePrompt.candidateOccurredAt
                  ? `(${formatIstDateTime(mergePrompt.candidateOccurredAt)})`
                  : ''}
              </Text>
              <View style={styles.rowGap}>
                <Button
                  label="Merge with existing"
                  variant="primary"
                  loading={saving}
                  onPress={() => void handleSave('merge')}
                />
                <Button
                  label="Keep both"
                  variant="surface"
                  loading={saving}
                  onPress={() => void handleSave('keep_both')}
                />
              </View>
            </View>
          </Card>
        ) : null}

        {hasParsed && !rejectionReason && !duplicateMsg ? (
          <Card tone="surface">
            <View style={{ gap: spacing.md }}>
              <Input
                label="Amount (₹)"
                value={amountText}
                onChangeText={setAmountText}
                keyboardType="decimal-pad"
                error={!parseAmountToPaise(amountText) ? 'Enter amount above ₹0' : undefined}
              />
              <Input label="Payee" value={payee} onChangeText={setPayee} />
              <DateTimePickerField
                valueIso={occurredAtIso ?? new Date().toISOString()}
                onChangeIso={setOccurredAtIso}
              />
              {!occurredAtIso ? (
                <Text style={[styles.errText, { color: colors.red, fontFamily: fonts.bold }]}>
                  Date was not detected on screenshot — please confirm date &amp; time above.
                </Text>
              ) : null}
              <Input
                label="Reference / UTR (optional)"
                value={referenceNo}
                onChangeText={setReferenceNo}
              />
              <View style={styles.wrapRow}>
                {categories.map((c) => (
                  <Chip
                    key={c.id}
                    label={c.name}
                    tone="blue"
                    selected={(categoryId || fallbackCatId) === c.id}
                    onPress={() => setCategoryId(c.id)}
                  />
                ))}
              </View>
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
              <Button
                label="Save screenshot expense"
                variant="primary"
                fullWidth
                loading={saving}
                icon={<Check size={18} color={colors.onAccent} strokeWidth={2.5} />}
                onPress={() => void handleSave('auto')}
              />
            </View>
          </Card>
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
  cardTitle: { fontSize: 16 },
  subText: { fontSize: 14, lineHeight: 20 },
  errText: { fontSize: 13 },
  rowGap: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  preview: { width: '100%', height: 180, borderRadius: 6, borderWidth: 2, borderColor: '#111111' },
});
