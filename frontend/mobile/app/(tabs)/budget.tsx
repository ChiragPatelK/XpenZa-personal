import React, { useMemo, useState } from 'react';
import { useRouter } from 'expo-router';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AlertTriangle, Bell, ChevronLeft, ChevronRight, Lock, PiggyBank, Trash2, Users } from 'lucide-react-native';
import { useAuth } from '../../src/auth/AuthProvider';
import { useBudgets } from '../../src/budgets/BudgetsProvider';
import {
  BudgetJar,
  DashboardScope,
  compareMonthsPaise,
  computeBudgetDashboard,
  getIstMonthKey,
  getPreviousMonthKey,
} from '../../src/budgets/calculations';
import {
  Amount,
  BottomSheet,
  Button,
  Card,
  CategoryIconBadge,
  Chip,
  EmptyState,
  Input,
  Toast,
} from '../../src/components';
import { useExpenses } from '../../src/expenses/ExpensesProvider';
import { formatIndianCurrency } from '../../src/expenses/financialEngine';
import { paiseToAmountString, parseAmountToPaise } from '../../src/expenses/money';
import { useFamily } from '../../src/family/FamilyProvider';
import { BillRemindersSection } from '../../src/money/BillRemindersSection';
import { useTheme } from '../../src/theme/ThemeProvider';

function formatMonthTitle(monthKey: string): string {
  const [y, m] = monthKey.split('-').map((n) => Number.parseInt(n, 10));
  const d = new Date(Date.UTC(y, m - 1, 15));
  return new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric' }).format(d);
}

