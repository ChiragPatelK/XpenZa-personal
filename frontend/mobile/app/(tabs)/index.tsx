import React, { useEffect, useMemo, useState } from 'react';
import {
  LayoutAnimation,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  UIManager,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import {
  BarChart3,
  Eye,
  EyeOff,
  Lock,
  Plus,
  Users,
  User as UserIcon,
} from 'lucide-react-native';
import { useAuth } from '../../src/auth/AuthProvider';
import { useBudgets } from '../../src/budgets/BudgetsProvider';
import {
  compareMonthsPaise,
  computeBudgetDashboard,
  getIstMonthKey,
  getPreviousMonthKey,
} from '../../src/budgets/calculations';
import {
  Amount,
  BottomSheet,
  Button,
  CalendarStrip,
  Card,
  CategoryIconBadge,
  EmptyState,
  Toast,
} from '../../src/components';
import { useExpenses } from '../../src/expenses/ExpensesProvider';
import {
  calculateAmountPaidPaise,
  calculateFamilySpendingPaise,
  calculatePersonalBreakdown,
  calculatePersonalSpendingPaise,
  formatIndianCurrency,
  getDailySpending,
} from '../../src/expenses/financialEngine';
import {
  getIstDateKey,
  groupByIstDay,
  isMaskedPrivateEntry,
} from '../../src/expenses/history';
import { formatIstDateTime } from '../../src/expenses/money';
import { useFamily } from '../../src/family/FamilyProvider';
import {
  fetchBillReminders,
  getUpcomingReminders,
  markBillReminderPaid,
} from '../../src/money/familyMoney';
import { useTheme } from '../../src/theme/ThemeProvider';
import type { BillReminder } from '../../src/types/database';

type DashboardMode = 'family' | 'personal';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

export default function HomeScreen() {
  const router = useRouter();
  const { theme, hideAmounts, toggleHideAmounts } = useTheme();
  const { colors, fonts, spacing, radii } = theme;
  const { user, profile } = useAuth();
  const { family, members, myRole } = useFamily();
  const {
    expenses,
    sharesByTxId,
    categories,
    loading,
    offlineCounts,
    syncOfflineNow,
    refreshExpenses,
    approveFlagged,
    rejectFlagged,
  } = useExpenses();
  const { currentMonthBudgets, budgetAlertCount } = useBudgets();

  const todayKey = getIstDateKey(new Date());
  const [mode, setMode] = useState<DashboardMode>('family');
  const [selectedDateKey, setSelectedDateKey] = useState<string>(todayKey);
  const [breakdownOpen, setBreakdownOpen] = useState(false);
  const [insightDismissed, setInsightDismissed] = useState(false);
  const [toast, setToast] = useState<{ message: string; tone: 'green' | 'red' | 'yellow' } | null>(
    null
  );
  const [reminders, setReminders] = useState<BillReminder[]>([]);

  useEffect(() => {
    if (!user?.id) return;
    void fetchBillReminders().then((r) => {
      if (!r.error) setReminders(r.reminders);
    });
  }, [user?.id]);

  const upcomingBills = useMemo(() => getUpcomingReminders(reminders, 7), [reminders]);
  const monthPrefix = getIstMonthKey();
  const prevMonthPrefix = getPreviousMonthKey(monthPrefix);
  const isHead = myRole === 'primary_head' || myRole === 'co_head';
  const currentUserId = user?.id ?? '';

  const monthLabel = useMemo(
    () =>
      new Intl.DateTimeFormat('en-IN', {
        timeZone: 'Asia/Kolkata',
        month: 'long',
        year: 'numeric',
      }).format(new Date()),
    []
  );

  const memberNameMap = useMemo(
    () => new Map(members.map((m) => [m.user_id, m.profile_name])),
    [members]
  );

  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories]
  );

  const {
    familyMonthPaise,
    familyPrevMonthPaise,
    personalBreakdown,
    personalPaidTotalPaise,
    personalPrevMonthPaise,
    budgetSummary,
    flaggedOwn,
    activeDates,
    selectedDaySummary,
    dayGroups,
  } = useMemo(() => {
    const famCurr = calculateFamilySpendingPaise(expenses, monthPrefix);
    const famPrev = calculateFamilySpendingPaise(expenses, prevMonthPrefix);
    const pBreakdown = calculatePersonalBreakdown(expenses, sharesByTxId, currentUserId, monthPrefix);
    const pPaid = calculateAmountPaidPaise(expenses, currentUserId, monthPrefix);
    const pPrev = calculatePersonalSpendingPaise(
      expenses,
      sharesByTxId,
      currentUserId,
      prevMonthPrefix
    );

    const bSummary = computeBudgetDashboard({
      transactions: expenses,
      budgets: currentMonthBudgets,
      categories,
      monthKey: monthPrefix,
      scope: isHead ? 'family' : 'personal',
      currentUserId: user?.id ?? null,
      sharesByTxId,
    });

    const flagged = expenses.filter(
      (e) => e.status === 'flagged' && user && e.user_id === user.id
    );

    const activeDateSet = new Set<string>();
    for (const tx of expenses) {
      if (tx.deleted_at || tx.is_demo || tx.status === 'flagged' || tx.type !== 'expense') continue;
      if (mode === 'family' && tx.is_private) continue;
      activeDateSet.add(getIstDateKey(tx.occurred_at));
    }

    const daySum = getDailySpending(
      expenses,
      sharesByTxId,
      selectedDateKey,
      mode,
      currentUserId
    );

    const recentSource =
      selectedDateKey !== todayKey
        ? daySum.transactions
        : (mode === 'family'
            ? expenses.filter((e) => e.type !== 'income' && e.type !== 'transfer' && !e.is_private)
            : expenses.filter((e) => {
                if (e.type === 'income' || e.type === 'transfer') return false;
                const payer = e.paid_by ?? e.user_id;
                const shares = sharesByTxId.get(e.id) ?? [];
                return (
                  e.user_id === currentUserId ||
                  payer === currentUserId ||
                  shares.some((s) => s.userId === currentUserId)
                );
              })
          ).slice(0, 8);

    return {
      familyMonthPaise: famCurr,
      familyPrevMonthPaise: famPrev,
      personalBreakdown: pBreakdown,
      personalPaidTotalPaise: pPaid,
      personalPrevMonthPaise: pPrev,
      budgetSummary: bSummary,
      flaggedOwn: flagged,
      activeDates: activeDateSet,
      selectedDaySummary: daySum,
      dayGroups: groupByIstDay(recentSource),
    };
  }, [
    expenses,
    sharesByTxId,
    currentUserId,
    monthPrefix,
    prevMonthPrefix,
    currentMonthBudgets,
    categories,
    isHead,
    user,
    mode,
    selectedDateKey,
    todayKey,
  ]);

  const heroComparisonText = useMemo(() => {
    const curr = mode === 'family' ? familyMonthPaise : personalBreakdown.totalPaise;
    const prev = mode === 'family' ? familyPrevMonthPaise : personalPrevMonthPaise;
    const cmp = compareMonthsPaise(curr, prev);
    if (cmp.percentChange === null) return 'First tracked month';
    if (cmp.percentChange === 0) return 'Same as last month';
    return `${Math.abs(cmp.percentChange)}% ${cmp.percentChange < 0 ? 'less' : 'more'} than last month`;
  }, [
    mode,
    familyMonthPaise,
    familyPrevMonthPaise,
    personalBreakdown.totalPaise,
    personalPrevMonthPaise,
  ]);

  const selectedDayLabel = useMemo(() => {
    if (selectedDateKey === todayKey) return 'Today';
    const [y, m, d] = selectedDateKey.split('-').map(Number);
    return new Intl.DateTimeFormat('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(Date.UTC(y, m - 1, d)));
  }, [selectedDateKey, todayKey]);

  const avatarInitial = (profile?.name || user?.email || 'X').trim().charAt(0).toUpperCase();
  const maskText = (val: string) => (hideAmounts ? '₹••••••' : val);

  const handleApprove = async (id: string) => {
    const res = await approveFlagged(id);
    if (res.error) setToast({ message: res.error, tone: 'red' });
    else setToast({ message: 'Entry approved', tone: 'green' });
  };

  const handleReject = async (id: string) => {
    const res = await rejectFlagged(id);
    if (res.error) setToast({ message: res.error, tone: 'red' });
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top']}>
      <ScrollView
        refreshControl={
          <RefreshControl refreshing={loading} onRefresh={() => void refreshExpenses()} />
        }
        contentContainerStyle={[
          styles.scroll,
          { padding: spacing.lg, gap: spacing.lg, paddingBottom: 132 },
        ]}
      >
        {/* Top Brand + Hide Amounts + Avatar Header */}
        <View style={styles.headerRow}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.brand, { color: colors.text, fontFamily: fonts.bold }]}>
              XpenZa
            </Text>
            <Text style={[styles.subtitle, { color: colors.textMuted, fontFamily: fonts.medium }]}>
              {family ? family.name : 'No family yet'}
            </Text>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={hideAmounts ? 'Show amounts' : 'Hide amounts'}
              onPress={toggleHideAmounts}
              style={[
                styles.iconBtn,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                  borderWidth: theme.borders.thin,
                },
              ]}
            >
              {hideAmounts ? (
                <EyeOff size={18} color={colors.text} />
              ) : (
                <Eye size={18} color={colors.text} />
              )}
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Profile and settings"
              testID="home-settings-button"
              onPress={() => router.push('/settings')}
              style={[
                styles.avatarBtn,
                {
                  backgroundColor: colors.softPrimary,
                  borderColor: colors.border,
                  borderWidth: theme.borders.thin,
                },
              ]}
            >
              <Text style={[styles.avatarText, { color: colors.primary, fontFamily: fonts.bold }]}>
                {avatarInitial}
              </Text>
            </Pressable>
          </View>
        </View>

        {/* Family | Personal Segmented Control */}
        <View
          style={[
            styles.segmentWrap,
            { backgroundColor: colors.surfaceAlt, borderRadius: radii.md, padding: 3 },
          ]}
        >
          <Pressable
            testID="home-mode-family"
            onPress={() => setMode('family')}
            style={[
              styles.segmentBtn,
              {
                backgroundColor: mode === 'family' ? colors.surface : 'transparent',
                borderRadius: radii.sm,
              },
            ]}
          >
            <Users size={15} color={mode === 'family' ? colors.text : colors.textMuted} />
            <Text
              style={[
                styles.segmentText,
                {
                  color: mode === 'family' ? colors.text : colors.textMuted,
                  fontFamily: mode === 'family' ? fonts.bold : fonts.medium,
                },
              ]}
            >
              Family
            </Text>
          </Pressable>
          <Pressable
            testID="home-mode-personal"
            onPress={() => setMode('personal')}
            style={[
              styles.segmentBtn,
              {
                backgroundColor: mode === 'personal' ? colors.surface : 'transparent',
                borderRadius: radii.sm,
              },
            ]}
          >
            <UserIcon size={15} color={mode === 'personal' ? colors.text : colors.textMuted} />
            <Text
              style={[
                styles.segmentText,
                {
                  color: mode === 'personal' ? colors.text : colors.textMuted,
                  fontFamily: mode === 'personal' ? fonts.bold : fonts.medium,
                },
              ]}
            >
              Personal
            </Text>
          </Pressable>
        </View>

        {toast ? (
          <Toast
            visible
            message={toast.message}
            tone={toast.tone}
            onDismiss={() => setToast(null)}
          />
        ) : null}

        {/* Apple Wallet Stacked Family & Personal Cards */}
        <View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={mode === 'family' ? 'Switch to Personal wallet card' : 'Switch to Family wallet card'}
            onPress={() => {
              LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
              setMode((prev) => (prev === 'family' ? 'personal' : 'family'));
            }}
            style={[
              styles.peekCard,
              {
                backgroundColor: mode === 'family' ? colors.personalCard : colors.walletCard,
                borderTopLeftRadius: radii.xl,
                borderTopRightRadius: radii.xl,
              },
            ]}
          >
            <Text style={[styles.peekTitle, { fontFamily: fonts.bold }]}>
              {mode === 'family' ? 'Personal' : 'Family'}
            </Text>
            <Text style={[styles.peekAmt, { fontFamily: fonts.bold }]}>
              {maskText(
                formatIndianCurrency(
                  mode === 'family' ? personalBreakdown.totalPaise : familyMonthPaise
                )
              )}
            </Text>
          </Pressable>

          <View
            style={[
              styles.heroCard,
              {
                backgroundColor: mode === 'family' ? colors.walletCard : colors.personalCard,
                borderRadius: radii.xl,
                marginTop: -12,
              },
            ]}
          >
          <View style={styles.rowBetween}>
            <Text style={[styles.heroEyebrow, { fontFamily: fonts.semibold }]}>
              {mode === 'family' ? 'Family spending' : 'Your spending'} · {monthLabel}
            </Text>
            {mode === 'family' && budgetSummary.hasBudgets ? (
              <Pressable onPress={() => router.push('/(tabs)/budget')} style={styles.heroPill}>
                <Text style={[styles.heroPillText, { fontFamily: fonts.semibold }]}>
                  {budgetSummary.overspendPaise > 0
                    ? `Over ${maskText(formatIndianCurrency(budgetSummary.overspendPaise))}`
                    : `Safe ${maskText(formatIndianCurrency(budgetSummary.safeToSpendPaise))}`}
                </Text>
              </Pressable>
            ) : null}
          </View>

          <Text
            adjustsFontSizeToFit
            numberOfLines={1}
            style={[styles.heroAmount, { fontFamily: fonts.bold }]}
          >
            {maskText(
              formatIndianCurrency(
                mode === 'family' ? familyMonthPaise : personalBreakdown.totalPaise
              )
            )}
          </Text>

          <Text style={[styles.heroSub, { fontFamily: fonts.medium }]}>
            {heroComparisonText}
          </Text>

          <View style={styles.heroDivider} />

          <View style={styles.rowBetween}>
            <Text style={[styles.heroFooterLabel, { fontFamily: fonts.medium }]}>
              {mode === 'family' ? 'Paid by you' : 'Paid for family'}:{' '}
              {maskText(formatIndianCurrency(personalPaidTotalPaise))}
            </Text>
            {mode === 'personal' ? (
              <Pressable testID="home-see-breakdown" onPress={() => setBreakdownOpen(true)}>
                <Text style={[styles.heroFooterLink, { fontFamily: fonts.bold }]}>
                  Breakdown
                </Text>
              </Pressable>
            ) : null}
          </View>
        </View>
        </View>

        {/* Quick Actions: Add expense + Spend analysis */}
        <View style={styles.quickRow}>
          <Pressable
            testID="home-quick-add"
            onPress={() => router.push('/expense/add')}
            style={[
              styles.quickActionBtn,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                borderWidth: theme.borders.thin,
                borderRadius: radii.lg,
              },
            ]}
          >
            <View style={[styles.quickIconCircle, { backgroundColor: colors.softPrimary }]}>
              <Plus size={18} color={colors.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.quickTitle, { color: colors.text, fontFamily: fonts.bold }]}>
                Add expense
              </Text>
              <Text style={[styles.quickSub, { color: colors.textMuted, fontFamily: fonts.medium }]}>
                Quick log
              </Text>
            </View>
          </Pressable>

          <Pressable
            testID="home-quick-analysis"
            onPress={() => router.push('/analytics')}
            style={[
              styles.quickActionBtn,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                borderWidth: theme.borders.thin,
                borderRadius: radii.lg,
              },
            ]}
          >
            <View style={[styles.quickIconCircle, { backgroundColor: colors.softPrimary }]}>
              <BarChart3 size={18} color={colors.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.quickTitle, { color: colors.text, fontFamily: fonts.bold }]}>
                Spend analysis
              </Text>
              <Text style={[styles.quickSub, { color: colors.textMuted, fontFamily: fonts.medium }]}>
                Heatmap & trends
              </Text>
            </View>
          </Pressable>
        </View>

        {/* Contextual Insight (max 1 prioritized banner) */}
        {!insightDismissed && budgetAlertCount > 0 ? (
          <Card tone="surface">
            <View style={styles.rowBetween}>
              <Pressable
                onPress={() => router.push('/(tabs)/budget')}
                style={{ flex: 1, gap: 2 }}
              >
                <Text style={[styles.tag, { color: colors.primary, fontFamily: fonts.bold }]}>
                  BUDGET ATTENTION
                </Text>
                <Text style={[styles.itemSub, { color: colors.text, fontFamily: fonts.medium }]}>
                  {budgetAlertCount} category budget alert{budgetAlertCount > 1 ? 's' : ''} this month. Tap to review.
                </Text>
              </Pressable>
              <Pressable onPress={() => setInsightDismissed(true)}>
                <Text style={[styles.actionLinkText, { color: colors.textMuted, fontFamily: fonts.medium }]}>
                  Dismiss
                </Text>
              </Pressable>
            </View>
          </Card>
        ) : null}

        {/* Daily Expense Calendar Strip + Selected Day Summary */}
        <Card tone="surface">
          <View style={{ gap: spacing.md }}>
            <CalendarStrip
              selectedDateKey={selectedDateKey}
              onSelectDate={setSelectedDateKey}
              activeDates={activeDates}
            />
            <View style={[styles.daySummaryBar, { borderTopColor: colors.border }]}>
              <View>
                <Text style={[styles.cardEyebrow, { color: colors.textMuted, fontFamily: fonts.medium }]}>
                  {selectedDayLabel} · {selectedDaySummary.count} expense
                  {selectedDaySummary.count === 1 ? '' : 's'}
                </Text>
                <Text style={[styles.cardTitle, { color: colors.text, fontFamily: fonts.bold }]}>
                  {maskText(formatIndianCurrency(selectedDaySummary.totalPaise))}
                </Text>
              </View>
              <Pressable
                onPress={() =>
                  router.push({ pathname: '/expense/add', params: { date: selectedDateKey } })
                }
                style={[
                  styles.addDayBtn,
                  { backgroundColor: colors.softPrimary, borderRadius: radii.md },
                ]}
              >
                <Plus size={14} color={colors.primary} />
                <Text style={[styles.addDayText, { color: colors.primary, fontFamily: fonts.bold }]}>
                  Add
                </Text>
              </Pressable>
            </View>
          </View>
        </Card>

        {/* Attention Banners: Offline Queue, Upcoming Bills, Flagged Entries */}
        {offlineCounts.pending + offlineCounts.failed > 0 ? (
          <Card tone={offlineCounts.failed > 0 ? 'red' : 'blue'}>
            <View style={styles.monthRow}>
              <Text style={[styles.monthLabel, { color: colors.onAccent, fontFamily: fonts.bold, flex: 1 }]}>
                Offline queue: {offlineCounts.pending} pending
                {offlineCounts.failed > 0 ? `, ${offlineCounts.failed} failed` : ''}
              </Text>
              <Button
                label="Sync now"
                variant="surface"
                onPress={async () => {
                  const res = await syncOfflineNow();
                  setToast({
                    message: `Synced ${res.synced}, remaining ${res.remaining}`,
                    tone: res.failed > 0 ? 'red' : 'green',
                  });
                }}
              />
            </View>
          </Card>
        ) : null}

        {upcomingBills.length > 0 ? (
          <Card tone="surface">
            <View style={{ gap: spacing.xs }}>
              <Text style={[styles.tag, { color: colors.text, fontFamily: fonts.bold }]}>
                BILLS DUE IN NEXT 7 DAYS ({upcomingBills.length})
              </Text>
              {upcomingBills.map((b) => (
                <View key={b.id} style={styles.monthRow}>
                  <Text style={[styles.monthLabel, { color: colors.text, fontFamily: fonts.medium, flex: 1 }]}>
                    {b.name} · {maskText(`₹${Number(b.amount).toFixed(0)}`)} (Due {b.next_due})
                  </Text>
                  <Button
                    label="Paid"
                    variant="green"
                    onPress={async () => {
                      const res = await markBillReminderPaid(b.id);
                      if (res.error) setToast({ message: res.error, tone: 'red' });
                      else {
                        const r = await fetchBillReminders();
                        if (!r.error) setReminders(r.reminders);
                        setToast({ message: 'Bill marked paid', tone: 'green' });
                      }
                    }}
                  />
                </View>
              ))}
            </View>
          </Card>
        ) : null}

        {flaggedOwn.length > 0 ? (
          <View style={{ gap: spacing.sm }}>
            <View style={styles.rowBetween}>
              <Text style={[styles.sectionTitle, { color: colors.text, fontFamily: fonts.bold }]}>
                Needs review ({flaggedOwn.length})
              </Text>
              <Pressable onPress={() => router.push('/review')}>
                <Text style={[styles.actionLinkText, { color: colors.primary, fontFamily: fonts.bold }]}>
                  {flaggedOwn.length > 2 ? `View more (${flaggedOwn.length})` : 'View all'}
                </Text>
              </Pressable>
            </View>
            {flaggedOwn.slice(0, 2).map((item) => (
              <Pressable
                key={item.id}
                onPress={() =>
                  router.push({ pathname: '/expense/[id]', params: { id: item.id } })
                }
              >
                <Card tone="pink">
                  <View style={{ gap: spacing.sm }}>
                    <View style={styles.rowBetween}>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.itemTitle, { color: colors.onAccent, fontFamily: fonts.bold }]}>
                          {item.category_name ?? 'Uncategorised'}
                        </Text>
                        <Text style={[styles.itemSub, { color: colors.onAccent, fontFamily: fonts.medium }]}>
                          {item.note ?? 'Unclear entry'} · {formatIstDateTime(item.occurred_at)} · Tap to edit
                        </Text>
                      </View>
                      <Amount value={Number(item.amount)} size="md" onAccentBackground />
                    </View>
                    <View style={styles.flagActions}>
                      <Button
                        label="Approve"
                        variant="green"
                        onPress={() => void handleApprove(item.id)}
                        style={{ flex: 1 }}
                      />
                      <Button
                        label="Reject"
                        variant="surface"
                        onPress={() => void handleReject(item.id)}
                        style={{ flex: 1 }}
                      />
                    </View>
                  </View>
                </Card>
              </Pressable>
            ))}
          </View>
        ) : null}

        {/* Recent Activity (or Selected Day Transactions) */}
        <View style={{ gap: spacing.sm }}>
          <View style={styles.rowBetween}>
            <Text style={[styles.sectionTitle, { color: colors.text, fontFamily: fonts.bold }]}>
              {selectedDateKey === todayKey ? 'Recent activity' : `Expenses on ${selectedDayLabel}`}
            </Text>
            <Pressable onPress={() => router.push('/(tabs)/activity')}>
              <Text style={[styles.actionLinkText, { color: colors.primary, fontFamily: fonts.bold }]}>
                View all
              </Text>
            </Pressable>
          </View>

          {dayGroups.length === 0 ? (
            <EmptyState
              title={selectedDateKey === todayKey ? 'No expenses yet' : 'No expenses on this day'}
              description="Tap + below to add an expense or split a bill."
              actionLabel="Add expense"
              onAction={() =>
                router.push({ pathname: '/expense/add', params: { date: selectedDateKey } })
              }
            />
          ) : (
            dayGroups.map((group) => (
              <View key={group.dateKey} style={{ gap: spacing.xs }}>
                <Text style={[styles.dayHeader, { color: colors.textMuted, fontFamily: fonts.bold }]}>
                  {group.label}
                </Text>
                <Card tone="surface" padded={false}>
                  {group.items.map((item, idx) => {
                    const masked = isMaskedPrivateEntry(item, user?.id ?? null);
                    const rowTitle = masked
                      ? `${item.owner_name} · Private`
                      : item.note?.trim() || item.category_name || 'Expense';
                    const payerId = item.paid_by ?? item.user_id;
                    const payerName =
                      payerId === user?.id ? 'You' : memberNameMap.get(payerId) ?? item.owner_name;
                    const isSplit = item.split_method && item.split_method !== 'none';
                    const catObj = item.category_id ? categoryMap.get(item.category_id) : undefined;
                    const subParts = [
                      masked ? 'Private' : `Paid by ${payerName}`,
                      isSplit ? 'Split' : null,
                      item.status === 'pending_sync' ? 'Pending sync' : null,
                      !masked && item.payment_method ? item.payment_method : null,
                    ].filter(Boolean);

                    return (
                      <Pressable
                        key={item.id}
                        onPress={() =>
                          router.push({ pathname: '/expense/[id]', params: { id: item.id } })
                        }
                        style={[
                          styles.txRow,
                          idx > 0 && {
                            borderTopWidth: StyleSheet.hairlineWidth,
                            borderTopColor: colors.border,
                          },
                        ]}
                      >
                        <View style={styles.txLeft}>
                          {masked ? (
                            <View style={[styles.privateBadge, { backgroundColor: colors.surfaceAlt }]}>
                              <Lock size={16} color={colors.textMuted} strokeWidth={2} />
                            </View>
                          ) : (
                            <CategoryIconBadge
                              categoryName={item.category_name}
                              iconName={catObj?.icon}
                              customColor={catObj?.color}
                            />
                          )}
                          <View style={{ flex: 1 }}>
                            <Text
                              style={[styles.itemTitle, { color: colors.text, fontFamily: fonts.semibold }]}
                              numberOfLines={1}
                            >
                              {rowTitle}
                            </Text>
                            <Text
                              style={[styles.itemSub, { color: colors.textMuted, fontFamily: fonts.medium }]}
                              numberOfLines={1}
                            >
                              {subParts.join(' · ')}
                            </Text>
                          </View>
                        </View>
                        <Amount
                          value={Number(item.amount)}
                          size="md"
                          polarity={item.type === 'refund' ? 'income' : 'expense'}
                          showSign={item.type === 'refund'}
                        />
                      </Pressable>
                    );
                  })}
                </Card>
              </View>
            ))
          )}
        </View>
      </ScrollView>

      {/* Personal Paid-for-Family Breakdown Sheet */}
      <BottomSheet
        visible={breakdownOpen}
        onClose={() => setBreakdownOpen(false)}
        title={`Your spending breakdown · ${monthLabel}`}
      >
        <View style={{ gap: spacing.md }}>
          <View style={styles.breakdownRow}>
            <Text style={[styles.breakdownLabel, { color: colors.textMuted, fontFamily: fonts.medium }]}>
              Paid directly (non-split)
            </Text>
            <Text style={[styles.breakdownVal, { color: colors.text, fontFamily: fonts.bold }]}>
              {maskText(formatIndianCurrency(personalBreakdown.individualPaise))}
            </Text>
          </View>
          <View style={styles.breakdownRow}>
            <Text style={[styles.breakdownLabel, { color: colors.textMuted, fontFamily: fonts.medium }]}>
              Your share of split bills
            </Text>
            <Text style={[styles.breakdownVal, { color: colors.text, fontFamily: fonts.bold }]}>
              {maskText(formatIndianCurrency(personalBreakdown.splitSharesPaise))}
            </Text>
          </View>
          <View style={styles.breakdownRow}>
            <Text style={[styles.breakdownLabel, { color: colors.textMuted, fontFamily: fonts.medium }]}>
              Private expenses
            </Text>
            <Text style={[styles.breakdownVal, { color: colors.text, fontFamily: fonts.bold }]}>
              {maskText(formatIndianCurrency(personalBreakdown.privatePaise))}
            </Text>
          </View>
          {personalBreakdown.refundReductionPaise > 0 ? (
            <View style={styles.breakdownRow}>
              <Text style={[styles.breakdownLabel, { color: colors.green, fontFamily: fonts.medium }]}>
                Refunds subtracted
              </Text>
              <Text style={[styles.breakdownVal, { color: colors.green, fontFamily: fonts.bold }]}>
                −{maskText(formatIndianCurrency(personalBreakdown.refundReductionPaise))}
              </Text>
            </View>
          ) : null}
          <View style={[styles.breakdownDivider, { backgroundColor: colors.border }]} />
          <View style={styles.breakdownRow}>
            <Text style={[styles.breakdownLabel, { color: colors.text, fontFamily: fonts.bold }]}>
              Net personal spending
            </Text>
            <Text style={[styles.breakdownVal, { color: colors.primary, fontFamily: fonts.bold }]}>
              {maskText(formatIndianCurrency(personalBreakdown.totalPaise))}
            </Text>
          </View>
          <View style={styles.breakdownRow}>
            <Text style={[styles.breakdownLabel, { color: colors.textMuted, fontFamily: fonts.medium }]}>
              Total paid for family
            </Text>
            <Text style={[styles.breakdownVal, { color: colors.text, fontFamily: fonts.bold }]}>
              {maskText(formatIndianCurrency(personalPaidTotalPaise))}
            </Text>
          </View>
        </View>
      </BottomSheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { flexGrow: 1 },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  brand: { fontSize: 28, lineHeight: 32, letterSpacing: -0.6 },
  subtitle: { fontSize: 13 },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontSize: 16 },
  segmentWrap: { flexDirection: 'row', gap: 4 },
  segmentBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
  },
  segmentText: { fontSize: 14 },
  peekCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: 22,
    marginHorizontal: 8,
  },
  peekTitle: { color: 'rgba(255,255,255,0.9)', fontSize: 13 },
  peekAmt: { color: 'rgba(255,255,255,0.92)', fontSize: 14 },
  heroCard: {
    padding: 20,
    gap: 8,
  },
  heroEyebrow: { color: 'rgba(255,255,255,0.85)', fontSize: 13 },
  heroPill: {
    backgroundColor: 'rgba(255,255,255,0.16)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  askAiHeroPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255,255,255,0.2)',
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 999,
  },
  heroPillText: { color: '#FFFFFF', fontSize: 12 },
  heroAmount: { color: '#FFFFFF', fontSize: 36, lineHeight: 42, letterSpacing: -0.8 },
  heroSub: { color: 'rgba(255,255,255,0.82)', fontSize: 13 },
  heroDivider: { height: 1, backgroundColor: 'rgba(255,255,255,0.16)', marginVertical: 4 },
  heroFooterLabel: { color: 'rgba(255,255,255,0.9)', fontSize: 13 },
  heroFooterLink: { color: '#FFFFFF', fontSize: 13, textDecorationLine: 'underline' },
  quickRow: { flexDirection: 'row', gap: 12 },
  quickActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
  },
  quickIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickTitle: { fontSize: 14 },
  quickSub: { fontSize: 12 },
  daySummaryBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  addDayBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  addDayText: { fontSize: 13 },
  cardEyebrow: { fontSize: 12 },
  cardTitle: { fontSize: 18, marginTop: 2 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  monthRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  monthLabel: { fontSize: 14 },
  sectionTitle: { fontSize: 17 },
  dayHeader: { fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.4, marginTop: 4 },
  tag: { fontSize: 11, letterSpacing: 0.6 },
  txRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    paddingHorizontal: 12,
    gap: 10,
  },
  txLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  privateBadge: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemTitle: { fontSize: 15 },
  itemSub: { fontSize: 12, marginTop: 1 },
  flagActions: { flexDirection: 'row', gap: 8 },
  actionLinkText: { fontSize: 14 },
  breakdownRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  breakdownLabel: { fontSize: 14 },
  breakdownVal: { fontSize: 15 },
  breakdownDivider: { height: 1 },
});
