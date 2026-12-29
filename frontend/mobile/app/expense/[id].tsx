import React, { useEffect, useRef, useState } from 'react';
import { Image, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ArrowLeft, Check, GitFork, Lock, Split, Trash2 } from 'lucide-react-native';
import { useAuth } from '../../src/auth/AuthProvider';
import {
  Amount,
  Button,
  Card,
  Chip,
  DateTimePickerField,
  EmptyState,
  ImageViewerModal,
  Input,
  Toast,
} from '../../src/components';
import { useExpenses } from '../../src/expenses/ExpensesProvider';
import {
  calculateEqualSplit,
  formatIndianCurrency,
  ShareAllocation,
  validateCustomSplit,
} from '../../src/expenses/financialEngine';
import { useFamily } from '../../src/family/FamilyProvider';
import { addRefundToExpense } from '../../src/money/familyMoney';
import {
  formatIstDateTime,
  generateClientUuid,
  paiseToAmountString,
  amountNumberToPaise,
  parseAmountToPaise,
} from '../../src/expenses/money';
import { useTheme } from '../../src/theme/ThemeProvider';
import type { Capture } from '../../src/types/database';

const PAYMENT_TAGS = ['UPI', 'Cash', 'Card', 'Bank'] as const;

export default function ExpenseDetailsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { theme } = useTheme();
  const { colors, fonts, spacing } = theme;
  const { user } = useAuth();
  const { members } = useFamily();
  const {
    expenses,
    sharesByTxId,
    categories,
    refreshExpenses,
    updateExpense,
    softDeleteExpense,
    getSignedReceiptUrl,
    getTransactionCaptures,
    splitTransaction,
    splitExistingExpense,
    saveVendorRule,
    approveFlagged,
    rejectFlagged,
  } = useExpenses();

  const item = expenses.find((e) => e.id === id);
  const isOwner = Boolean(item && user && item.user_id === user.id);
  const [isEditing, setIsEditing] = useState(false);

  const [amountText, setAmountText] = useState(
    item ? paiseToAmountString(amountNumberToPaise(item.amount)) : ''
  );
  const [categoryId, setCategoryId] = useState(item?.category_id ?? '');
  const [occurredAtIso, setOccurredAtIso] = useState(item?.occurred_at ?? new Date().toISOString());
  const [paymentMethod, setPaymentMethod] = useState(item?.payment_method ?? 'UPI');
  const [note, setNote] = useState(item?.note ?? '');
  const [isPrivate, setIsPrivate] = useState(Boolean(item?.is_private));
  const [splitModalOpen, setSplitModalOpen] = useState(false);
  const [splitMethod, setSplitMethod] = useState<'equal' | 'custom'>('equal');
  const [splitPayerId, setSplitPayerId] = useState<string>(() => item?.paid_by ?? user?.id ?? '');
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>(() =>
    members.map((m) => m.user_id)
  );
  const [customShareInputs, setCustomShareInputs] = useState<Record<string, string>>({});
  const [savingSplit, setSavingSplit] = useState(false);
  const [vendorSheetOpen, setVendorSheetOpen] = useState(false);
  const [vendorMatchText, setVendorMatchText] = useState(item?.note ?? '');
  const [vendorDisplayName, setVendorDisplayName] = useState(item?.note ?? '');
  const [vendorCatId, setVendorCatId] = useState(item?.category_id ?? '');
  const [savingVendor, setSavingVendor] = useState(false);
  const [receiptUrl, setReceiptUrl] = useState<string | null>(null);
  const [viewerOpen, setViewerOpen] = useState(false);
  const [captures, setCaptures] = useState<Capture[]>([]);
  const [saving, setSaving] = useState(false);
  const [refundOpen, setRefundOpen] = useState(false);
  const [refundAmount, setRefundAmount] = useState('');
  const [refundNote, setRefundNote] = useState('');
  const refundOpIdRef = useRef<string | null>(null);
  const [toast, setToast] = useState<{ message: string; tone: 'green' | 'red' } | null>(null);

  const linkedRefunds = item
    ? expenses.filter((e) => e.type === 'refund' && e.refund_of_id === item.id)
    : [];
  const refundedTotal = linkedRefunds.reduce((acc, r) => acc + Number(r.amount), 0);

  useEffect(() => {
    if (!item || !isOwner) return;
    void getSignedReceiptUrl(item.id).then(setReceiptUrl);
    void getTransactionCaptures(item.id).then(setCaptures);
  }, [item, isOwner, getSignedReceiptUrl, getTransactionCaptures]);

  if (!item) {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
        <View style={{ padding: spacing.lg }}>
          <EmptyState
            title="Expense not found"
            description="It may have been deleted."
            actionLabel="Back"
            onAction={() => router.back()}
          />
        </View>
      </SafeAreaView>
    );
  }

  const handleUpdate = async () => {
    const paise = parseAmountToPaise(amountText);
    if (!paise) {
      setToast({ message: 'Enter a valid amount above ₹0', tone: 'red' });
      return;
    }
    setSaving(true);
    try {
      const res = await updateExpense(item.id, {
        amountPaise: paise,
        categoryId: categoryId || item.category_id || categories[0]?.id || '',
        occurredAtIso,
        paymentMethod,
        note,
        isPrivate,
      });
      if (res.error) setToast({ message: res.error, tone: 'red' });
      else {
        setToast({ message: 'Expense updated', tone: 'green' });
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    setSaving(true);
    try {
      const res = await softDeleteExpense(item.id);
      if (res.error) {
        setToast({ message: res.error, tone: 'red' });
      } else {
        router.back();
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
      <ScrollView
        style={{ flex: 1 }}
        nestedScrollEnabled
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
            Expense details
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

        <Card tone="wallet">
          <View style={{ gap: spacing.xs }}>
            <Text style={[styles.receiptEyebrow, { color: 'rgba(255,255,255,0.75)', fontFamily: fonts.bold }]}>
              {item.type.toUpperCase()} {item.status === 'flagged' ? '· NEEDS CHECK' : ''} {item.is_private ? '· PRIVATE' : ''}
            </Text>
            <Text style={[styles.receiptTitle, { color: colors.walletCardText, fontFamily: fonts.bold }]}>
              {!isOwner && item.is_private
                ? 'Private expense'
                : item.note || item.category_name || 'Transaction'}
            </Text>
            <Amount value={item.amount} size="hero" onAccentBackground />
            <Text style={[styles.meta, { color: 'rgba(255,255,255,0.8)', fontFamily: fonts.medium }]}>
              {item.owner_name} · {formatIstDateTime(item.occurred_at)}
              {!(!isOwner && item.is_private) && item.payment_method ? ` · ${item.payment_method}` : ''}
            </Text>
          </View>
        </Card>

        {!isOwner || !isEditing ? (
          <Card tone="surface">
            <View style={{ gap: spacing.sm }}>
              <View style={{ flexDirection: 'row', justifyContent: 'flex-end', flexWrap: 'wrap', gap: 8 }}>
                {!(item.is_private && !isOwner) && item.type === 'expense' ? (
                  <Button
                    label="Repeat"
                    variant="secondary"
                    onPress={() =>
                      router.push({ pathname: '/expense/add', params: { repeatFrom: item.id } })
                    }
                  />
                ) : null}
                {isOwner && !item.is_private && item.type === 'expense' && members.length >= 2 ? (
                  <Button
                    label={item.split_method && item.split_method !== 'none' ? 'Edit split' : 'Split'}
                    variant="blue"
                    icon={<Split size={15} color={colors.onAccent} />}
                    onPress={() => {
                      setSplitPayerId(item.paid_by ?? item.user_id);
                      setSplitModalOpen(true);
                    }}
                  />
                ) : null}
                {isOwner && !item.is_private && item.type === 'expense' ? (
                  <Button
                    label="Remember vendor"
                    variant="secondary"
                    onPress={() => {
                      setVendorMatchText(item.note ?? '');
                      setVendorDisplayName(item.note ?? '');
                      setVendorCatId(item.category_id || categories[0]?.id || '');
                      setVendorSheetOpen(true);
                    }}
                  />
                ) : null}
                {isOwner ? (
                  <Button label="Edit" variant="surface" onPress={() => setIsEditing(true)} />
                ) : null}
              </View>
              {isOwner && item.status === 'flagged' ? (
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Button
                    label="Approve"
                    variant="green"
                    onPress={async () => {
                      const res = await approveFlagged(item.id, categoryId || undefined);
                      if (res.error) setToast({ message: res.error, tone: 'red' });
                      else setToast({ message: 'Entry approved', tone: 'green' });
                    }}
                    style={{ flex: 1 }}
                  />
                  <Button
                    label="Reject"
                    variant="red"
                    onPress={async () => {
                      const res = await rejectFlagged(item.id);
                      if (res.error) setToast({ message: res.error, tone: 'red' });
                      else router.back();
                    }}
                    style={{ flex: 1 }}
                  />
                </View>
              ) : null}
              {item.is_private && !isOwner ? (
                <Text style={[styles.meta, { color: colors.textMuted, fontFamily: fonts.bold }]}>
                  Private expense — only the amount is visible to family members and heads.
                </Text>
              ) : (
                <>
                  <Text style={[styles.meta, { color: colors.text, fontFamily: fonts.bold }]}>
                    Category: {item.category_name ?? 'Uncategorised'}
                  </Text>
                  <Text style={[styles.meta, { color: colors.text, fontFamily: fonts.medium }]}>
                    Paid by:{' '}
                    {(item.paid_by ?? item.user_id) === user?.id
                      ? 'You'
                      : members.find((m) => m.user_id === (item.paid_by ?? item.user_id))
                          ?.profile_name ?? item.owner_name}
                  </Text>
                  {item.payment_method ? (
                    <Text style={[styles.meta, { color: colors.text, fontFamily: fonts.regular }]}>
                      Paid via: {item.payment_method}
                    </Text>
                  ) : null}
                  {item.note ? (
                    <Text style={[styles.meta, { color: colors.text, fontFamily: fonts.regular }]}>
                      Note: {item.note}
                    </Text>
                  ) : null}
                  {(() => {
                    const shares = sharesByTxId.get(item.id) ?? [];
                    if (shares.length < 2) return null;
                    return (
                      <View
                        style={{
                          marginTop: spacing.xs,
                          paddingTop: spacing.sm,
                          borderTopWidth: StyleSheet.hairlineWidth,
                          borderTopColor: colors.border,
                          gap: 6,
                        }}
                      >
                        <Text style={[styles.label, { color: colors.textMuted, fontFamily: fonts.bold }]}>
                          Family shares ({item.split_method === 'custom' ? 'Custom' : 'Equal'})
                        </Text>
                        {shares.map((s) => {
                          const name =
                            s.userId === user?.id
                              ? 'You'
                              : members.find((m) => m.user_id === s.userId)?.profile_name ?? 'Member';
                          return (
                            <View
                              key={s.userId}
                              style={{ flexDirection: 'row', justifyContent: 'space-between' }}
                            >
                              <Text style={[styles.meta, { color: colors.text, fontFamily: fonts.medium }]}>
                                {name}
                              </Text>
                              <Text style={[styles.meta, { color: colors.primary, fontFamily: fonts.bold }]}>
                                {formatIndianCurrency(s.sharePaise)}
                              </Text>
                            </View>
                          );
                        })}
                      </View>
                    );
                  })()}
                </>
              )}
              {!isOwner ? (
                <Text style={[styles.meta, { color: colors.textMuted, fontFamily: fonts.regular }]}>
                  Only the owner can edit or delete this entry.
                </Text>
              ) : null}
              {isOwner && receiptUrl ? (
                <Pressable onPress={() => setViewerOpen(true)}>
                  <Image source={{ uri: receiptUrl }} style={styles.receiptImage} />
                </Pressable>
              ) : null}
            </View>
          </Card>
        ) : (
          <Card tone="surface">
            <View style={{ gap: spacing.md }}>
              <Input
                label="Amount (₹)"
                value={amountText}
                onChangeText={setAmountText}
                keyboardType="decimal-pad"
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
                    selected={categoryId === cat.id}
                    onPress={() => setCategoryId(cat.id)}
                  />
                ))}
              </View>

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

              <Input label="Note" value={note} onChangeText={setNote} />

              <DateTimePickerField
                label="Date & time (IST)"
                valueIso={occurredAtIso}
                onChangeIso={setOccurredAtIso}
              />

              <Chip
                label={isPrivate ? 'Private: amount only to others' : 'Visible to family'}
                tone="pink"
                selected={isPrivate}
                icon={
                  <Lock
                    size={16}
                    color={isPrivate ? colors.onAccent : colors.text}
                    strokeWidth={2.5}
                  />
                }
                onPress={() => setIsPrivate((prev) => !prev)}
              />

              {receiptUrl ? (
                <Pressable onPress={() => setViewerOpen(true)}>
                  <Image source={{ uri: receiptUrl }} style={styles.receiptImage} />
                </Pressable>
              ) : null}

              <Button
                label="Save changes"
                variant="primary"
                fullWidth
                loading={saving}
                icon={<Check size={18} color={colors.onAccent} strokeWidth={2.5} />}
                onPress={handleUpdate}
              />

              <Button
                label="Delete expense"
                variant="red"
                fullWidth
                loading={saving}
                icon={<Trash2 size={18} color={colors.onAccent} strokeWidth={2.5} />}
                onPress={handleDelete}
              />

              {item.status === 'flagged' ? (
                <Button
                  label="Approve flagged entry"
                  variant="green"
                  fullWidth
                  loading={saving}
                  onPress={async () => {
                    const res = await approveFlagged(item.id, categoryId || undefined);
                    if (res.error) setToast({ message: res.error, tone: 'red' });
                    else setToast({ message: 'Entry approved', tone: 'green' });
                  }}
                />
              ) : null}

              {item.type === 'expense' ? (
                <View style={{ gap: spacing.sm, marginTop: spacing.sm }}>
                  <Text style={[styles.label, { color: colors.text, fontFamily: fonts.bold }]}>
                    Refunds / Cashback (Net: ₹{Math.max(0, Number(item.amount) - refundedTotal).toFixed(2)})
                  </Text>
                  {linkedRefunds.map((rf) => (
                    <Text key={rf.id} style={[styles.meta, { color: colors.textMuted, fontFamily: fonts.medium }]}>
                      • -₹{Number(rf.amount).toFixed(2)} ({rf.note || 'Refund'})
                    </Text>
                  ))}
                  {!refundOpen ? (
                    <Button
                      label="Add Refund / Cashback"
                      variant="green"
                      fullWidth
                      onPress={() => setRefundOpen(true)}
                    />
                  ) : (
                    <View style={{ gap: spacing.sm }}>
                      <Input
                        label="Refund Amount (₹)"
                        value={refundAmount}
                        onChangeText={setRefundAmount}
                        keyboardType="decimal-pad"
                        placeholder="e.g. 150"
                      />
                      <Input
                        label="Refund Note"
                        value={refundNote}
                        onChangeText={setRefundNote}
                        placeholder="e.g. Swiggy item missing"
                      />
                      <Button
                        label="Save Refund"
                        variant="green"
                        fullWidth
                        loading={saving}
                        onPress={async () => {
                          if (saving) return;
                          const amt = Number(refundAmount);
                          if (!Number.isFinite(amt) || amt <= 0) {
                            setToast({ message: 'Enter valid refund amount', tone: 'red' });
                            return;
                          }
                          if (!refundOpIdRef.current) refundOpIdRef.current = generateClientUuid();
                          setSaving(true);
                          try {
                            const res = await addRefundToExpense({
                              expenseId: item.id,
                              amount: amt,
                              note: refundNote,
                              clientId: refundOpIdRef.current,
                            });
                            if (res.error) setToast({ message: res.error, tone: 'red' });
                            else {
                              refundOpIdRef.current = null;
                              setRefundOpen(false);
                              setRefundAmount('');
                              setRefundNote('');
                              await refreshExpenses();
                              setToast({ message: 'Refund linked', tone: 'green' });
                            }
                          } finally {
                            setSaving(false);
                          }
                        }}
                      />
                    </View>
                  )}
                </View>
              ) : null}

              {captures.filter((c) => c.original_transaction_id && c.original_transaction_id !== item.id)
                .length > 0 ? (
                <View style={{ gap: spacing.sm, marginTop: spacing.sm }}>
                  <Text style={[styles.label, { color: colors.text, fontFamily: fonts.bold }]}>
                    Merged captures (tap to split back)
                  </Text>
                  {captures
                    .filter((c) => c.original_transaction_id && c.original_transaction_id !== item.id)
                    .map((cap) => (
                      <Button
                        key={cap.id}
                        label={`Split ${cap.channel} capture`}
                        variant="blue"
                        fullWidth
                        loading={saving}
                        icon={<GitFork size={18} color={colors.onAccent} strokeWidth={2.5} />}
                        onPress={async () => {
                          setSaving(true);
                          try {
                            const res = await splitTransaction(item.id, cap.id);
                            if (res.error) setToast({ message: res.error, tone: 'red' });
                            else router.back();
                          } finally {
                            setSaving(false);
                          }
                        }}
                      />
                    ))}
                </View>
              ) : null}
            </View>
          </Card>
        )}
      </ScrollView>
      <ImageViewerModal
        visible={viewerOpen}
        uri={receiptUrl}
        onClose={() => setViewerOpen(false)}
      />

      <Modal
        visible={splitModalOpen}
        animationType="slide"
        onRequestClose={() => setSplitModalOpen(false)}
      >
        <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
          <View style={[styles.headerRow, { padding: spacing.lg, justifyContent: 'space-between' }]}>
            <Pressable onPress={() => setSplitModalOpen(false)}>
              <Text style={[styles.label, { color: colors.textMuted, fontFamily: fonts.semibold }]}>
                Cancel
              </Text>
            </Pressable>
            <Text style={[styles.title, { color: colors.text, fontFamily: fonts.bold, fontSize: 18 }]}>
              Split {formatIndianCurrency(amountNumberToPaise(item.amount))}
            </Text>
            <View style={{ width: 52 }} />
          </View>

          <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.md }}>
            <Text style={[styles.label, { color: colors.textMuted, fontFamily: fonts.bold }]}>
              Paid by
            </Text>
            <View style={styles.wrapRow}>
              {members.map((m) => (
                <Chip
                  key={`payer-${m.user_id}`}
                  label={m.user_id === user?.id ? `${m.profile_name} (You)` : m.profile_name}
                  selected={splitPayerId === m.user_id}
                  onPress={() => setSplitPayerId(m.user_id)}
                />
              ))}
            </View>

            <View style={styles.wrapRow}>
              <Chip
                label="Equal split"
                selected={splitMethod === 'equal'}
                onPress={() => setSplitMethod('equal')}
              />
              <Chip
                label="Custom amounts"
                selected={splitMethod === 'custom'}
                onPress={() => setSplitMethod('custom')}
              />
            </View>

            {(() => {
              const totalPaise = amountNumberToPaise(item.amount);
              const validIds = selectedMemberIds.filter((uid) =>
                members.some((m) => m.user_id === uid)
              );
              const activeIds = validIds.length >= 2 ? validIds : members.map((m) => m.user_id);
              const eqShares = calculateEqualSplit(totalPaise, activeIds);
              const customAllocs: ShareAllocation[] = activeIds.map((uid) => ({
                userId: uid,
                sharePaise: parseAmountToPaise(customShareInputs[uid] ?? '') ?? 0,
              }));
              const customVal = validateCustomSplit(totalPaise, customAllocs);

              return (
                <View style={{ gap: spacing.md }}>
                  <Card tone="surface">
                    <View style={{ gap: spacing.sm }}>
                      {members.map((m) => {
                        const included = activeIds.includes(m.user_id);
                        const eqAmt = eqShares.find((s) => s.userId === m.user_id)?.sharePaise ?? 0;
                        return (
                          <View
                            key={`sp-${m.user_id}`}
                            style={{
                              flexDirection: 'row',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: 8,
                            }}
                          >
                            <Chip
                              label={m.user_id === user?.id ? `${m.profile_name} (You)` : m.profile_name}
                              selected={included}
                              onPress={() => {
                                setSelectedMemberIds((prev) => {
                                  if (prev.includes(m.user_id)) {
                                    if (prev.length <= 2) return prev;
                                    return prev.filter((x) => x !== m.user_id);
                                  }
                                  return [...prev, m.user_id];
                                });
                              }}
                            />
                            {included ? (
                              splitMethod === 'equal' ? (
                                <Text style={[styles.label, { color: colors.text, fontFamily: fonts.bold }]}>
                                  {formatIndianCurrency(eqAmt)}
                                </Text>
                              ) : (
                                <View style={{ width: 104 }}>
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
                            ) : null}
                          </View>
                        );
                      })}
                    </View>
                  </Card>

                  {splitMethod === 'custom' ? (
                    <Text
                      style={[
                        styles.meta,
                        { color: customVal.valid ? colors.green : colors.red, fontFamily: fonts.bold },
                      ]}
                    >
                      {customVal.valid
                        ? `Total matches ${formatIndianCurrency(totalPaise)}`
                        : `Remaining: ${formatIndianCurrency(customVal.remainingPaise)}`}
                    </Text>
                  ) : null}

                  <Button
                    label={savingSplit ? 'Saving…' : 'Save split'}
                    variant="primary"
                    fullWidth
                    loading={savingSplit}
                    disabled={savingSplit || (splitMethod === 'custom' && !customVal.valid)}
                    onPress={async () => {
                      const sharesToSave = splitMethod === 'equal' ? eqShares : customAllocs;
                      setSavingSplit(true);
                      try {
                        const res = await splitExistingExpense(
                          item.id,
                          splitPayerId || user?.id || '',
                          splitMethod,
                          sharesToSave
                        );
                        if (res.error) {
                          setToast({ message: res.error, tone: 'red' });
                        } else {
                          setSplitModalOpen(false);
                          setToast({ message: 'Expense split updated', tone: 'green' });
                        }
                      } finally {
                        setSavingSplit(false);
                      }
                    }}
                  />
                </View>
              );
            })()}
          </ScrollView>
        </SafeAreaView>
      </Modal>
      <Modal
        visible={vendorSheetOpen}
        animationType="slide"
        onRequestClose={() => setVendorSheetOpen(false)}
      >
        <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
          <View style={[styles.headerRow, { padding: spacing.lg, justifyContent: 'space-between' }]}>
            <Pressable onPress={() => setVendorSheetOpen(false)}>
              <Text style={[styles.label, { color: colors.textMuted, fontFamily: fonts.semibold }]}>
                Cancel
              </Text>
            </Pressable>
            <Text style={[styles.title, { color: colors.text, fontFamily: fonts.bold, fontSize: 18 }]}>
              Vendor memory
            </Text>
            <View style={{ width: 52 }} />
          </View>
          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: spacing.lg, gap: spacing.md }}>
            <Input
              label="Raw text / UPI ID to match"
              placeholder="e.g. yash@okhdfc"
              value={vendorMatchText}
              onChangeText={setVendorMatchText}
            />
            <Input
              label="Clean vendor name"
              placeholder="e.g. Yash"
              value={vendorDisplayName}
              onChangeText={setVendorDisplayName}
            />
            <Text style={[styles.label, { color: colors.textMuted, fontFamily: fonts.bold }]}>
              Auto-assign category
            </Text>
            <View style={styles.wrapRow}>
              {categories.map((cat) => (
                <Chip
                  key={`vcat-${cat.id}`}
                  label={cat.name}
                  selected={(vendorCatId || categories[0]?.id) === cat.id}
                  onPress={() => setVendorCatId(cat.id)}
                />
              ))}
            </View>
            <Button
              label={savingVendor ? 'Saving…' : 'Save & remember for future'}
              variant="primary"
              fullWidth
              loading={savingVendor}
              disabled={savingVendor}
              onPress={async () => {
                const match = vendorMatchText.trim();
                const cleanName = vendorDisplayName.trim() || match;
                const cat = vendorCatId || categories[0]?.id || '';
                if (!item || !match || !cat) {
                  setToast({ message: 'Enter text to match and select a category', tone: 'red' });
                  return;
                }
                setSavingVendor(true);
                try {
                  const rRes = await saveVendorRule(match, null, cat);
                  if (rRes.error) {
                    setToast({ message: rRes.error, tone: 'red' });
                    return;
                  }
                  const uRes = await updateExpense(item.id, {
                    amountPaise: amountNumberToPaise(item.amount),
                    categoryId: cat,
                    occurredAtIso: item.occurred_at,
                    paymentMethod: item.payment_method ?? undefined,
                    note: cleanName,
                    isPrivate: item.is_private,
                  });
                  if (uRes.error) {
                    setToast({ message: uRes.error, tone: 'red' });
                    return;
                  }
                  setNote(cleanName);
                  setCategoryId(cat);
                  setVendorSheetOpen(false);
                  setToast({ message: `Remembered "${match}" → ${cleanName}`, tone: 'green' });
                } finally {
                  setSavingVendor(false);
                }
              }}
            />
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { flexGrow: 1 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  title: { fontSize: 24 },
  receiptEyebrow: { fontSize: 12, letterSpacing: 0.6 },
  receiptTitle: { fontSize: 20, marginBottom: 4 },
  meta: { fontSize: 14, marginTop: 4, lineHeight: 20 },
  label: { fontSize: 14 },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  receiptImage: { width: '100%', height: 220, borderRadius: 6, borderWidth: 2, borderColor: '#111111' },
});