function shiftMonth(monthKey: string, delta: number): string {
  const [y, m] = monthKey.split('-').map((n) => Number.parseInt(n, 10));
  const d = new Date(Date.UTC(y, m - 1 + delta, 15));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

export default function BudgetTabScreen() {
  const router = useRouter();
  const { theme } = useTheme();
  const { colors, fonts, spacing } = theme;
  const { user } = useAuth();
  const { myRole, members } = useFamily();
  const { expenses, categories, sharesByTxId, refreshExpenses } = useExpenses();
  const {
    budgets,
    notifications,
    selectedMonth,
    setSelectedMonth,
    loading,
    refreshBudgets,
    upsertBudget,
    deleteBudget,
    markNotificationRead,
  } = useBudgets();

  const canManage = myRole === 'primary_head' || myRole === 'co_head';
  const [scope, setScope] = useState<DashboardScope>(canManage ? 'family' : 'personal');
  const [targetMemberId, setTargetMemberId] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editingJar, setEditingJar] = useState<BudgetJar | null>(null);
  const [budgetMemberId, setBudgetMemberId] = useState<string | null>(null);
  const [catId, setCatId] = useState('');
  const [amountText, setAmountText] = useState('');
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<{ message: string; tone: 'green' | 'red' | 'yellow' } | null>(
    null
  );

  const effectiveScope: DashboardScope = canManage ? scope : 'personal';
  const prevMonthKey = getPreviousMonthKey(selectedMonth);
  const categoryById = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const { summary, comparison } = useMemo(() => {
    const current = computeBudgetDashboard({
      transactions: expenses,
      budgets,
      categories,
      monthKey: selectedMonth,
      scope: effectiveScope,
      currentUserId: user?.id ?? null,
      targetMemberId: effectiveScope === 'personal' ? (targetMemberId ?? user?.id ?? null) : null,
      sharesByTxId,
    });
    const prev = computeBudgetDashboard({
      transactions: expenses,
      budgets: [],
      categories,
      monthKey: prevMonthKey,
      scope: effectiveScope,
      currentUserId: user?.id ?? null,
      targetMemberId: effectiveScope === 'personal' ? (targetMemberId ?? user?.id ?? null) : null,
      sharesByTxId,
    });
    return {
      summary: current,
      comparison: compareMonthsPaise(current.totalNetSpendPaise, prev.totalNetSpendPaise),
    };
  }, [expenses, budgets, categories, selectedMonth, prevMonthKey, effectiveScope, targetMemberId, user?.id, sharesByTxId]);

  const openCreateSheet = () => {
    setEditingJar(null);
    setBudgetMemberId(effectiveScope === 'personal' ? (targetMemberId ?? user?.id ?? null) : null);
    setCatId(categories[0]?.id ?? '');
    setAmountText('');
    setSheetOpen(true);
  };

  const openEditSheet = (jar: BudgetJar) => {
    if (!canManage) return;
    setEditingJar(jar);
    setBudgetMemberId(jar.memberId);
    setCatId(jar.categoryId);
    setAmountText(paiseToAmountString(jar.allocatedPaise));
    setSheetOpen(true);
  };

  const handleSaveBudget = async () => {
    const paise = parseAmountToPaise(amountText);
    const chosenCat = catId || categories[0]?.id;
    if (!paise || !chosenCat) {
      setToast({ message: 'Enter an amount above ₹0 and pick a category', tone: 'red' });
      return;
    }
    setSaving(true);
    try {
      const res = await upsertBudget(chosenCat, paise, selectedMonth, budgetMemberId);
      if (res.error) setToast({ message: res.error, tone: 'red' });
      else {
        setSheetOpen(false);
        setToast({ message: 'Budget saved', tone: 'green' });
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteBudget = async () => {
    if (!editingJar) return;
    setSaving(true);
    try {
      const res = await deleteBudget(editingJar.budgetId);
      if (res.error) setToast({ message: res.error, tone: 'red' });
      else {
        setSheetOpen(false);
        setToast({ message: 'Budget removed', tone: 'yellow' });
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top']}>
      <ScrollView
        refreshControl={
          <RefreshControl
            refreshing={loading}
            onRefresh={() => {
              void refreshExpenses();
              void refreshBudgets();
            }}
          />
        }
        contentContainerStyle={[
          styles.scroll,
          { padding: spacing.lg, gap: spacing.lg, paddingBottom: 132 },
        ]}
      >
        <View style={styles.headerRow}>
          <Text style={[styles.title, { color: colors.text, fontFamily: fonts.bold }]}>Budget</Text>
          {canManage ? (
            <Pressable
              testID="open-set-budget-button"
              accessibilityRole="button"
              accessibilityLabel="Set budget"
              onPress={openCreateSheet}
              style={[
                styles.setBudgetPill,
                { backgroundColor: colors.softPrimary },
              ]}
            >
              <Text style={[styles.setBudgetText, { color: colors.primary, fontFamily: fonts.bold }]}>
                Set budget
              </Text>
            </Pressable>
          ) : null}
        </View>

        <View
          style={[
            styles.monthStrip,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Previous month"
            onPress={() => setSelectedMonth(shiftMonth(selectedMonth, -1))}
            style={styles.monthArrow}
          >
            <ChevronLeft size={20} color={colors.text} strokeWidth={2} />
          </Pressable>
          <Text style={[styles.monthTitle, { color: colors.text, fontFamily: fonts.bold }]}>
            {formatMonthTitle(selectedMonth)}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Next month"
            onPress={() => setSelectedMonth(shiftMonth(selectedMonth, 1))}
            style={styles.monthArrow}
          >
            <ChevronRight size={20} color={colors.text} strokeWidth={2} />
          </Pressable>
        </View>

        {canManage ? (
          <View style={{ gap: spacing.sm }}>
            <View style={styles.chipRow}>
              <Chip
                label="Family"
                tone="yellow"
                selected={effectiveScope === 'family'}
                onPress={() => {
                  setScope('family');
                  setTargetMemberId(null);
                }}
              />
              <Chip
                label="My budget"
                tone="blue"
                selected={effectiveScope === 'personal'}
                onPress={() => {
                  setScope('personal');
                  setTargetMemberId((prev) => prev ?? user?.id ?? null);
                }}
              />
            </View>
            {effectiveScope === 'personal' && members.length > 0 ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <View style={styles.chipRow}>
                  {members.map((m) => (
                    <Chip
                      key={m.user_id}
                      label={m.user_id === user?.id ? `${m.profile_name} (You)` : m.profile_name}
                      tone="green"
                      selected={(targetMemberId ?? user?.id) === m.user_id}
                      onPress={() => setTargetMemberId(m.user_id)}
                    />
                  ))}
                </View>
              </ScrollView>
            ) : null}
          </View>
        ) : (
          <Text style={[styles.subMuted, { color: colors.textMuted, fontFamily: fonts.bold }]}>
            Your assigned category budgets
          </Text>
        )}

        {toast ? (
          <Toast
            visible
            message={toast.message}
            tone={toast.tone}
            onDismiss={() => setToast(null)}
          />
        ) : null}

        {notifications.length > 0 ? (
          <View style={{ gap: spacing.sm }}>
            {notifications.slice(0, 3).map((n) => (
              <Card key={n.id} tone="pink">
                <View style={styles.rowBetween}>
                  <View style={styles.alertLeft}>
                    <Bell size={18} color={colors.onAccent} strokeWidth={2.5} />
                    <Text style={[styles.alertMsg, { color: colors.onAccent, fontFamily: fonts.bold }]}>
                      {n.message}
                    </Text>
                  </View>
                  <Button
                    label="Ok"
                    variant="surface"
                    onPress={() => void markNotificationRead(n.id)}
                  />
                </View>
              </Card>
            ))}
          </View>
        ) : null}

        {summary.hasBudgets ? (() => {
          const currentMonth = getIstMonthKey();
          const isCurrent = selectedMonth === currentMonth;
          const isPast = selectedMonth < currentMonth;
          const heroAmountPaise =
            summary.overspendPaise > 0
              ? summary.overspendPaise
              : isCurrent
                ? summary.dailySafeLimitPaise
                : isPast
                  ? summary.safeToSpendPaise
                  : summary.totalBudgetPaise;
          return (
            <Card tone="wallet">
              <Text
                style={[
                  styles.tag,
                  { color: 'rgba(255,255,255,0.8)', fontFamily: fonts.medium },
                ]}
              >
                {summary.overspendPaise > 0
                  ? 'Over budget by'
                  : isCurrent
                    ? 'Safe to spend'
                    : isPast
                      ? 'Remaining budget'
                      : 'Planned budget'}
              </Text>
              <Amount
                value={heroAmountPaise / 100}
                size="hero"
                onAccentBackground
              />
              <View style={styles.walletDivider} />
              <View style={styles.walletCols}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.walletColLabel, { fontFamily: fonts.regular }]}>
                    Budgeted spending
                  </Text>
                  <Text style={[styles.walletColValue, { fontFamily: fonts.bold }]}>
                    {formatIndianCurrency(summary.spentInBudgetedPaise)}
                  </Text>
                </View>
                <View style={styles.walletVertDivider} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.walletColLabel, { fontFamily: fonts.regular }]}>
                    Total budget
                  </Text>
                  <Text style={[styles.walletColValue, { fontFamily: fonts.bold }]}>
                    {formatIndianCurrency(summary.totalBudgetPaise)}
                  </Text>
                </View>
              </View>
              {isCurrent && summary.overspendPaise === 0 ? (
                <Text style={[styles.walletColLabel, { fontFamily: fonts.medium, marginTop: 6 }]}>
                  Available per day: {formatIndianCurrency(summary.dailySafeLimitPaise)} · {summary.daysLeftInMonth} days left
                </Text>
              ) : null}
            </Card>
          );
        })() : (
          <View style={{ gap: spacing.sm }}>
            <EmptyState
              icon={<PiggyBank size={24} color={colors.onAccent} strokeWidth={2.5} />}
              title="No budgets for this month"
              description={
                canManage
                  ? 'Set a monthly budget per family category to track jars and your daily limit.'
                  : 'Ask your Primary head or Co-head to set monthly category budgets.'
              }
              actionLabel={canManage ? 'Set first budget' : undefined}
              onAction={canManage ? openCreateSheet : undefined}
            />
            {canManage ? (() => {
              const prevBudgets = budgets.filter(
                (b) =>
                  b.month === prevMonthKey &&
                  (effectiveScope === 'family'
                    ? b.member_id === null
                    : b.member_id === (targetMemberId ?? user?.id))
              );
              if (prevBudgets.length === 0) return null;
              return (
                <Button
                  label={`Copy ${formatMonthTitle(prevMonthKey)} budgets (${prevBudgets.length})`}
                  variant="secondary"
                  fullWidth
                  onPress={async () => {
                    for (const b of prevBudgets) {
                      await upsertBudget(
                        b.category_id,
                        Math.round(Number(b.amount) * 100),
                        selectedMonth,
                        effectiveScope === 'personal' ? (targetMemberId ?? user?.id ?? null) : null
                      );
                    }
                    setToast({ message: `Copied ${prevBudgets.length} budgets`, tone: 'green' });
                  }}
                />
              );
            })() : null}
          </View>
        )}

        <Card tone="surface">
          <View style={styles.rowBetween}>
            <View>
              <Text style={[styles.subMuted, { color: colors.textMuted, fontFamily: fonts.medium }]}>
                {effectiveScope === 'family' ? 'Family' : 'Member'} spend vs {formatMonthTitle(prevMonthKey)}
              </Text>
              <Amount value={summary.totalNetSpendPaise / 100} size="lg" />
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text
                style={[
                  styles.compText,
                  {
                    color: comparison.diffPaise > 0 ? colors.red : colors.green,
                    fontFamily: fonts.bold,
                  },
                ]}
              >
                {formatIndianCurrency(comparison.diffPaise, true)}
              </Text>
              {comparison.percentChange !== null ? (
                <Text style={[styles.subMuted, { color: colors.textMuted, fontFamily: fonts.regular }]}>
                  {comparison.percentChange >= 0 ? `+${comparison.percentChange}%` : `${comparison.percentChange}%`}
                </Text>
              ) : null}
            </View>
          </View>
        </Card>

        {summary.jars.length > 0 ? (
          <View style={{ gap: spacing.sm }}>
            {summary.jars.map((jar) => {
              const fillPct = Math.min(100, Math.max(0, jar.percentUsed));
              const barColor =
                jar.status === 'over'
                  ? colors.red
                  : jar.status === 'close'
                    ? colors.yellow
                    : colors.green;

              return (
                <Pressable
                  key={jar.budgetId}
                  accessibilityRole="button"
                  accessibilityLabel={`View ${jar.categoryName} transactions`}
                  onPress={() =>
                    router.push({
                      pathname: '/(tabs)/activity',
                      params: {
                        categoryId: jar.categoryId,
                        monthKey: selectedMonth,
                        memberId: effectiveScope === 'personal' ? (targetMemberId || user?.id || '') : '',
                        budgetDrilldown: '1',
                      },
                    })
                  }
                >
                  <Card tone="surface">
                    <View style={{ gap: spacing.sm }}>
                      <View style={styles.rowBetween}>
                        <CategoryIconBadge
                          categoryName={jar.categoryName}
                          iconName={categoryById.get(jar.categoryId)?.icon}
                          customColor={categoryById.get(jar.categoryId)?.color}
                          size={36}
                        />
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.jarName, { color: colors.text, fontFamily: fonts.bold }]}>
                            {jar.categoryName}
                          </Text>
                          {jar.status === 'over' ? (
                            <Text style={[styles.statusLabel, { color: colors.red, fontFamily: fonts.bold }]}>
                              Over {formatIndianCurrency(jar.spentPaise - jar.allocatedPaise)}
                            </Text>
                          ) : jar.status === 'close' ? (
                            <View style={styles.statusRow}>
                              <AlertTriangle size={13} color={colors.yellow} strokeWidth={2.2} />
                              <Text style={[styles.statusLabel, { color: colors.textMuted, fontFamily: fonts.medium }]}>
                                {jar.statusLabel}
                              </Text>
                            </View>
                          ) : null}
                          <Text style={[styles.subMuted, { color: colors.textMuted, fontFamily: fonts.regular }]}>
                            Spent {formatIndianCurrency(jar.spentPaise)} of {formatIndianCurrency(jar.allocatedPaise)}
                          </Text>
                        </View>
                        {canManage ? (
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={`Edit ${jar.categoryName} budget`}
                            onPress={() => openEditSheet(jar)}
                            style={styles.editPill}
                          >
                            <Text style={[styles.editPillText, { color: colors.primary, fontFamily: fonts.medium }]}>
                              Edit
                            </Text>
                          </Pressable>
                        ) : null}
                        <ChevronRight size={18} color={colors.textMuted} strokeWidth={2} />
                      </View>

                      <View
                        style={[
                          styles.jarTrack,
                          { backgroundColor: colors.surfaceAlt },
                        ]}
                      >
                        <View
                          style={[
                            styles.jarFill,
                            { width: `${fillPct}%`, backgroundColor: barColor },
                          ]}
                        />
                      </View>
                    </View>
                  </Card>
                </Pressable>
              );
            })}
          </View>
        ) : null}

        {effectiveScope === 'family' && summary.privateTotalPaise > 0 ? (
          <View style={[styles.infoPill, { backgroundColor: colors.pink }]}>
            <Lock size={16} color={colors.text} strokeWidth={2} />
            <Text style={[styles.infoPillText, { color: colors.text, fontFamily: fonts.medium }]}>
              Private entries of ₹{(summary.privateTotalPaise / 100).toLocaleString('en-IN')} are not in jars.
            </Text>
          </View>
        ) : null}

        <Pressable
          accessibilityRole="button"
          onPress={() =>
            router.push({
              pathname: '/(tabs)/activity',
              params: { monthKey: selectedMonth },
            })
          }
          style={[
            styles.familySpendRow,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <View style={[styles.iconSquare, { backgroundColor: '#FEF3E2' }]}>
            <Users size={18} color="#E37400" strokeWidth={2} />
          </View>
          <Text style={[styles.familySpendLabel, { color: colors.text, fontFamily: fonts.bold }]}>
            Family spend
          </Text>
          <Amount value={summary.totalNetSpendPaise / 100} size="md" />
          <ChevronRight size={18} color={colors.textMuted} strokeWidth={2} />
        </Pressable>

        {user ? (
          <BillRemindersSection
            userId={user.id}
            onToast={(message, tone) => setToast({ message, tone })}
          />
        ) : null}
      </ScrollView>

      <BottomSheet
        visible={sheetOpen}
        title={editingJar ? `Edit ${editingJar.categoryName} budget` : 'Set category budget'}
        onClose={() => setSheetOpen(false)}
      >
        <View style={{ gap: spacing.md }}>
          {!editingJar ? (
            <>
              <Text style={[styles.subMuted, { color: colors.text, fontFamily: fonts.bold }]}>
                Applies to
              </Text>
              <View style={styles.wrapRow}>
                <Chip
                  label="Whole family (Heads only)"
                  tone="yellow"
                  selected={budgetMemberId === null}
                  onPress={() => setBudgetMemberId(null)}
                />
                {members.map((m) => (
                  <Chip
                    key={m.user_id}
                    label={m.profile_name}
                    tone="green"
                    selected={budgetMemberId === m.user_id}
                    onPress={() => setBudgetMemberId(m.user_id)}
                  />
                ))}
              </View>

              <Text style={[styles.subMuted, { color: colors.text, fontFamily: fonts.bold }]}>
                Category
              </Text>
              <View style={styles.wrapRow}>
                {categories.map((c) => (
                  <Chip
                    key={c.id}
                    label={c.name}
                    tone="blue"
                    selected={catId === c.id}
                    onPress={() => setCatId(c.id)}
                  />
                ))}
              </View>
            </>
          ) : null}

          <Input
            label="Monthly limit (₹)"
            placeholder="e.g. 5000"
            value={amountText}
            onChangeText={setAmountText}
            keyboardType="decimal-pad"
          />

          <Button
            label="Save budget"
            variant="primary"
            fullWidth
            loading={saving}
            onPress={handleSaveBudget}
          />

          {editingJar ? (
            <Button
              label="Delete budget"
              variant="red"
              fullWidth
              loading={saving}
              icon={<Trash2 size={18} color={colors.onAccent} strokeWidth={2.5} />}
              onPress={handleDeleteBudget}
            />
          ) : null}
        </View>
      </BottomSheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { flexGrow: 1 },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  title: { fontSize: 28 },
  setBudgetPill: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20 },
  setBudgetText: { fontSize: 14 },
  monthStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  monthArrow: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  monthTitle: { fontSize: 16 },
  chipRow: { flexDirection: 'row', gap: 10 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  alertLeft: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  alertMsg: { flex: 1, fontSize: 14 },
  tag: { fontSize: 13, marginBottom: 2 },
  walletDivider: { height: 1, backgroundColor: 'rgba(255,255,255,0.2)', marginVertical: 12 },
  walletCols: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  walletVertDivider: { width: 1, height: 32, backgroundColor: 'rgba(255,255,255,0.2)' },
  walletColLabel: { fontSize: 12, color: 'rgba(255,255,255,0.75)' },
  walletColValue: { fontSize: 17, color: '#FFFFFF', marginTop: 2, fontVariant: ['tabular-nums'] },
  subMuted: { fontSize: 13 },
  compText: { fontSize: 16 },
  jarName: { fontSize: 16 },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
  statusLabel: { fontSize: 13 },
  editPill: { paddingHorizontal: 8, paddingVertical: 4 },
  editPillText: { fontSize: 14 },
  jarTrack: { height: 6, borderRadius: 3, overflow: 'hidden' },
  jarFill: { height: '100%', borderRadius: 3 },
  infoPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 14,
  },
  infoPillText: { flex: 1, fontSize: 13 },
  familySpendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 14,
    borderWidth: 1,
  },
  iconSquare: { width: 32, height: 32, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  familySpendLabel: { flex: 1, fontSize: 15 },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
