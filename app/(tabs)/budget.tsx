import React, { useMemo, useState } from 'react';
import { useRouter } from 'expo-router';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AlertTriangle, Bell, ChevronLeft, ChevronRight, PiggyBank, Plus, Trash2 } from 'lucide-react-native';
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
  Chip,
  EmptyState,
  Input,
  Toast,
} from '../../src/components';
import { useExpenses } from '../../src/expenses/ExpensesProvider';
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
  const { expenses, categories, refreshExpenses } = useExpenses();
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

  const { summary, comparison } = useMemo(() => {
    const current = computeBudgetDashboard({
      transactions: expenses,
      budgets,
      categories,
      monthKey: selectedMonth,
      scope: effectiveScope,
      currentUserId: user?.id ?? null,
      targetMemberId: effectiveScope === 'personal' ? (targetMemberId ?? user?.id ?? null) : null,
    });
    const prev = computeBudgetDashboard({
      transactions: expenses,
      budgets: [],
      categories,
      monthKey: prevMonthKey,
      scope: effectiveScope,
      currentUserId: user?.id ?? null,
      targetMemberId: effectiveScope === 'personal' ? (targetMemberId ?? user?.id ?? null) : null,
    });
    return {
      summary: current,
      comparison: compareMonthsPaise(current.totalNetSpendPaise, prev.totalNetSpendPaise),
    };
  }, [expenses, budgets, categories, selectedMonth, prevMonthKey, effectiveScope, targetMemberId, user?.id]);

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
          { padding: spacing.lg, gap: spacing.lg, paddingBottom: spacing.xxl },
        ]}
      >
        <View style={styles.headerRow}>
          <Text style={[styles.title, { color: colors.text, fontFamily: fonts.bold }]}>Budget</Text>
          {canManage ? (
            <Button
              label="Set budget"
              variant="primary"
              testID="open-set-budget-button"
              icon={<Plus size={18} color={colors.onAccent} strokeWidth={2.5} />}
              onPress={openCreateSheet}
            />
          ) : null}
        </View>

        <View style={styles.monthNav}>
          <Button
            label=""
            variant="surface"
            icon={<ChevronLeft size={20} color={colors.text} strokeWidth={2.5} />}
            onPress={() => setSelectedMonth(shiftMonth(selectedMonth, -1))}
          />
          <Text style={[styles.monthTitle, { color: colors.text, fontFamily: fonts.bold }]}>
            {formatMonthTitle(selectedMonth)}
          </Text>
          <Button
            label=""
            variant="surface"
            icon={<ChevronRight size={20} color={colors.text} strokeWidth={2.5} />}
            onPress={() => setSelectedMonth(shiftMonth(selectedMonth, 1))}
          />
        </View>

        {canManage ? (
          <View style={{ gap: spacing.sm }}>
            <View style={styles.chipRow}>
              <Chip
                label="Family (Heads)"
                tone="yellow"
                selected={effectiveScope === 'family'}
                onPress={() => {
                  setScope('family');
                  setTargetMemberId(null);
                }}
              />
              <Chip
                label="Member budgets"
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
          const heroLabel =
            summary.overspendPaise > 0
              ? 'OVER BUDGET'
              : isCurrent
                ? `YOU CAN SPEND TODAY (${summary.daysLeftInMonth} DAYS LEFT)`
                : isPast
                  ? 'MONTH REMAINING BUDGET'
                  : 'PLANNED BUDGET';
          const heroAmountPaise =
            summary.overspendPaise > 0
              ? summary.overspendPaise
              : isCurrent
                ? summary.dailySafeLimitPaise
                : isPast
                  ? summary.safeToSpendPaise
                  : summary.totalBudgetPaise;
          return (
            <Card tone={summary.overspendPaise > 0 ? 'red' : 'wallet'}>
              <Text
                style={[
                  styles.tag,
                  { color: colors.walletCardText, fontFamily: fonts.bold },
                ]}
              >
                {heroLabel}
              </Text>
              <Amount
                value={heroAmountPaise / 100}
                size="hero"
                onAccentBackground
              />
            <View style={styles.summaryMeta}>
              <Text style={[styles.metaLine, { color: colors.walletCardText, fontFamily: fonts.medium }]}>
                Safe to spend: ₹{(summary.safeToSpendPaise / 100).toLocaleString('en-IN')} · Total
                budget: ₹{(summary.totalBudgetPaise / 100).toLocaleString('en-IN')}
              </Text>
              {summary.overspendPaise > 0 ? (
                <Text style={[styles.metaLine, { color: colors.walletCardText, fontFamily: fonts.bold }]}>
                  Overspend: ₹{(summary.overspendPaise / 100).toLocaleString('en-IN')}
                </Text>
              ) : null}
              {effectiveScope === 'family' && summary.privateTotalPaise > 0 ? (
                <Text style={[styles.metaLine, { color: colors.walletCardText, fontFamily: fonts.medium }]}>
                  Private entries (not in category jars): ₹
                  {(summary.privateTotalPaise / 100).toLocaleString('en-IN')}
                </Text>
              ) : null}
            </View>
          </Card>
          );
        })() : (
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
                {comparison.diffPaise >= 0 ? '+' : '-'}₹
                {(Math.abs(comparison.diffPaise) / 100).toLocaleString('en-IN')}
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
          <View style={{ gap: spacing.md }}>
            <Text style={[styles.sectionTitle, { color: colors.text, fontFamily: fonts.bold }]}>
              Category jars
            </Text>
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
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.jarName, { color: colors.text, fontFamily: fonts.bold }]}>
                          {jar.categoryName}
                        </Text>
                        <View style={styles.statusRow}>
                          {jar.status !== 'on_track' ? (
                            <AlertTriangle
                              size={14}
                              color={jar.status === 'over' ? colors.red : colors.text}
                              strokeWidth={2.5}
                            />
                          ) : null}
                          <Text
                            style={[
                              styles.statusLabel,
                              {
                                color: jar.status === 'over' ? colors.red : colors.textMuted,
                                fontFamily: fonts.bold,
                              },
                            ]}
                          >
                            {jar.statusLabel}
                          </Text>
                        </View>
                      </View>
                      {canManage ? (
                        <Button
                          label="Edit"
                          variant="secondary"
                          onPress={() => openEditSheet(jar)}
                        />
                      ) : null}
                    </View>

                    <View
                      style={[
                        styles.jarTrack,
                        { borderColor: colors.border, backgroundColor: colors.surfaceAlt },
                      ]}
                    >
                      <View
                        style={[
                          styles.jarFill,
                          { width: `${fillPct}%`, backgroundColor: barColor },
                        ]}
                      />
                    </View>

                    <View style={styles.jarStats}>
                      <Text style={[styles.subMuted, { color: colors.textMuted, fontFamily: fonts.medium }]}>
                        Spent: ₹{(jar.spentPaise / 100).toLocaleString('en-IN')}
                      </Text>
                      <Text style={[styles.subMuted, { color: colors.textMuted, fontFamily: fonts.medium }]}>
                        Allocated: ₹{(jar.allocatedPaise / 100).toLocaleString('en-IN')}
                      </Text>
                      <Text style={[styles.subMuted, { color: colors.text, fontFamily: fonts.bold }]}>
                        Left: ₹{(Math.max(0, jar.leftPaise) / 100).toLocaleString('en-IN')}
                      </Text>
                    </View>
                  </View>
                </Card>
                </Pressable>
              );
            })}
          </View>
        ) : null}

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
  monthNav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  monthTitle: { fontSize: 16 },
  chipRow: { flexDirection: 'row', gap: 10 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  alertLeft: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  alertMsg: { flex: 1, fontSize: 14 },
  tag: { fontSize: 12, letterSpacing: 0.8, marginBottom: 4 },
  summaryMeta: { marginTop: 8, gap: 2 },
  metaLine: { fontSize: 13 },
  subMuted: { fontSize: 13 },
  compText: { fontSize: 16 },
  sectionTitle: { fontSize: 18 },
  jarName: { fontSize: 16 },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
  statusLabel: { fontSize: 13 },
  jarTrack: { height: 18, borderWidth: 2, borderRadius: 4, overflow: 'hidden' },
  jarFill: { height: '100%' },
  jarStats: { flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
