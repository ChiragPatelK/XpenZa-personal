import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { BarChart3, Lock, Split, Users, User as UserIcon } from 'lucide-react-native';
import { useAuth } from '../../src/auth/AuthProvider';
import { useBudgets } from '../../src/budgets/BudgetsProvider';
import { compareMonthsPaise, computeBudgetDashboard, getIstMonthKey, getPreviousMonthKey } from '../../src/budgets/calculations';
import { Amount, BottomSheet, Button, Card, CategoryIconBadge, EmptyState, Toast } from '../../src/components';
import { useExpenses } from '../../src/expenses/ExpensesProvider';
import {
  calculateAmountPaidPaise,
  calculateFamilySpendingPaise,
  calculatePersonalBreakdown,
  calculatePersonalSpendingPaise,
  formatIndianCurrency,
} from '../../src/expenses/financialEngine';
import {
  getIstDateKey,
  groupByIstDay,
  isMaskedPrivateEntry,
} from '../../src/expenses/history';
import { formatIstDateTime } from '../../src/expenses/money';
import { useFamily } from '../../src/family/FamilyProvider';
import { fetchBillReminders, getUpcomingReminders, markBillReminderPaid } from '../../src/money/familyMoney';
import { useTheme } from '../../src/theme/ThemeProvider';
import type { BillReminder } from '../../src/types/database';

type DashboardMode = 'family' | 'personal';

function getLast7IstDays(): { key: string; shortLabel: string; fullLabel: string }[] {
  const days: { key: string; shortLabel: string; fullLabel: string }[] = [];
  const now = new Date();
  for (let i = 6; i >= 0; i--) {
    const d = new Date(now.getTime() - i * 86400000);
    const key = getIstDateKey(d);
    const shortLabel = new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      weekday: 'short',
    })
      .format(d)
      .slice(0, 3);
    const fullLabel = new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: 'numeric',
      month: 'short',
    }).format(d);
    days.push({ key, shortLabel, fullLabel });
  }
  return days;
}

