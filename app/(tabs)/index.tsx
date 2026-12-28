import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Lock, Settings, Sparkles, Wallet } from 'lucide-react-native';
import { useAuth } from '../../src/auth/AuthProvider';
import { useBudgets } from '../../src/budgets/BudgetsProvider';
import { computeBudgetDashboard, getIstMonthKey } from '../../src/budgets/calculations';
import { Amount, Button, Card, EmptyState, Toast } from '../../src/components';
import { useExpenses } from '../../src/expenses/ExpensesProvider';
import {
  calculateTotalsPaise,
  getIstDateKey,
  getTransactionPresentation,
  groupByIstDay,
  isMaskedPrivateEntry,
} from '../../src/expenses/history';
import { formatIstDateTime } from '../../src/expenses/money';
import { useFamily } from '../../src/family/FamilyProvider';
import { fetchBillReminders, getUpcomingReminders, markBillReminderPaid } from '../../src/money/familyMoney';
import { useTheme } from '../../src/theme/ThemeProvider';
import type { BillReminder } from '../../src/types/database';

export default function HomeScreen() {
  const router = useRouter();
  const { theme } = useTheme();
  const { colors, fonts, spacing } = theme;
  const { user } = useAuth();
  const { family, myRole } = useFamily();
  const { expenses, categories, loading, offlineCounts, syncOfflineNow, refreshExpenses, approveFlagged, rejectFlagged } =
    useExpenses();
  const { currentMonthBudgets, budgetAlertCount } = useBudgets();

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

  const todayKey = getIstDateKey(new Date());
  const monthPrefix = getIstMonthKey();
  const isHead = myRole === 'primary_head' || myRole === 'co_head';

  const { todayPaise, budgetSummary, flaggedOwn, dayGroups } = useMemo(() => {
    const todayItems = expenses.filter((e) => getIstDateKey(e.occurred_at) === todayKey);
    const flagged = expenses.filter(
      (e) => e.status === 'flagged' && user && e.user_id === user.id
    );
    return {
      todayPaise: calculateTotalsPaise(todayItems).netExpensePaise,
      budgetSummary: computeBudgetDashboard({
        transactions: expenses,
        budgets: currentMonthBudgets,
        categories,
        monthKey: monthPrefix,
        scope: isHead ? 'family' : 'personal',
        currentUserId: user?.id ?? null,
      }),
      flaggedOwn: flagged,
      dayGroups: groupByIstDay(expenses.slice(0, 30)),
    };
  }, [expenses, currentMonthBudgets, categories, todayKey, monthPrefix, user, isHead]);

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
          { padding: spacing.lg, gap: spacing.lg, paddingBottom: spacing.xxl },
        ]}
      >
        <View style={styles.headerRow}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.brand, { color: colors.text, fontFamily: fonts.bold }]}>
              XpenZa
            </Text>
            <Text style={[styles.subtitle, { color: colors.textMuted, fontFamily: fonts.medium }]}>
              {family ? family.name : 'No family yet'}
            </Text>
          </View>
          <View style={styles.headerActions}>
            <Button
              label="Ask AI"
              variant="blue"
              icon={<Sparkles size={18} color={colors.onAccent} strokeWidth={2.5} />}
              onPress={() => router.push('/ask-ai')}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Profile and settings"
              testID="home-settings-button"
              onPress={() => router.push('/settings')}
              style={[
                styles.iconBtn,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                  borderWidth: theme.borders.thick,
                  borderRadius: theme.radii.md,
                  minWidth: theme.touchTarget.minSize,
                  minHeight: theme.touchTarget.minSize,
                },
              ]}
            >
              <Settings size={22} color={colors.text} strokeWidth={2.5} />
            </Pressable>
          </View>
        </View>

        {toast ? (
          <Toast
            visible
            message={toast.message}
            tone={toast.tone}
            onDismiss={() => setToast(null)}
          />
        ) : null}

        <Card tone={budgetSummary.overspendPaise > 0 ? 'red' : 'yellow'}>
          <Text style={[styles.tag, { color: colors.onAccent, fontFamily: fonts.bold }]}>
            {budgetSummary.hasBudgets
              ? budgetSummary.overspendPaise > 0
                ? 'OVER BUDGET BY'
                : 'YOU CAN SPEND TODAY'
              : 'SPENT TODAY (IST)'}
          </Text>
          <Amount
            value={
              (budgetSummary.hasBudgets
                ? budgetSummary.overspendPaise > 0
                  ? budgetSummary.overspendPaise
                  : budgetSummary.dailySafeLimitPaise
                : todayPaise) / 100
            }
            size="hero"
            onAccentBackground
          />
          <View style={styles.monthRow}>
            <Text style={[styles.monthLabel, { color: colors.onAccent, fontFamily: fonts.medium }]}>
              This month net:
            </Text>
            <Amount value={budgetSummary.totalNetSpendPaise / 100} size="md" onAccentBackground />
          </View>
          {budgetAlertCount > 0 ? (
            <Text style={[styles.hint, { color: colors.onAccent, fontFamily: fonts.bold }]}>
              {budgetAlertCount} budget alert{budgetAlertCount > 1 ? 's' : ''} in Budget tab
            </Text>
          ) : !budgetSummary.hasBudgets ? (
            <Text style={[styles.hint, { color: colors.onAccent, fontFamily: fonts.regular }]}>
              Set monthly category budgets in the Budget tab to see your daily limit.
            </Text>
          ) : null}
        </Card>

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
                        {formatIstDateTime(item.occurred_at)}
                        {item.note ? ` · ${item.note}` : ''}
                      </Text>
                    </View>
                    <Amount value={item.amount} size="lg" onAccentBackground />
                  </View>
                  <View style={styles.actionRow}>
                    <Button
                      label="Approve"
                      variant="green"
                      onPress={() => void handleApprove(item.id)}
                    />
                    <Button
                      label="Edit"
                      variant="surface"
                      onPress={() =>
                        router.push({ pathname: '/expense/[id]', params: { id: item.id } })
                      }
                    />
                    <Button
                      label="Reject"
                      variant="red"
                      onPress={() => void handleReject(item.id)}
                    />
                  </View>
                </View>
              </Card>
            ))}
          </View>
        ) : null}

        <View style={{ gap: spacing.md }}>
          <Text style={[styles.sectionTitle, { color: colors.text, fontFamily: fonts.bold }]}>
            Day timeline
          </Text>

          {dayGroups.length === 0 ? (
            <EmptyState
              icon={<Wallet size={24} color={colors.onAccent} strokeWidth={2.5} />}
              title={family ? 'No entries yet' : 'Connect a family first'}
              description={
                family
                  ? 'Tap + below to add your first expense.'
                  : 'Open the Family tab to create or join a family.'
              }
              actionLabel={family ? 'Add expense' : 'Open Family'}
              onAction={() => router.push(family ? '/expense/add' : '/(tabs)/family')}
            />
          ) : (
            dayGroups.map((group) => (
              <View key={group.dateKey} style={{ gap: spacing.sm }}>
                <View style={styles.dayHeader}>
                  <Text style={[styles.dayLabel, { color: colors.text, fontFamily: fonts.bold }]}>
                    {group.label}
                  </Text>
                  <Amount value={group.dayNetExpensePaise / 100} size="sm" polarity="expense" showSign />
                </View>
                {group.items.map((item) => {
                  const masked = isMaskedPrivateEntry(item, user?.id ?? null);
                  return (
                    <Pressable
                      key={item.id}
                      onPress={() =>
                        router.push({ pathname: '/expense/[id]', params: { id: item.id } })
                      }
                    >
                      <Card tone="surface">
                        <View style={styles.rowBetween}>
                          <View style={{ flex: 1 }}>
                            <View style={styles.titleRow}>
                              <Text style={[styles.itemTitle, { color: colors.text, fontFamily: fonts.bold }]}>
                                {masked ? 'Private expense' : (item.category_name ?? 'Uncategorised')}
                              </Text>
                              {item.is_private ? (
                                <Lock size={14} color={colors.textMuted} strokeWidth={2.5} />
                              ) : null}
                            </View>
                            <Text style={[styles.itemSub, { color: colors.textMuted, fontFamily: fonts.regular }]}>
                              {item.owner_name} · {formatIstDateTime(item.occurred_at)}
                              {!masked && item.note ? ` · ${item.note}` : ''}
                            </Text>
                          </View>
                          {(() => {
                            const pres = getTransactionPresentation(item);
                            return (
                              <Amount
                                value={item.amount}
                                size="md"
                                polarity={pres.polarity}
                                showSign={pres.showSign}
                              />
                            );
                          })()}
                        </View>
                      </Card>
                    </Pressable>
                  );
                })}
              </View>
            ))
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { flexGrow: 1 },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  iconBtn: { alignItems: 'center', justifyContent: 'center' },
  brand: { fontSize: 28, lineHeight: 34 },
  subtitle: { fontSize: 13 },
  tag: { fontSize: 12, letterSpacing: 0.8, marginBottom: 4 },
  monthRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 },
  monthLabel: { fontSize: 14 },
  hint: { fontSize: 13, marginTop: 8 },
  sectionTitle: { fontSize: 18 },
  dayHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  dayLabel: { fontSize: 15 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  itemTitle: { fontSize: 16 },
  itemSub: { fontSize: 13, marginTop: 2 },
  actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
