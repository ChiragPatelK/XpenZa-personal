import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import {
  ChevronRight,
  Crown,
  Eye,
  Lock,
  LogOut,
  Pencil,
  Plus,
  RefreshCw,
  Share2,
  ShieldCheck,
  Split,
  Trash2,
  UserMinus,
  UserPlus,
  Users,
} from 'lucide-react-native';
import { useAuth } from '../../src/auth/AuthProvider';
import { getIstMonthKey } from '../../src/budgets/calculations';
import { Amount, BottomSheet, Button, Card, Chip, Input, Toast } from '../../src/components';
import { useExpenses } from '../../src/expenses/ExpensesProvider';
import {
  calculateFamilySpendingPaise,
  calculateMemberContributions,
  formatIndianCurrency,
} from '../../src/expenses/financialEngine';
import { FamilyMemberWithProfile, useFamily } from '../../src/family/FamilyProvider';
import { buildInviteLink, normalizeInviteCode, validateInviteCode } from '../../src/family/invite';
import {
  addOwnerMonthlyIncome,
  computeExpenseVsIncome,
  deleteOwnerMonthlyIncome,
  fetchOwnerMonthlyIncomes,
  type OwnerMonthlyIncome,
} from '../../src/money/ownerIncome';
import { useTheme } from '../../src/theme/ThemeProvider';

type SetupTab = 'create' | 'join';

const ROLE_LABELS: Record<string, string> = {
  primary_head: 'Primary head',
  co_head: 'Co-head',
  member: 'Member',
};