export default function HomeScreen() {
  const router = useRouter();
  const { theme } = useTheme();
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

  const [mode, setMode] = useState<DashboardMode>('family');
  const [breakdownOpen, setBreakdownOpen] = useState(false);
  const [selectedBarKey, setSelectedBarKey] = useState<string | null>(null);
  const [toast, setToast] = useState<{ message: string; tone: 'green' | 'red' | 'yellow' } | null>(
    null
  );
  const [reminders, setReminders] = useState<BillReminder[]>([]);

  useEffect(() => {
    if (!user) return;
    void fetchBillReminders().then((r) => {
      if (!r.error) setReminders(r.reminders);
    });
  }, [user, expenses]);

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

  const {
    familyMonthPaise,
    familyPrevMonthPaise,
    personalBreakdown,
    personalPaidTotalPaise,
    personalPrevMonthPaise,
    budgetSummary,
    flaggedOwn,
    dayGroups,
    sevenDayBars,
  } = useMemo(() => {
    const famCurr = calculateFamilySpendingPaise(expenses, monthPrefix);
    const famPrev = calculateFamilySpendingPaise(expenses, prevMonthPrefix);
    const pBreakdown = calculatePersonalBreakdown(expenses, sharesByTxId, currentUserId, monthPrefix);
    const pPaid = calculateAmountPaidPaise(expenses, currentUserId, monthPrefix);
    const pPrev = calculatePersonalSpendingPaise(expenses, sharesByTxId, currentUserId, prevMonthPrefix);

    const bSummary = computeBudgetDashboard({
      transactions: expenses,
      budgets: currentMonthBudgets,
      categories,
      monthKey: monthPrefix,
      scope: isHead ? 'family' : 'personal',
      currentUserId: user?.id ?? null,
    });

    const flagged = expenses.filter(
      (e) => e.status === 'flagged' && user && e.user_id === user.id
    );

    const last7 = getLast7IstDays();
    const bars = last7.map((d) => {
      const dayTxs = expenses.filter((e) => getIstDateKey(e.occurred_at) === d.key);
      const paise =
        mode === 'family'
          ? calculateFamilySpendingPaise(dayTxs)
          : calculatePersonalSpendingPaise(dayTxs, sharesByTxId, currentUserId);
      return { ...d, paise };
    });

    const recentSource =
      mode === 'family'
        ? expenses.slice(0, 8)
        : expenses
            .filter((e) => {
              const payer = e.paid_by ?? e.user_id;
              const shares = sharesByTxId.get(e.id) ?? [];
              return (
                e.user_id === currentUserId ||
                payer === currentUserId ||
                shares.some((s) => s.userId === currentUserId)
              );
            })
            .slice(0, 8);

    return {
      familyMonthPaise: famCurr,
      familyPrevMonthPaise: famPrev,
      personalBreakdown: pBreakdown,
      personalPaidTotalPaise: pPaid,
      personalPrevMonthPaise: pPrev,
      budgetSummary: bSummary,
      flaggedOwn: flagged,
      dayGroups: groupByIstDay(recentSource),
      sevenDayBars: bars,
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
  ]);

  const maxBarPaise = useMemo(
    () => Math.max(1, ...sevenDayBars.map((b) => b.paise)),
    [sevenDayBars]
  );

  const activeBar = useMemo(() => {
    if (!sevenDayBars.length) return null;
    if (selectedBarKey) {
      return sevenDayBars.find((b) => b.key === selectedBarKey) ?? sevenDayBars[sevenDayBars.length - 1];
    }
    return sevenDayBars[sevenDayBars.length - 1];
  }, [sevenDayBars, selectedBarKey]);

  const heroComparisonText = useMemo(() => {
    const curr = mode === 'family' ? familyMonthPaise : personalBreakdown.totalPaise;
    const prev = mode === 'family' ? familyPrevMonthPaise : personalPrevMonthPaise;
    const cmp = compareMonthsPaise(curr, prev);
    if (cmp.percentChange === null) return 'First tracked month';
    if (cmp.percentChange === 0) return 'Same as last month';
    return `${Math.abs(cmp.percentChange)}% ${cmp.percentChange < 0 ? 'less' : 'more'} than last month`;
  }, [mode, familyMonthPaise, familyPrevMonthPaise, personalBreakdown.totalPaise, personalPrevMonthPaise]);

  const avatarInitial = (profile?.name || user?.email || 'X').trim().charAt(0).toUpperCase();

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
          { padding: spacing.lg, gap: spacing.lg, paddingBottom: 110 },
        ]}
      >
        {/* Top Brand + Avatar Header */}
        <View style={styles.headerRow}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.brand, { color: colors.text, fontFamily: fonts.bold }]}>
              XpenZa
            </Text>
            <Text style={[styles.subtitle, { color: colors.textMuted, fontFamily: fonts.medium }]}>
              {family ? family.name : 'No family yet'}
            </Text>
          </View>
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

        {/* Hero Wallet Card */}
        <View
          style={[
            styles.heroCard,
            {
              backgroundColor: mode === 'family' ? colors.walletCard : colors.personalCard,
              borderRadius: radii.xl,
            },
          ]}
        >
          <View style={styles.rowBetween}>
            <Text style={[styles.heroEyebrow, { fontFamily: fonts.semibold }]}>
              {mode === 'family' ? 'Family spending' : 'Your spending'} · {monthLabel}
            </Text>
            {mode === 'family' && budgetSummary.hasBudgets ? (
              <Pressable
                onPress={() => router.push('/(tabs)/budget')}
                style={styles.heroPill}
              >
                <Text style={[styles.heroPillText, { fontFamily: fonts.semibold }]}>
                  {budgetSummary.overspendPaise > 0
                    ? `Over ${formatIndianCurrency(budgetSummary.overspendPaise)}`
                    : `Safe ${formatIndianCurrency(budgetSummary.safeToSpendPaise)}`}
                </Text>
              </Pressable>
            ) : null}
          </View>

          <Text
            adjustsFontSizeToFit
            numberOfLines={1}
            style={[styles.heroAmount, { fontFamily: fonts.bold }]}
          >
            {formatIndianCurrency(
              mode === 'family' ? familyMonthPaise : personalBreakdown.totalPaise
            )}
          </Text>

          <Text style={[styles.heroSub, { fontFamily: fonts.medium }]}>
            {heroComparisonText}
          </Text>

          <View style={styles.heroDivider} />

          {mode === 'family' ? (
            <View style={styles.rowBetween}>
              <Text style={[styles.heroFooterLabel, { fontFamily: fonts.medium }]}>
                Paid by you: {formatIndianCurrency(personalPaidTotalPaise)}
              </Text>
              {budgetAlertCount > 0 ? (
                <Pressable onPress={() => router.push('/(tabs)/budget')}>
                  <Text style={[styles.heroFooterLink, { fontFamily: fonts.bold }]}>
                    {budgetAlertCount} budget alert{budgetAlertCount > 1 ? 's' : ''}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          ) : (
            <View style={styles.rowBetween}>
              <Text style={[styles.heroFooterLabel, { fontFamily: fonts.medium }]}>
                Paid for family: {formatIndianCurrency(personalPaidTotalPaise)}
              </Text>
              <Pressable
                testID="home-see-breakdown"
                onPress={() => setBreakdownOpen(true)}
              >
                <Text style={[styles.heroFooterLink, { fontFamily: fonts.bold }]}>
                  See breakdown
                </Text>
              </Pressable>
            </View>
          )}
        </View>

        {/* Quick Actions: Split expense + Spend analysis */}
        <View style={styles.quickRow}>
          <Pressable
            testID="home-quick-split"
            onPress={() => router.push('/expense/add?mode=split')}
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
              <Split size={18} color={colors.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.quickTitle, { color: colors.text, fontFamily: fonts.bold }]}>
                Split expense
              </Text>
              <Text style={[styles.quickSub, { color: colors.textMuted, fontFamily: fonts.medium }]}>
                Divide a bill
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
                Charts & trends
              </Text>
            </View>
          </Pressable>
        </View>

        {/* Interactive 7-day Spending Bar Chart */}
        <Card tone="surface">
          <View style={styles.rowBetween}>
            <View>
              <Text style={[styles.cardEyebrow, { color: colors.textMuted, fontFamily: fonts.medium }]}>
                Last 7 days
              </Text>
              <Text style={[styles.cardTitle, { color: colors.text, fontFamily: fonts.bold }]}>
                {activeBar ? `${activeBar.fullLabel} · ${formatIndianCurrency(activeBar.paise)}` : '₹0'}
              </Text>
            </View>
            <Pressable onPress={() => router.push('/analytics')}>
              <Text style={[styles.actionLinkText, { color: colors.primary, fontFamily: fonts.bold }]}>
                Details
              </Text>
            </Pressable>
          </View>

          <View style={styles.barsContainer}>
            {sevenDayBars.map((bar) => {
              const isSelected = activeBar?.key === bar.key;
              const pct = Math.max(8, Math.round((bar.paise / maxBarPaise) * 100));
              const fillColor =
                mode === 'family'
                  ? isSelected
                    ? colors.walletCard
                    : colors.primary
                  : isSelected
                    ? colors.personalCard
                    : colors.primary;
              return (
                <Pressable
                  key={bar.key}
                  onPress={() => setSelectedBarKey(bar.key)}
                  style={styles.barCol}
                >
                  <View style={styles.barTrack}>
                    <View
                      style={[
                        styles.barFill,
                        {
                          height: `${bar.paise === 0 ? 6 : pct}%`,
                          backgroundColor: bar.paise === 0 ? colors.border : fillColor,
                          opacity: isSelected || bar.paise === 0 ? 1 : 0.45,
                        },
                      ]}
                    />
                  </View>
                  <Text
                    style={[
                      styles.barLabel,
                      {
                        color: isSelected ? colors.text : colors.textMuted,
                        fontFamily: isSelected ? fonts.bold : fonts.medium,
                      },
                    ]}
                  >
                    {bar.shortLabel}
                  </Text>
                </Pressable>
              );
            })}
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
                    {b.name} · ₹{Number(b.amount).toFixed(0)} (Due {b.next_due})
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
            <Text style={[styles.sectionTitle, { color: colors.text, fontFamily: fonts.bold }]}>
              Needs check ({flaggedOwn.length})
            </Text>
            {flaggedOwn.map((item) => (
              <Card key={item.id} tone="pink">
                <View style={{ gap: spacing.sm }}>
                  <View style={styles.rowBetween}>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.itemTitle, { color: colors.onAccent, fontFamily: fonts.bold }]}>
                        {item.category_name ?? 'Uncategorised'}
                      </Text>
                      <Text style={[styles.itemSub, { color: colors.onAccent, fontFamily: fonts.medium }]}>
                        {item.note ?? 'Unclear entry'} · {formatIstDateTime(item.occurred_at)}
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
            ))}
          </View>
        ) : null}

        {/* Recent Activity */}
        <View style={{ gap: spacing.sm }}>
          <View style={styles.rowBetween}>
            <Text style={[styles.sectionTitle, { color: colors.text, fontFamily: fonts.bold }]}>
              Recent activity
            </Text>
            <Pressable onPress={() => router.push('/(tabs)/activity')}>
              <Text style={[styles.actionLinkText, { color: colors.primary, fontFamily: fonts.bold }]}>
                View all
              </Text>
            </Pressable>
          </View>

          {dayGroups.length === 0 ? (
            <EmptyState
              title="No expenses yet"
              description="Tap + below to add your first family expense or split a bill."
              actionLabel="Add expense"
              onAction={() => router.push('/expense/add')}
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
                            <CategoryIconBadge categoryName={item.category_name} />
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
                          polarity={
                            item.type === 'refund' || item.type === 'income' ? 'income' : 'expense'
                          }
                          showSign={item.type === 'refund' || item.type === 'income'}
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
              {formatIndianCurrency(personalBreakdown.individualPaise)}
            </Text>
          </View>
          <View style={styles.breakdownRow}>
            <Text style={[styles.breakdownLabel, { color: colors.textMuted, fontFamily: fonts.medium }]}>
              Your share of split bills
            </Text>
            <Text style={[styles.breakdownVal, { color: colors.text, fontFamily: fonts.bold }]}>
              {formatIndianCurrency(personalBreakdown.splitSharesPaise)}
            </Text>
          </View>
          <View style={styles.breakdownRow}>
            <Text style={[styles.breakdownLabel, { color: colors.textMuted, fontFamily: fonts.medium }]}>
              Private expenses
            </Text>
            <Text style={[styles.breakdownVal, { color: colors.text, fontFamily: fonts.bold }]}>
              {formatIndianCurrency(personalBreakdown.privatePaise)}
            </Text>
          </View>
          {personalBreakdown.refundReductionPaise > 0 ? (
            <View style={styles.breakdownRow}>
              <Text style={[styles.breakdownLabel, { color: colors.green, fontFamily: fonts.medium }]}>
                Refunds subtracted
              </Text>
              <Text style={[styles.breakdownVal, { color: colors.green, fontFamily: fonts.bold }]}>
                −{formatIndianCurrency(personalBreakdown.refundReductionPaise)}
              </Text>
            </View>
          ) : null}
          <View style={[styles.breakdownDivider, { backgroundColor: colors.border }]} />
          <View style={styles.breakdownRow}>
            <Text style={[styles.breakdownLabel, { color: colors.text, fontFamily: fonts.bold }]}>
              Net personal spending
            </Text>
            <Text style={[styles.breakdownVal, { color: colors.primary, fontFamily: fonts.bold }]}>
              {formatIndianCurrency(personalBreakdown.totalPaise)}
            </Text>
          </View>
          <View style={styles.breakdownRow}>
            <Text style={[styles.breakdownLabel, { color: colors.textMuted, fontFamily: fonts.medium }]}>
              Total paid for family
            </Text>
            <Text style={[styles.breakdownVal, { color: colors.text, fontFamily: fonts.bold }]}>
              {formatIndianCurrency(personalPaidTotalPaise)}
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
  cardEyebrow: { fontSize: 12 },
  cardTitle: { fontSize: 16, marginTop: 2 },
  barsContainer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    height: 92,
    marginTop: 14,
    gap: 8,
  },
  barCol: { flex: 1, alignItems: 'center', gap: 6, height: '100%', justifyContent: 'flex-end' },
  barTrack: {
    width: '100%',
    flex: 1,
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  barFill: { width: '68%', borderRadius: 6, minHeight: 4 },
  barLabel: { fontSize: 11 },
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
    paddingHorizontal: 6,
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
