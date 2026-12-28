import React, { useMemo, useState } from 'react';
import {
  Image,
  Modal,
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
  Check,
  ChevronRight,
  Delete,
  FileText,
  Image as ImageIcon,
  Lock,
  Split,
  Tag,
  User,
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
  calculateEqualSplit,
  formatIndianCurrency,
  ShareAllocation,
  validateCustomSplit,
} from '../../src/expenses/financialEngine';
import {
  generateClientUuid,
  paiseToAmountString,
  parseAmountToPaise,
} from '../../src/expenses/money';
import { useFamily } from '../../src/family/FamilyProvider';
import { useTheme } from '../../src/theme/ThemeProvider';

type EntryMode = 'expense' | 'split' | 'private';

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
  const { family, members } = useFamily();
  const { categories, templates, addExpense, saveQuickTemplate } = useExpenses();

  const [entryMode, setEntryMode] = useState<EntryMode>(
    initialModeParam === 'split' ? 'split' : initialModeParam === 'private' ? 'private' : 'expense'
  );
  const [showDetails, setShowDetails] = useState(false);
  const [catSheetOpen, setCatSheetOpen] = useState(false);
  const [payerSheetOpen, setPayerSheetOpen] = useState(false);
  const [importSheetOpen, setImportSheetOpen] = useState(false);
  const [splitModalOpen, setSplitModalOpen] = useState(false);

  const [clientId] = useState(() => generateClientUuid());
  const [amountText, setAmountText] = useState('');
  const [categoryId, setCategoryId] = useState<string>('');
  const [occurredAtIso, setOccurredAtIso] = useState(() => new Date().toISOString());
  const [paymentMethod, setPaymentMethod] = useState<string>('UPI');
  const [note, setNote] = useState('');
  const [receiptUri, setReceiptUri] = useState<string | null>(null);
  const [viewerOpen, setViewerOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<{ message: string; tone: 'green' | 'red' | 'yellow' } | null>(
    null
  );

  // Split state
  const [payerId, setPayerId] = useState<string>(() => user?.id ?? '');
  const [splitMethod, setSplitMethod] = useState<'equal' | 'custom'>('equal');
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>(() =>
    members.map((m) => m.user_id)
  );
  const [customShareInputs, setCustomShareInputs] = useState<Record<string, string>>({});
  const [confirmedShares, setConfirmedShares] = useState<ShareAllocation[] | null>(null);

  const activeMembers = useMemo(() => {
    if (members.length > 0) return members;
    if (!user) return [];
    return [
      {
        family_id: family?.id ?? '',
        user_id: user.id,
        role: 'primary_head' as const,
        joined_at: '',
        profile_name: profile?.name ?? 'You',
      },
    ];
  }, [members, user, family?.id, profile?.name]);

  const effectivePayerId = useMemo(() => {
    if (payerId && activeMembers.some((m) => m.user_id === payerId)) return payerId;
    return user?.id ?? activeMembers[0]?.user_id ?? '';
  }, [payerId, activeMembers, user?.id]);

  const effectivePayerName = useMemo(() => {
    if (effectivePayerId === user?.id) return 'You';
    return activeMembers.find((m) => m.user_id === effectivePayerId)?.profile_name ?? 'Member';
  }, [effectivePayerId, user?.id, activeMembers]);

  const effectiveSelectedIds = useMemo(() => {
    const valid = selectedMemberIds.filter((id) => activeMembers.some((m) => m.user_id === id));
    if (valid.length >= 2) return valid;
    return activeMembers.map((m) => m.user_id);
  }, [selectedMemberIds, activeMembers]);

  const effectiveCategory = useMemo(
    () => categories.find((c) => c.id === categoryId) ?? categories[0] ?? null,
    [categoryId, categories]
  );
  const effectiveCategoryId = effectiveCategory?.id ?? '';

  const amountPaise = useMemo(() => parseAmountToPaise(amountText) ?? 0, [amountText]);

  const equalPreviewShares = useMemo(() => {
    if (amountPaise <= 0 || effectiveSelectedIds.length < 2) return [];
    return calculateEqualSplit(amountPaise, effectiveSelectedIds);
  }, [amountPaise, effectiveSelectedIds]);

  const customPreviewValidation = useMemo(() => {
    const allocs: ShareAllocation[] = effectiveSelectedIds.map((uid) => ({
      userId: uid,
      sharePaise: parseAmountToPaise(customShareInputs[uid] ?? '') ?? 0,
    }));
    return {
      allocs,
      ...validateCustomSplit(amountPaise, allocs),
    };
  }, [amountPaise, effectiveSelectedIds, customShareInputs]);

  const handleKeyPress = (key: string) => {
    if (key === 'back') {
      setAmountText((prev) => prev.slice(0, -1));
      setConfirmedShares(null);
      return;
    }
    setConfirmedShares(null);
    setAmountText((prev) => {
      if (key === '.') {
        if (prev.includes('.')) return prev;
        return prev.length === 0 ? '0.' : `${prev}.`;
      }
      const dotIdx = prev.indexOf('.');
      if (dotIdx !== -1 && prev.length - dotIdx > 2) return prev;
      if (prev === '0' && key !== '.') return key;
      if (prev.length >= 9) return prev;
      return `${prev}${key}`;
    });
  };

  const handlePickReceipt = async (source: 'camera' | 'gallery') => {
    try {
      const perm =
        source === 'camera'
          ? await ImagePicker.requestCameraPermissionsAsync()
          : await ImagePicker.requestMediaLibraryPermissionsAsync();

      if (!perm.granted) {
        setToast({
          message: `${source === 'camera' ? 'Camera' : 'Gallery'} permission denied. You can still save the expense without a photo.`,
          tone: 'yellow',
        });
        return;
      }

      const result =
        source === 'camera'
          ? await ImagePicker.launchCameraAsync({ quality: 0.7, mediaTypes: ['images'] })
          : await ImagePicker.launchImageLibraryAsync({ quality: 0.7, mediaTypes: ['images'] });

      if (!result.canceled && result.assets[0]?.uri) {
        setReceiptUri(result.assets[0].uri);
      }
    } catch {
      setToast({
        message: 'Could not open image picker. Expense can still be saved.',
        tone: 'yellow',
      });
    }
  };

  const handleSave = async (overrideShares?: ShareAllocation[]) => {
    if (saving) return;
    if (amountPaise <= 0) {
      setToast({ message: 'Enter a valid amount', tone: 'red' });
      return;
    }
    if (!effectiveCategoryId) {
      setToast({ message: 'Select a category', tone: 'red' });
      return;
    }

    if (entryMode === 'split') {
      if (activeMembers.length < 2) {
        setToast({ message: 'Invite at least one family member to split expenses', tone: 'yellow' });
        return;
      }
      const sharesToSave =
        overrideShares ??
        confirmedShares ??
        (splitMethod === 'equal' ? equalPreviewShares : customPreviewValidation.allocs);

      const check = validateCustomSplit(amountPaise, sharesToSave);
      if (!check.valid || sharesToSave.length < 2) {
        setSplitModalOpen(true);
        return;
      }

      setSaving(true);
      try {
        const res = await addExpense({
          clientId,
          amountPaise,
          categoryId: effectiveCategoryId,
          occurredAtIso,
          paymentMethod,
          note: note.trim() || undefined,
          isPrivate: false,
          receiptUri,
          payerId: effectivePayerId,
          splitMethod,
          shares: sharesToSave,
        });
        if (res.error) {
          setToast({ message: res.error, tone: 'red' });
          return;
        }
        if (res.receiptWarning) {
          setToast({ message: res.receiptWarning, tone: 'yellow' });
          setTimeout(() => router.back(), 900);
        } else {
          router.back();
        }
      } finally {
        setSaving(false);
      }
      return;
    }

    setSaving(true);
    try {
      const res = await addExpense({
        clientId,
        amountPaise,
        categoryId: effectiveCategoryId,
        occurredAtIso,
        paymentMethod,
        note: note.trim() || undefined,
        isPrivate: entryMode === 'private',
        receiptUri,
      });
      if (res.error) {
        setToast({ message: res.error, tone: 'red' });
        return;
      }
      if (res.receiptWarning) {
        setToast({ message: res.receiptWarning, tone: 'yellow' });
        setTimeout(() => router.back(), 900);
      } else {
        router.back();
      }
    } finally {
      setSaving(false);
    }
  };

  const handleOpenSplitEditor = () => {
    if (amountPaise <= 0) {
      setToast({ message: 'Enter an amount first', tone: 'yellow' });
      return;
    }
    if (activeMembers.length < 2) {
      setToast({ message: 'Invite at least one family member to split expenses', tone: 'yellow' });
      return;
    }
    if (Object.keys(customShareInputs).length === 0 && equalPreviewShares.length > 0) {
      const next: Record<string, string> = {};
      for (const s of equalPreviewShares) {
        next[s.userId] = paiseToAmountString(s.sharePaise);
      }
      setCustomShareInputs(next);
    }
    setSplitModalOpen(true);
  };

  const handleToggleParticipant = (uid: string) => {
    setSelectedMemberIds((prev) => {
      const exists = prev.includes(uid);
      if (exists) {
        if (prev.length <= 2) {
          setToast({ message: 'Select at least 2 members to split', tone: 'yellow' });
          return prev;
        }
        return prev.filter((id) => id !== uid);
      }
      return [...prev, uid];
    });
  };

  const handleApplyTemplate = (tplId: string) => {
    const tpl = templates.find((t) => t.id === tplId);
    if (!tpl) return;
    setAmountText(String(Number(tpl.amount)));
    setCategoryId(tpl.category_id ?? '');
    setToast({ message: `Applied "${tpl.label}"`, tone: 'green' });
  };

  const handleSaveTemplate = async () => {
    const paise = parseAmountToPaise(amountText);
    if (!paise || paise <= 0 || !effectiveCategoryId) {
      setToast({ message: 'Enter amount & category first', tone: 'red' });
      return;
    }
    const label = note.trim() || effectiveCategory?.name || 'Quick expense';
    const res = await saveQuickTemplate(label, paise, effectiveCategoryId);
    if (res.error) setToast({ message: res.error, tone: 'red' });
    else setToast({ message: `Saved template "${label}"`, tone: 'green' });
  };

  const handleImportSelect = (action: CaptureAction) => {
    setImportSheetOpen(false);
    if (action === 'text') router.push('/expense/text');
    else if (action === 'bill') router.push('/expense/bill');
    else if (action === 'sms') router.push('/expense/sms');
    else if (action === 'statement') router.push('/expense/statement');
    else if (action === 'screenshot') router.push('/expense/screenshot');
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
      <View style={[styles.topBar, { paddingHorizontal: spacing.lg, paddingVertical: spacing.sm }]}>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.back()}
          style={[styles.topActionBtn, { minHeight: theme.touchTarget.minSize }]}
        >
          <Text style={[styles.topActionText, { color: colors.textMuted, fontFamily: fonts.semibold }]}>
            Cancel
          </Text>
        </Pressable>

        <Text style={[styles.screenTitle, { color: colors.text, fontFamily: fonts.bold }]}>
          Add expense
        </Text>

        <Pressable
          accessibilityRole="button"
          onPress={() => setImportSheetOpen(true)}
          style={[styles.topActionBtn, { minHeight: theme.touchTarget.minSize }]}
        >
          <Text style={[styles.topActionText, { color: colors.primary, fontFamily: fonts.bold }]}>
            Scan
          </Text>
        </Pressable>
      </View>

      {toast ? (
        <View style={{ paddingHorizontal: spacing.lg }}>
          <Toast
            visible
            message={toast.message}
            tone={toast.tone}
            onDismiss={() => setToast(null)}
          />
        </View>
      ) : null}

      <ScrollView
        contentContainerStyle={[
          styles.scroll,
          { paddingHorizontal: spacing.lg, paddingBottom: spacing.lg },
        ]}
        keyboardShouldPersistTaps="handled"
      >
        {/* Expense | Split | Private Segmented Control */}
        <View
          style={[
            styles.segmentWrap,
            { backgroundColor: colors.surfaceAlt, borderRadius: radii.md, padding: 3 },
          ]}
        >
          {(
            [
              { key: 'expense', label: 'Expense' },
              { key: 'split', label: 'Split' },
              { key: 'private', label: 'Private' },
            ] as const
          ).map((seg) => {
            const active = entryMode === seg.key;
            return (
              <Pressable
                key={seg.key}
                testID={`add-mode-${seg.key}`}
                onPress={() => {
                  setEntryMode(seg.key);
                  setConfirmedShares(null);
                }}
                style={[
                  styles.segmentBtn,
                  {
                    backgroundColor: active ? colors.surface : 'transparent',
                    borderRadius: radii.sm,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.segmentText,
                    {
                      color: active ? colors.text : colors.textMuted,
                      fontFamily: active ? fonts.bold : fonts.medium,
                    },
                  ]}
                >
                  {seg.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* Hero Amount Display */}
        <View style={styles.amountHero}>
          <Text style={[styles.currencySign, { color: colors.textMuted, fontFamily: fonts.bold }]}>
            ₹
          </Text>
          <Text
            adjustsFontSizeToFit
            numberOfLines={1}
            style={[
              styles.amountDisplay,
              {
                color: amountText ? colors.text : colors.textMuted,
                fontFamily: fonts.bold,
              },
            ]}
          >
            {amountText || '0'}
          </Text>
        </View>

        {entryMode === 'private' ? (
          <View style={[styles.privateNotice, { backgroundColor: colors.surfaceAlt, borderRadius: radii.md }]}>
            <Lock size={14} color={colors.textMuted} />
            <Text style={[styles.privateNoticeText, { color: colors.textMuted, fontFamily: fonts.medium }]}>
              Only the amount is visible to other family members.
            </Text>
          </View>
        ) : null}

        {/* Compact Option Rows */}
        <Card tone="surface">
          <Pressable
            onPress={() => setCatSheetOpen(true)}
            style={styles.compactRow}
          >
            <View style={styles.compactLeft}>
              {effectiveCategory ? (
                <CategoryIconBadge categoryName={effectiveCategory.name} size={28} />
              ) : (
                <Tag size={18} color={colors.primary} />
              )}
              <Text style={[styles.compactLabel, { color: colors.textMuted, fontFamily: fonts.medium }]}>
                Category
              </Text>
            </View>
            <View style={styles.compactRight}>
              <Text style={[styles.compactValue, { color: colors.text, fontFamily: fonts.semibold }]}>
                {effectiveCategory?.name ?? 'Choose'}
              </Text>
              <ChevronRight size={18} color={colors.textMuted} />
            </View>
          </Pressable>

          {entryMode === 'split' ? (
            <Pressable
              onPress={() => setPayerSheetOpen(true)}
              style={[styles.compactRow, { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border }]}
            >
              <View style={styles.compactLeft}>
                <User size={18} color={colors.primary} />
                <Text style={[styles.compactLabel, { color: colors.textMuted, fontFamily: fonts.medium }]}>
                  Paid by
                </Text>
              </View>
              <View style={styles.compactRight}>
                <Text style={[styles.compactValue, { color: colors.text, fontFamily: fonts.semibold }]}>
                  {effectivePayerName}
                </Text>
                <ChevronRight size={18} color={colors.textMuted} />
              </View>
            </Pressable>
          ) : null}

          {entryMode === 'split' ? (
            <Pressable
              onPress={handleOpenSplitEditor}
              style={[styles.compactRow, { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border }]}
            >
              <View style={styles.compactLeft}>
                <Split size={18} color={colors.primary} />
                <Text style={[styles.compactLabel, { color: colors.textMuted, fontFamily: fonts.medium }]}>
                  Split among
                </Text>
              </View>
              <View style={styles.compactRight}>
                <Text style={[styles.compactValue, { color: colors.primary, fontFamily: fonts.bold }]}>
                  {confirmedShares
                    ? `${confirmedShares.length} members (${splitMethod === 'equal' ? 'Equal' : 'Custom'})`
                    : `${effectiveSelectedIds.length} members · ${splitMethod === 'equal' ? 'Equal' : 'Custom'}`}
                </Text>
                <ChevronRight size={18} color={colors.textMuted} />
              </View>
            </Pressable>
          ) : null}

          <Pressable
            onPress={() => setShowDetails((v) => !v)}
            style={[styles.compactRow, { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border }]}
          >
            <View style={styles.compactLeft}>
              <FileText size={18} color={colors.textMuted} />
              <Text style={[styles.compactLabel, { color: colors.textMuted, fontFamily: fonts.medium }]}>
                Details
              </Text>
            </View>
            <View style={styles.compactRight}>
              <Text style={[styles.compactValue, { color: colors.text, fontFamily: fonts.medium }]} numberOfLines={1}>
                {paymentMethod}
                {note ? ` · ${note}` : ''}
                {receiptUri ? ' · Receipt' : ''}
              </Text>
              <ChevronRight size={18} color={colors.textMuted} />
            </View>
          </Pressable>
        </Card>

        {/* Expandable Details */}
        {showDetails ? (
          <Card tone="surface">
            <View style={{ gap: spacing.md }}>
              <View style={{ gap: spacing.xs }}>
                <Text style={[styles.fieldLabel, { color: colors.textMuted, fontFamily: fonts.bold }]}>
                  PAYMENT METHOD
                </Text>
                <View style={styles.chipRow}>
                  {PAYMENT_TAGS.map((pm) => (
                    <Chip
                      key={pm}
                      label={pm}
                      selected={paymentMethod === pm}
                      onPress={() => setPaymentMethod(pm)}
                    />
                  ))}
                </View>
              </View>

              <Input
                label="Note"
                placeholder="e.g. Milk and bread, Dinner, Petrol"
                value={note}
                onChangeText={setNote}
              />

              <DateTimePickerField
                label="Date & time (IST)"
                valueIso={occurredAtIso}
                onChangeIso={setOccurredAtIso}
              />

              <View style={{ gap: spacing.xs }}>
                <Text style={[styles.fieldLabel, { color: colors.textMuted, fontFamily: fonts.bold }]}>
                  RECEIPT PHOTO
                </Text>
                <View style={styles.receiptRow}>
                  <Button
                    label="Camera"
                    variant="surface"
                    icon={<Camera size={16} color={colors.text} />}
                    onPress={() => void handlePickReceipt('camera')}
                    style={{ flex: 1 }}
                  />
                  <Button
                    label="Gallery"
                    variant="surface"
                    icon={<ImageIcon size={16} color={colors.text} />}
                    onPress={() => void handlePickReceipt('gallery')}
                    style={{ flex: 1 }}
                  />
                </View>
                {receiptUri ? (
                  <Pressable onPress={() => setViewerOpen(true)}>
                    <Image source={{ uri: receiptUri }} style={[styles.receiptThumb, { borderRadius: radii.md }]} />
                  </Pressable>
                ) : null}
              </View>

              {templates.length > 0 ? (
                <View style={{ gap: spacing.xs }}>
                  <Text style={[styles.fieldLabel, { color: colors.textMuted, fontFamily: fonts.bold }]}>
                    QUICK TEMPLATES
                  </Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
                    {templates.map((t) => (
                      <Chip
                        key={t.id}
                        label={`${t.label} ₹${Number(t.amount).toFixed(0)}`}
                        icon={<Zap size={13} color={colors.primary} />}
                        onPress={() => handleApplyTemplate(t.id)}
                      />
                    ))}
                  </ScrollView>
                </View>
              ) : null}

              <Button
                label="Save as quick template"
                variant="secondary"
                icon={<BookmarkPlus size={16} color={colors.primary} />}
                onPress={() => void handleSaveTemplate()}
              />
            </View>
          </Card>
        ) : null}

        {/* Numeric Keypad */}
        <View style={styles.keypad}>
          {KEYPAD_ROWS.map((row, rIdx) => (
            <View key={rIdx} style={styles.keypadRow}>
              {row.map((key) => (
                <Pressable
                  key={key}
                  accessibilityRole="button"
                  accessibilityLabel={key === 'back' ? 'Backspace' : key}
                  onPress={() => handleKeyPress(key)}
                  style={({ pressed }) => [
                    styles.keypadKey,
                    {
                      backgroundColor: pressed ? colors.surfaceAlt : colors.surface,
                      borderRadius: radii.md,
                      borderWidth: theme.borders.thin,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  {key === 'back' ? (
                    <Delete size={22} color={colors.text} />
                  ) : (
                    <Text style={[styles.keypadText, { color: colors.text, fontFamily: fonts.semibold }]}>
                      {key}
                    </Text>
                  )}
                </Pressable>
              ))}
            </View>
          ))}
        </View>

        {entryMode === 'split' && !confirmedShares ? (
          <Button
            label="Choose shares"
            variant="primary"
            fullWidth
            onPress={handleOpenSplitEditor}
            disabled={amountPaise <= 0}
          />
        ) : (
          <Button
            label={
              saving
                ? 'Saving…'
                : entryMode === 'split'
                  ? 'Save split expense'
                  : entryMode === 'private'
                    ? 'Save private expense'
                    : 'Save expense'
            }
            variant="primary"
            fullWidth
            loading={saving}
            disabled={saving}
            onPress={() => void handleSave()}
          />
        )}
      </ScrollView>

      {/* Category BottomSheet */}
      <BottomSheet
        visible={catSheetOpen}
        onClose={() => setCatSheetOpen(false)}
        title="Choose category"
      >
        <ScrollView style={{ maxHeight: 360 }}>
          <View style={styles.catGrid}>
            {categories.map((cat) => {
              const selected = cat.id === effectiveCategoryId;
              return (
                <Pressable
                  key={cat.id}
                  onPress={() => {
                    setCategoryId(cat.id);
                    setCatSheetOpen(false);
                  }}
                  style={[
                    styles.catSheetItem,
                    {
                      backgroundColor: selected ? colors.softPrimary : colors.surfaceAlt,
                      borderColor: selected ? colors.primary : colors.border,
                      borderWidth: theme.borders.thin,
                      borderRadius: radii.md,
                    },
                  ]}
                >
                  <CategoryIconBadge categoryName={cat.name} size={28} />
                  <Text
                    style={[
                      styles.catSheetLabel,
                      {
                        color: selected ? colors.primary : colors.text,
                        fontFamily: selected ? fonts.bold : fonts.medium,
                      },
                    ]}
                    numberOfLines={1}
                  >
                    {cat.name}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </ScrollView>
      </BottomSheet>

      {/* Paid By BottomSheet */}
      <BottomSheet
        visible={payerSheetOpen}
        onClose={() => setPayerSheetOpen(false)}
        title="Who paid for this?"
      >
        <View style={{ gap: spacing.sm }}>
          {activeMembers.map((m) => {
            const selected = m.user_id === effectivePayerId;
            return (
              <Pressable
                key={m.user_id}
                onPress={() => {
                  setPayerId(m.user_id);
                  setPayerSheetOpen(false);
                }}
                style={[
                  styles.payerRow,
                  {
                    backgroundColor: selected ? colors.softPrimary : colors.surfaceAlt,
                    borderRadius: radii.md,
                    borderWidth: theme.borders.thin,
                    borderColor: selected ? colors.primary : colors.border,
                  },
                ]}
              >
                <View style={[styles.initialCircle, { backgroundColor: colors.primary }]}>
                  <Text style={[styles.initialText, { fontFamily: fonts.bold }]}>
                    {m.profile_name.charAt(0).toUpperCase()}
                  </Text>
                </View>
                <Text style={[styles.payerName, { color: colors.text, fontFamily: fonts.semibold, flex: 1 }]}>
                  {m.user_id === user?.id ? `${m.profile_name} (You)` : m.profile_name}
                </Text>
                {selected ? <Check size={18} color={colors.primary} /> : null}
              </Pressable>
            );
          })}
        </View>
      </BottomSheet>

      {/* Interactive Split Expense Modal */}
      <Modal
        visible={splitModalOpen}
        animationType="slide"
        onRequestClose={() => setSplitModalOpen(false)}
      >
        <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
          <View style={[styles.topBar, { paddingHorizontal: spacing.lg, paddingVertical: spacing.sm }]}>
            <Pressable onPress={() => setSplitModalOpen(false)} style={styles.topActionBtn}>
              <Text style={[styles.topActionText, { color: colors.textMuted, fontFamily: fonts.semibold }]}>
                Back
              </Text>
            </Pressable>
            <Text style={[styles.screenTitle, { color: colors.text, fontFamily: fonts.bold }]}>
              Split {formatIndianCurrency(amountPaise)}
            </Text>
            <View style={{ width: 50 }} />
          </View>

          <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.lg }}>
            {/* Equal | Custom Toggle */}
            <View
              style={[
                styles.segmentWrap,
                { backgroundColor: colors.surfaceAlt, borderRadius: radii.md, padding: 3 },
              ]}
            >
              <Pressable
                onPress={() => setSplitMethod('equal')}
                style={[
                  styles.segmentBtn,
                  {
                    backgroundColor: splitMethod === 'equal' ? colors.surface : 'transparent',
                    borderRadius: radii.sm,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.segmentText,
                    {
                      color: splitMethod === 'equal' ? colors.text : colors.textMuted,
                      fontFamily: splitMethod === 'equal' ? fonts.bold : fonts.medium,
                    },
                  ]}
                >
                  Equal split
                </Text>
              </Pressable>
              <Pressable
                onPress={() => setSplitMethod('custom')}
                style={[
                  styles.segmentBtn,
                  {
                    backgroundColor: splitMethod === 'custom' ? colors.surface : 'transparent',
                    borderRadius: radii.sm,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.segmentText,
                    {
                      color: splitMethod === 'custom' ? colors.text : colors.textMuted,
                      fontFamily: splitMethod === 'custom' ? fonts.bold : fonts.medium,
                    },
                  ]}
                >
                  Custom amounts
                </Text>
              </Pressable>
            </View>

            <Card tone="surface">
              <View style={{ gap: spacing.md }}>
                {activeMembers.map((m) => {
                  const isIncluded = effectiveSelectedIds.includes(m.user_id);
                  const equalShare =
                    equalPreviewShares.find((s) => s.userId === m.user_id)?.sharePaise ?? 0;

                  return (
                    <View key={m.user_id} style={styles.splitMemberRow}>
                      <Pressable
                        onPress={() => handleToggleParticipant(m.user_id)}
                        style={styles.splitMemberLeft}
                      >
                        <View
                          style={[
                            styles.checkbox,
                            {
                              backgroundColor: isIncluded ? colors.primary : 'transparent',
                              borderColor: isIncluded ? colors.primary : colors.border,
                            },
                          ]}
                        >
                          {isIncluded ? <Check size={14} color="#FFFFFF" /> : null}
                        </View>
                        <View style={[styles.initialCircle, { backgroundColor: colors.softPrimary }]}>
                          <Text style={[styles.initialText, { color: colors.primary, fontFamily: fonts.bold }]}>
                            {m.profile_name.charAt(0).toUpperCase()}
                          </Text>
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.payerName, { color: colors.text, fontFamily: fonts.semibold }]}>
                            {m.user_id === user?.id ? `${m.profile_name} (You)` : m.profile_name}
                          </Text>
                          {m.user_id === effectivePayerId ? (
                            <Text style={[styles.itemSub, { color: colors.green, fontFamily: fonts.medium }]}>
                              Paid the bill
                            </Text>
                          ) : null}
                        </View>
                      </Pressable>

                      {isIncluded ? (
                        splitMethod === 'equal' ? (
                          <Text style={[styles.splitAmountText, { color: colors.text, fontFamily: fonts.bold }]}>
                            {formatIndianCurrency(equalShare)}
                          </Text>
                        ) : (
                          <View style={{ width: 110 }}>
                            <Input
                              keyboardType="decimal-pad"
                              placeholder="0.00"
                              value={customShareInputs[m.user_id] ?? ''}
                              onChangeText={(txt) =>
                                setCustomShareInputs((prev) => ({ ...prev, [m.user_id]: txt }))
                              }
                            />
                          </View>
                        )
                      ) : (
                        <Text style={[styles.itemSub, { color: colors.textMuted, fontFamily: fonts.medium }]}>
                          Excluded
                        </Text>
                      )}
                    </View>
                  );
                })}
              </View>
            </Card>

            {splitMethod === 'custom' ? (
              <Card tone="surface">
                <View style={styles.rowBetween}>
                  <Text style={[styles.compactLabel, { color: colors.textMuted, fontFamily: fonts.medium }]}>
                    {customPreviewValidation.remainingPaise > 0
                      ? 'Remaining to allocate'
                      : customPreviewValidation.remainingPaise < 0
                        ? 'Over by'
                        : 'Total matches bill'}
                  </Text>
                  <Text
                    style={[
                      styles.splitAmountText,
                      {
                        color: customPreviewValidation.valid ? colors.green : colors.red,
                        fontFamily: fonts.bold,
                      },
                    ]}
                  >
                    {customPreviewValidation.valid
                      ? formatIndianCurrency(amountPaise)
                      : formatIndianCurrency(Math.abs(customPreviewValidation.remainingPaise))}
                  </Text>
                </View>
              </Card>
            ) : null}

            <Button
              label="Save split"
              variant="primary"
              fullWidth
              disabled={splitMethod === 'custom' && !customPreviewValidation.valid}
              onPress={() => {
                const chosen =
                  splitMethod === 'equal' ? equalPreviewShares : customPreviewValidation.allocs;
                setConfirmedShares(chosen);
                setSplitModalOpen(false);
                void handleSave(chosen);
              }}
            />
          </ScrollView>
        </SafeAreaView>
      </Modal>

      <QuickCaptureSheet
        visible={importSheetOpen}
        onClose={() => setImportSheetOpen(false)}
        onSelectAction={handleImportSelect}
      />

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
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  topActionBtn: { justifyContent: 'center', paddingHorizontal: 4 },
  topActionText: { fontSize: 16 },
  screenTitle: { fontSize: 17 },
  scroll: { gap: 14 },
  segmentWrap: { flexDirection: 'row', gap: 4 },
  segmentBtn: { flex: 1, paddingVertical: 8, alignItems: 'center', justifyContent: 'center' },
  segmentText: { fontSize: 14 },
  amountHero: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 10,
  },
  currencySign: { fontSize: 28 },
  amountDisplay: { fontSize: 44, lineHeight: 50, letterSpacing: -1 },
  privateNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  privateNoticeText: { fontSize: 12 },
  compactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    paddingHorizontal: 8,
  },
  compactLeft: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  compactRight: { flexDirection: 'row', alignItems: 'center', gap: 4, maxWidth: '58%' },
  compactLabel: { fontSize: 14 },
  compactValue: { fontSize: 14 },
  fieldLabel: { fontSize: 11, letterSpacing: 0.6 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  receiptRow: { flexDirection: 'row', gap: 8 },
  receiptThumb: { width: 88, height: 88, marginTop: 6 },
  keypad: { gap: 8, marginTop: 4 },
  keypadRow: { flexDirection: 'row', gap: 8 },
  keypadKey: { flex: 1, height: 52, alignItems: 'center', justifyContent: 'center' },
  keypadText: { fontSize: 22 },
  catGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  catSheetItem: {
    width: '48%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
  },
  catSheetLabel: { fontSize: 14, flex: 1 },
  payerRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12 },
  initialCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initialText: { color: '#FFFFFF', fontSize: 14 },
  payerName: { fontSize: 15 },
  splitMemberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  splitMemberLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  splitAmountText: { fontSize: 16 },
  itemSub: { fontSize: 12 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
});