export default function FamilyTabScreen() {
  const router = useRouter();
  const { theme } = useTheme();
  const { colors, fonts, spacing } = theme;
  const { user } = useAuth();
  const {
    family,
    myRole,
    members,
    invite,
    loading,
    createFamily,
    joinFamilyByCode,
    resetInviteCode,
    setVisibility,
    setMemberRole,
    removeMember,
    transferHead,
    leaveFamily,
    renameFamily,
  } = useFamily();

  const [setupTab, setSetupTab] = useState<SetupTab>('create');
  const [familyName, setFamilyName] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [relation, setRelation] = useState('');
  const [busy, setBusy] = useState(false);
  const [selectedMember, setSelectedMember] = useState<FamilyMemberWithProfile | null>(null);
  const [inviteSheetOpen, setInviteSheetOpen] = useState(false);
  const [leaveSheetOpen, setLeaveSheetOpen] = useState(false);
  const [renameSheetOpen, setRenameSheetOpen] = useState(false);
  const [editFamilyName, setEditFamilyName] = useState('');

  const handleRenameFamily = async () => {
    if (!editFamilyName.trim()) {
      setToast({ message: 'Enter a family name.', tone: 'yellow' });
      return;
    }
    setBusy(true);
    const res = await renameFamily(editFamilyName);
    setBusy(false);
    if (res.error) {
      setToast({ message: res.error, tone: 'red' });
    } else {
      setRenameSheetOpen(false);
      setToast({ message: 'Family name updated', tone: 'green' });
    }
  };
  const [familyTab, setFamilyTab] = useState<'overview' | 'income_vs_expense'>('overview');
  const [ownerIncomes, setOwnerIncomes] = useState<OwnerMonthlyIncome[]>([]);
  const [incomeSource, setIncomeSource] = useState('');
  const [incomeAmountText, setIncomeAmountText] = useState('');
  const [toast, setToast] = useState<{ message: string; tone: 'green' | 'red' | 'yellow' } | null>(
    null
  );

  const { expenses, sharesByTxId } = useExpenses();
  const isPrimaryHead = myRole === 'primary_head';
  const currentMonthKey = getIstMonthKey();
  const monthSpendPaise = useMemo(
    () => calculateFamilySpendingPaise(expenses, currentMonthKey),
    [expenses, currentMonthKey]
  );

  useEffect(() => {
    if (!isPrimaryHead || !family?.id) {
      return;
    }
    let active = true;
    void fetchOwnerMonthlyIncomes(family.id, currentMonthKey).then((res) => {
      if (active && !res.error) setOwnerIncomes(res.rows);
    });
    return () => {
      active = false;
    };
  }, [isPrimaryHead, family?.id, currentMonthKey]);

  const incomeVsExpense = useMemo(
    () => computeExpenseVsIncome(isPrimaryHead ? ownerIncomes : [], monthSpendPaise),
    [isPrimaryHead, ownerIncomes, monthSpendPaise]
  );
  const memberContributions = useMemo(
    () =>
      calculateMemberContributions(
        expenses,
        sharesByTxId,
        members.map((m) => ({ user_id: m.user_id, profile_name: m.profile_name })),
        currentMonthKey
      ),
    [expenses, sharesByTxId, members, currentMonthKey]
  );
  const monthLabel = useMemo(
    () =>
      new Intl.DateTimeFormat('en-IN', {
        timeZone: 'Asia/Kolkata',
        month: 'long',
      }).format(new Date()),
    []
  );

  const handleCreate = async () => {
    if (!familyName.trim()) {
      setToast({ message: 'Family name is required', tone: 'red' });
      return;
    }
    setBusy(true);
    try {
      const res = await createFamily(familyName, relation);
      if (res.error) setToast({ message: res.error, tone: 'red' });
      else {
        setFamilyName('');
        setRelation('');
        setToast({ message: 'Family created!', tone: 'green' });
      }
    } finally {
      setBusy(false);
    }
  };

  const handleJoin = async () => {
    const err = validateInviteCode(inviteCode);
    if (err) {
      setToast({ message: err, tone: 'red' });
      return;
    }
    setBusy(true);
    try {
      const res = await joinFamilyByCode(inviteCode, relation);
      if (res.error) setToast({ message: res.error, tone: 'red' });
      else {
        setInviteCode('');
        setRelation('');
        setToast({ message: 'Joined family!', tone: 'green' });
      }
    } finally {
      setBusy(false);
    }
  };

  const handleShareInvite = async () => {
    if (!invite) return;
    const link = buildInviteLink(invite.code);
    await Share.share({
      message: `Join our family "${family?.name}" on XpenZa!\nCode: ${invite.code}\nLink: ${link}`,
    });
  };

  const handleResetInvite = async () => {
    setBusy(true);
    try {
      const res = await resetInviteCode();
      if (res.error) setToast({ message: res.error, tone: 'red' });
      else setToast({ message: 'New 7-day invite code generated', tone: 'green' });
    } finally {
      setBusy(false);
    }
  };

  const handleToggleVisibility = async () => {
    if (!family) return;
    const next =
      family.visibility === 'private_by_default' ? 'everyone_sees_all' : 'private_by_default';
    setBusy(true);
    try {
      const res = await setVisibility(next);
      if (res.error) setToast({ message: res.error, tone: 'red' });
      else
        setToast({
          message:
            next === 'everyone_sees_all'
              ? 'Visibility set to Everyone sees all'
              : 'Visibility set to Private by default',
          tone: 'green',
        });
    } finally {
      setBusy(false);
    }
  };

  const handleMemberAction = async (fn: () => Promise<{ error: string | null }>, okMsg: string) => {
    setBusy(true);
    try {
      const res = await fn();
      if (res.error) setToast({ message: res.error, tone: 'red' });
      else {
        setSelectedMember(null);
        setToast({ message: okMsg, tone: 'green' });
      }
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmLeave = async () => {
    setBusy(true);
    try {
      const res = await leaveFamily();
      if (res.error) {
        setLeaveSheetOpen(false);
        setToast({ message: res.error, tone: 'red' });
      } else {
        setLeaveSheetOpen(false);
        setToast({ message: 'You left the family', tone: 'yellow' });
      }
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.text} />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top']}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          styles.scroll,
          { padding: spacing.lg, gap: spacing.lg, paddingBottom: 132 },
        ]}
      >
        <Text style={[styles.title, { color: colors.text, fontFamily: fonts.bold }]}>Family</Text>

        {toast ? (
          <Toast
            visible
            message={toast.message}
            tone={toast.tone}
            onDismiss={() => setToast(null)}
          />
        ) : null}

        {!family ? (
          <>
            <View style={styles.chipRow}>
              <Chip
                label="Create family"
                selected={setupTab === 'create'}
                tone="yellow"
                onPress={() => setSetupTab('create')}
              />
              <Chip
                label="Join by code"
                selected={setupTab === 'join'}
                tone="blue"
                onPress={() => setSetupTab('join')}
              />
            </View>

            {setupTab === 'create' ? (
              <Card tone="surface">
                <View style={{ gap: spacing.md }}>
                  <Input
                    label="Family name"
                    placeholder="e.g. Sharma Family"
                    value={familyName}
                    onChangeText={setFamilyName}
                    testID="input-family-name"
                  />
                  <Input
                    label="Your relation (optional)"
                    placeholder="e.g. Father, Mother"
                    value={relation}
                    onChangeText={setRelation}
                  />
                  <Button
                    label="Create family"
                    variant="primary"
                    fullWidth
                    loading={busy}
                    testID="create-family-button"
                    icon={<Users size={18} color={colors.onAccent} strokeWidth={2.5} />}
                    onPress={handleCreate}
                  />
                </View>
              </Card>
            ) : (
              <Card tone="surface">
                <View style={{ gap: spacing.md }}>
                  <Input
                    label="8-character invite code"
                    placeholder="e.g. ABCD2345"
                    value={inviteCode}
                    onChangeText={(t) => setInviteCode(normalizeInviteCode(t))}
                    autoCapitalize="characters"
                    maxLength={8}
                    testID="input-invite-code"
                  />
                  <Input
                    label="Your relation (optional)"
                    placeholder="e.g. Son, Daughter"
                    value={relation}
                    onChangeText={setRelation}
                  />
                  <Button
                    label="Join family"
                    variant="blue"
                    fullWidth
                    loading={busy}
                    testID="join-family-button"
                    icon={<UserPlus size={18} color={colors.onAccent} strokeWidth={2.5} />}
                    onPress={handleJoin}
                  />
                </View>
              </Card>
            )}
          </>
        ) : (
          <>
            <Card tone="wallet">
              <View style={{ gap: spacing.md }}>
                <View style={styles.familyHeader}>
                  <View style={[styles.walletIconBox, { backgroundColor: 'rgba(255,255,255,0.16)' }]}>
                    <Users size={20} color="#FFFFFF" strokeWidth={2} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.familyName, { color: colors.walletCardText, fontFamily: fonts.bold }]}>
                      {family.name}
                    </Text>
                    <Text style={[styles.metaText, { color: 'rgba(255,255,255,0.78)', fontFamily: fonts.medium }]}>
                      {members.length} member{members.length === 1 ? '' : 's'}
                    </Text>
                  </View>
                  {isPrimaryHead ? (
                    <Pressable
                      onPress={() => {
                        setEditFamilyName(family.name);
                        setRenameSheetOpen(true);
                      }}
                      accessibilityRole="button"
                      accessibilityLabel="Rename family"
                      hitSlop={8}
                      style={[
                        styles.walletIconBox,
                        { backgroundColor: 'rgba(255,255,255,0.16)' },
                      ]}
                    >
                      <Pencil size={16} color="#FFFFFF" strokeWidth={2.2} />
                    </Pressable>
                  ) : null}
                </View>
                <View>
                  <Text style={[styles.metaText, { color: 'rgba(255,255,255,0.75)', fontFamily: fonts.regular }]}>
                    {monthLabel} spend
                  </Text>
                  <Amount value={monthSpendPaise / 100} size="hero" onAccentBackground />
                </View>
              </View>
            </Card>

            {isPrimaryHead ? (
              <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                <Chip
                  label="Overview"
                  selected={familyTab === 'overview'}
                  onPress={() => setFamilyTab('overview')}
                />
                <Chip
                  label="Expense vs Income"
                  selected={familyTab === 'income_vs_expense'}
                  onPress={() => setFamilyTab('income_vs_expense')}
                />
              </View>
            ) : null}

            {isPrimaryHead && familyTab === 'income_vs_expense' ? (
              <View style={{ gap: spacing.md }}>
                {/* Final Income & Expense vs Income Summary */}
                <Card tone="surface">
                  <View style={{ gap: spacing.md }}>
                    <Text style={[styles.sectionTitle, { color: colors.text, fontFamily: fonts.bold }]}>
                      Expense vs Income ({monthLabel})
                    </Text>

                    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                      <View>
                        <Text style={[styles.smallMuted, { color: colors.textMuted, fontFamily: fonts.medium }]}>
                          Final monthly income
                        </Text>
                        <Text style={{ color: colors.green, fontSize: 22, fontFamily: fonts.bold }}>
                          {formatIndianCurrency(incomeVsExpense.totalIncomePaise)}
                        </Text>
                      </View>
                      <View style={{ alignItems: 'flex-end' }}>
                        <Text style={[styles.smallMuted, { color: colors.textMuted, fontFamily: fonts.medium }]}>
                          Family spending
                        </Text>
                        <Text style={{ color: colors.text, fontSize: 22, fontFamily: fonts.bold }}>
                          {formatIndianCurrency(incomeVsExpense.expensePaise)}
                        </Text>
                      </View>
                    </View>

                    <View style={{ height: 10, borderRadius: 999, backgroundColor: colors.surfaceAlt, overflow: 'hidden' }}>
                      <View
                        style={{
                          height: '100%',
                          width: `${Math.min(100, Math.max(0, incomeVsExpense.spentPercentOfIncome))}%`,
                          backgroundColor:
                            incomeVsExpense.netBalancePaise >= 0 ? colors.walletCard : colors.red,
                        }}
                      />
                    </View>

                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                      <Text style={[styles.smallMuted, { color: colors.textMuted, fontFamily: fonts.medium }]}>
                        {incomeVsExpense.totalIncomePaise > 0
                          ? `${incomeVsExpense.spentPercentOfIncome}% spent`
                          : 'Add income sources below'}
                      </Text>
                      <Text
                        style={{
                          color: incomeVsExpense.netBalancePaise >= 0 ? colors.green : colors.red,
                          fontSize: 15,
                          fontFamily: fonts.bold,
                        }}
                      >
                        {incomeVsExpense.netBalancePaise >= 0 ? 'Balance: +' : 'Over by: '}
                        {formatIndianCurrency(Math.abs(incomeVsExpense.netBalancePaise))}
                      </Text>
                    </View>
                  </View>
                </Card>

                {/* Inline Add Income Source Row (no hardcoded presets, unlimited items) */}
                <Card tone="surface">
                  <View style={{ gap: spacing.sm }}>
                    <Text style={[styles.smallMuted, { color: colors.textMuted, fontFamily: fonts.bold }]}>
                      ADD INCOME SOURCE
                    </Text>
                    <View style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-end' }}>
                      <View style={{ flex: 1.3 }}>
                        <Input
                          label="Source / Mode"
                          placeholder="e.g. Salary, Rent, FD"
                          value={incomeSource}
                          onChangeText={setIncomeSource}
                        />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Input
                          label="Amount (₹)"
                          placeholder="50000"
                          keyboardType="decimal-pad"
                          value={incomeAmountText}
                          onChangeText={setIncomeAmountText}
                        />
                      </View>
                    </View>
                    <Button
                      label="Add to list"
                      variant="primary"
                      fullWidth
                      loading={busy}
                      icon={<Plus size={16} color={colors.onAccent} />}
                      onPress={async () => {
                        if (!family?.id || !user?.id) return;
                        const amt = Number(incomeAmountText);
                        setBusy(true);
                        try {
                          const res = await addOwnerMonthlyIncome({
                            familyId: family.id,
                            userId: user.id,
                            month: currentMonthKey,
                            sourceName: incomeSource,
                            amountRupees: amt,
                          });
                          if (res.error || !res.row) {
                            setToast({ message: res.error ?? 'Could not save income', tone: 'red' });
                          } else {
                            setOwnerIncomes((prev) => [...prev, res.row!]);
                            setIncomeSource('');
                            setIncomeAmountText('');
                          }
                        } finally {
                          setBusy(false);
                        }
                      }}
                    />
                  </View>
                </Card>

                {/* Dynamic Income List */}
                <Card tone="surface" padded={false}>
                  {ownerIncomes.length === 0 ? (
                    <Text style={{ color: colors.textMuted, padding: 16, fontFamily: fonts.medium }}>
                      No income items added for {monthLabel} yet.
                    </Text>
                  ) : (
                    <>
                      {ownerIncomes.map((inc, idx) => (
                        <View
                          key={inc.id}
                          style={[
                            styles.memberRow,
                            {
                              paddingHorizontal: spacing.lg,
                              paddingVertical: spacing.md,
                              borderTopWidth: idx > 0 ? 1 : 0,
                              borderTopColor: colors.border,
                            },
                          ]}
                        >
                          <View style={{ flex: 1 }}>
                            <Text style={[styles.memberName, { color: colors.text, fontFamily: fonts.bold }]}>
                              {inc.source_name}
                            </Text>
                          </View>
                          <Text style={[styles.memberName, { color: colors.green, fontFamily: fonts.bold }]}>
                            {formatIndianCurrency(Math.round(Number(inc.amount) * 100))}
                          </Text>
                          <Pressable
                            accessibilityLabel={`Delete ${inc.source_name}`}
                            onPress={async () => {
                              const res = await deleteOwnerMonthlyIncome(inc.id);
                              if (res.error) setToast({ message: res.error, tone: 'red' });
                              else setOwnerIncomes((prev) => prev.filter((x) => x.id !== inc.id));
                            }}
                            style={{ padding: 6 }}
                          >
                            <Trash2 size={18} color={colors.red} />
                          </Pressable>
                        </View>
                      ))}
                      <View
                        style={[
                          styles.memberRow,
                          {
                            paddingHorizontal: spacing.lg,
                            paddingVertical: spacing.md,
                            borderTopWidth: 1,
                            borderTopColor: colors.border,
                            backgroundColor: colors.surfaceAlt,
                          },
                        ]}
                      >
                        <Text style={[styles.memberName, { color: colors.text, fontFamily: fonts.bold, flex: 1 }]}>
                          Final Monthly Income ({ownerIncomes.length})
                        </Text>
                        <Text style={[styles.memberName, { color: colors.green, fontFamily: fonts.bold }]}>
                          {formatIndianCurrency(incomeVsExpense.totalIncomePaise)}
                        </Text>
                      </View>
                    </>
                  )}
                </Card>
              </View>
            ) : (
              <>
            {isPrimaryHead ? (
              <Card tone="surface" padded={false}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setInviteSheetOpen(true)}
                  style={[styles.actionRowItem, { paddingHorizontal: spacing.lg, paddingVertical: 14 }]}
                >
                  <View style={[styles.memberAvatar, { backgroundColor: colors.softPrimary }]}>
                    <UserPlus size={18} color={colors.primary} strokeWidth={2} />
                  </View>
                  <Text style={[styles.memberName, { color: colors.text, fontFamily: fonts.bold, flex: 1 }]}>
                    Invite member
                  </Text>
                  <ChevronRight size={18} color={colors.textMuted} strokeWidth={2} />
                </Pressable>
              </Card>
            ) : null}

            <View style={{ gap: spacing.sm }}>
              <Text style={[styles.sectionTitle, { color: colors.text, fontFamily: fonts.bold }]}>
                Members &amp; contributions ({monthLabel})
              </Text>
              <Card tone="surface" padded={false}>
                {members.map((m, idx) => {
                  const isMe = m.user_id === user?.id;
                  const initials = (m.profile_name || 'M').trim().slice(0, 2).toUpperCase();
                  const contrib = memberContributions.find((c) => c.userId === m.user_id);
                  const paidPaise = contrib?.paidPaise ?? 0;
                  const sharePaise = contrib?.sharePaise ?? 0;
                  const pct =
                    monthSpendPaise > 0 ? Math.round((paidPaise * 100) / monthSpendPaise) : 0;
                  return (
                    <Pressable
                      key={m.id}
                      onPress={() =>
                        router.push({ pathname: '/family/member/[id]', params: { id: m.user_id } })
                      }
                      style={[
                        styles.memberRow,
                        {
                          paddingHorizontal: spacing.lg,
                          paddingVertical: spacing.md,
                          borderTopWidth: idx > 0 ? 1 : 0,
                          borderTopColor: colors.border,
                        },
                      ]}
                    >
                      <View style={[styles.memberAvatar, { backgroundColor: colors.walletCardAlt }]}>
                        <Text style={[styles.avatarText, { color: colors.primary, fontFamily: fonts.bold }]}>
                          {initials}
                        </Text>
                      </View>
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text style={[styles.memberName, { color: colors.text, fontFamily: fonts.bold }]}>
                          {m.profile_name}
                          {isMe ? ' (You)' : ''}
                        </Text>
                        <Text style={[styles.smallMuted, { color: colors.textMuted, fontFamily: fonts.regular }]}>
                          {ROLE_LABELS[m.role]}
                          {m.relation ? ` · ${m.relation}` : ''}
                        </Text>
                        <Text style={[styles.smallMuted, { color: colors.primary, fontFamily: fonts.semibold }]}>
                          Paid {formatIndianCurrency(paidPaise)} ({pct}%) · Share {formatIndianCurrency(sharePaise)}
                        </Text>
                      </View>
                      {isPrimaryHead && !isMe ? (
                        <Button
                          label="Manage"
                          variant="secondary"
                          onPress={() => setSelectedMember(m)}
                        />
                      ) : (
                        <ChevronRight size={18} color={colors.textMuted} />
                      )}
                    </Pressable>
                  );
                })}
              </Card>
            </View>

            <View style={{ flexDirection: 'row', gap: spacing.sm }}>
              <Button
                label="+ Split family expense"
                variant="primary"
                icon={<Split size={16} color={colors.onAccent} />}
                onPress={() => router.push('/expense/add?mode=split')}
                style={{ flex: 1 }}
              />
              <Button
                label="Split history"
                variant="surface"
                onPress={() =>
                  router.push({ pathname: '/(tabs)/activity', params: { splitOnly: '1' } })
                }
              />
            </View>

            <Button
              label="Leave family"
              variant="red"
              fullWidth
              icon={<LogOut size={18} color={colors.onAccent} strokeWidth={2.5} />}
              onPress={() => setLeaveSheetOpen(true)}
            />
              </>
            )}
          </>
        )}
      </ScrollView>

      <BottomSheet
        visible={Boolean(selectedMember)}
        title={selectedMember ? `Manage ${selectedMember.profile_name}` : 'Manage member'}
        onClose={() => setSelectedMember(null)}
      >
        {selectedMember ? (
          <View style={{ gap: spacing.md }}>
            <Button
              label={
                selectedMember.role === 'co_head' ? 'Remove Co-head role' : 'Appoint as Co-head'
              }
              variant="blue"
              fullWidth
              loading={busy}
              icon={<ShieldCheck size={18} color={colors.onAccent} strokeWidth={2.5} />}
              onPress={() =>
                handleMemberAction(
                  () =>
                    setMemberRole(
                      selectedMember.user_id,
                      selectedMember.role === 'co_head' ? 'member' : 'co_head'
                    ),
                  selectedMember.role === 'co_head' ? 'Co-head removed' : 'Appointed Co-head'
                )
              }
            />
            <Button
              label="Transfer Primary headship"
              variant="primary"
              fullWidth
              loading={busy}
              icon={<Crown size={18} color={colors.onAccent} strokeWidth={2.5} />}
              onPress={() =>
                handleMemberAction(
                  () => transferHead(selectedMember.user_id),
                  'Primary headship transferred'
                )
              }
            />
            <Button
              label="Remove from family"
              variant="red"
              fullWidth
              loading={busy}
              icon={<UserMinus size={18} color={colors.onAccent} strokeWidth={2.5} />}
              onPress={() =>
                handleMemberAction(
                  () => removeMember(selectedMember.user_id),
                  'Member removed from family'
                )
              }
            />
          </View>
        ) : null}
      </BottomSheet>

      <BottomSheet
        visible={inviteSheetOpen}
        title="Invite member"
        onClose={() => setInviteSheetOpen(false)}
      >
        <View style={{ gap: spacing.md }}>
          <Card tone="surface">
            <View style={{ gap: 4 }}>
              <Text style={[styles.smallMuted, { color: colors.textMuted, fontFamily: fonts.medium }]}>
                One-time family invite code
              </Text>
              <Text style={[styles.inviteCode, { color: colors.text, fontFamily: fonts.bold }]}>
                {invite?.code ?? '--------'}
              </Text>
              <Text style={[styles.smallMuted, { color: colors.textMuted, fontFamily: fonts.regular }]}>
                {invite
                  ? `Expires ${new Date(invite.expires_at).toLocaleDateString('en-IN')}`
                  : 'No active code'}
              </Text>
            </View>
          </Card>

          <Button
            label="Share invite"
            variant="primary"
            fullWidth
            icon={<Share2 size={18} color="#FFFFFF" strokeWidth={2.2} />}
            onPress={() => void handleShareInvite()}
          />
          <Button
            label="Reset code"
            variant="surface"
            fullWidth
            loading={busy}
            icon={<RefreshCw size={18} color={colors.text} strokeWidth={2} />}
            onPress={handleResetInvite}
          />
          <Button
            label={
              family?.visibility === 'everyone_sees_all'
                ? 'Visibility: Everyone sees all'
                : 'Visibility: Private by default'
            }
            variant="secondary"
            fullWidth
            loading={busy}
            icon={<Eye size={18} color={colors.primary} strokeWidth={2} />}
            onPress={handleToggleVisibility}
          />
          <View style={styles.privacyNoteRow}>
            <Lock size={14} color={colors.textMuted} strokeWidth={2} />
            <Text style={[styles.smallMuted, { color: colors.textMuted, fontFamily: fonts.regular }]}>
              Private entries stay private.
            </Text>
          </View>
        </View>
      </BottomSheet>

      <BottomSheet
        visible={leaveSheetOpen}
        title="Leave family?"
        onClose={() => setLeaveSheetOpen(false)}
      >
        <View style={{ gap: spacing.md }}>
          <Text style={[styles.smallMuted, { color: colors.text, fontFamily: fonts.regular }]}>
            Your access to family data will end immediately. Past expenses stay in family history
            without private details.
          </Text>
          <Button
            label="Confirm leave"
            variant="red"
            fullWidth
            loading={busy}
            onPress={handleConfirmLeave}
          />
          <Button label="Cancel" variant="surface" fullWidth onPress={() => setLeaveSheetOpen(false)} />
        </View>
      </BottomSheet>

      <BottomSheet
        visible={renameSheetOpen}
        title="Rename family"
        onClose={() => setRenameSheetOpen(false)}
      >
        <View style={{ gap: spacing.md }}>
          <Input
            label="Family name"
            value={editFamilyName}
            onChangeText={setEditFamilyName}
            placeholder="e.g. Patel Family"
            maxLength={60}
            autoFocus
            returnKeyType="done"
            onSubmitEditing={() => void handleRenameFamily()}
          />
          <Button
            label="Save family name"
            variant="primary"
            fullWidth
            loading={busy}
            onPress={() => void handleRenameFamily()}
          />
          <Button label="Cancel" variant="surface" fullWidth onPress={() => setRenameSheetOpen(false)} />
        </View>
      </BottomSheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scroll: { flexGrow: 1 },
  title: { fontSize: 28 },
  chipRow: { flexDirection: 'row', gap: 10 },
  familyHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  familyName: { fontSize: 22 },
  metaText: { fontSize: 14, marginTop: 2 },
  sectionTitle: { fontSize: 18 },
  inviteBox: { gap: 2 },
  inviteCode: { fontSize: 24, letterSpacing: 2 },
  smallMuted: { fontSize: 14, lineHeight: 20 },
  rowGap: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  memberRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  memberName: { fontSize: 16 },
  walletIconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionRowItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  privacyNoteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  avatarRow: { flexDirection: 'row', alignItems: 'center' },
  avatarPill: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  memberAvatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontSize: 13 },
});
