import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { ArrowLeft, ChevronRight, Sparkles } from 'lucide-react-native';
import { useAuth } from '../src/auth/AuthProvider';
import { compareMonthsPaise, getIstMonthKey, getPreviousMonthKey } from '../src/budgets/calculations';
import { CalendarHeatmap, CalendarStrip, Card, CategoryIconBadge, FloatingAIButton, Treemap } from '../src/components';
import { useExpenses } from '../src/expenses/ExpensesProvider';
import {
  calculateFamilySpendingPaise,
  calculateMemberContributions,
  calculatePersonalBreakdown,
  calculatePersonalSpendingPaise,
  formatIndianCurrency,
  getCategorySpending,
  getMonthlyDailyHeatmap,
  getMerchantSpending,
  getNoSpendDays,
  getPaymentMethodSpending,
  getRecurringExpenses,
} from '../src/expenses/financialEngine';
import { getIstDateKey } from '../src/expenses/history';
import { useFamily } from '../src/family/FamilyProvider';
import { useTheme } from '../src/theme/ThemeProvider';

type ScopeMode = 'family' | 'personal';
type TimeWindow = 'day' | '7d' | 'month';
type BreakdownMode = 'category' | 'treemap' | 'heatmap' | 'merchants' | 'payment' | 'second';

const CHART_PALETTE = ['#006B67', '#066AFA', '#5A4E97', '#D97706', '#058065', '#B83111', '#616875'];

function getIstDaysBack(
  count: number,
  anchorKey?: string,
  todayKey?: string
): { key: string; shortLabel: string; fullLabel: string }[] {
  const days: { key: string; shortLabel: string; fullLabel: string }[] = [];
  let endMs = Date.now();
  if (anchorKey) {
    const [ay, am, ad] = anchorKey.split('-').map(Number);
    const anchorMs = Date.UTC(ay, am - 1, ad, 12, 0, 0);
    // Center 7-day window around anchorKey (3 days before .. 3 days after), clamped to today
    const shiftedMs = anchorMs + Math.floor(count / 2) * 86400000;
    if (todayKey) {
      const [ty, tm, td] = todayKey.split('-').map(Number);
      const todayMs = Date.UTC(ty, tm - 1, td, 12, 0, 0);
      endMs = Math.min(todayMs, shiftedMs);
    } else {
      endMs = shiftedMs;
    }
  }
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(endMs - i * 86400000);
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

function getMonthCalendarBuckets(monthKey: string) {
  const [y, m] = monthKey.split('-').map(Number);
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const shortMonth = new Intl.DateTimeFormat('en-IN', { month: 'short', timeZone: 'UTC' }).format(
    new Date(Date.UTC(y, m - 1, 15))
  );
  const ranges = [
    [1, 7],
    [8, 14],
    [15, 21],
    [22, 28],
    ...(daysInMonth > 28 ? [[29, daysInMonth]] : []),
  ];
  return ranges.map(([min, max]) => ({
    key: `${min}-${max}`,
    shortLabel: `${min}–${max}`,
    fullLabel: `${min}–${max} ${shortMonth}`,
    min,
    max,
  }));
}

export default function SpendAnalysisScreen() {
  const router = useRouter();
  const { theme } = useTheme();
  const { colors, fonts, radii, spacing } = theme;
  const { user } = useAuth();
  const { members } = useFamily();
  const { expenses, sharesByTxId } = useExpenses();

  const todayKey = getIstDateKey(new Date());
  const [scope, setScope] = useState<ScopeMode>('family');
  const [windowMode, setWindowMode] = useState<TimeWindow>('month');
  const [selectedDayKey, setSelectedDayKey] = useState<string>(todayKey);
  const [heatmapMonthKey, setHeatmapMonthKey] = useState<string>(getIstMonthKey());
  const [heatmapSelectedDay, setHeatmapSelectedDay] = useState<string | null>(todayKey);
  const [breakdownMode, setBreakdownMode] = useState<BreakdownMode>('category');
  const [selectedBarKey, setSelectedBarKey] = useState<string | null>(null);

  const userId = user?.id ?? '';
  const monthKey = getIstMonthKey();
  const prevMonthKey = getPreviousMonthKey(monthKey);

  const monthTxs = useMemo(
    () => expenses.filter((e) => getIstDateKey(e.occurred_at).startsWith(monthKey)),
    [expenses, monthKey]
  );

  const sevenDayKeys = useMemo(() => new Set(getIstDaysBack(7).map((d) => d.key)), []);

  const windowTxs = useMemo(() => {
    if (windowMode === 'day') {
      return expenses.filter((e) => getIstDateKey(e.occurred_at) === selectedDayKey);
    }
    if (windowMode === 'month') return monthTxs;
    return expenses.filter((e) => sevenDayKeys.has(getIstDateKey(e.occurred_at)));
  }, [windowMode, selectedDayKey, monthTxs, expenses, sevenDayKeys]);

  const barSeries = useMemo(() => {
    if (windowMode === '7d' || windowMode === 'day') {
      const windowDays =
        windowMode === 'day' ? getIstDaysBack(7, selectedDayKey, todayKey) : getIstDaysBack(7);
      return windowDays.map((d) => {
        const dayTxs = expenses.filter((e) => getIstDateKey(e.occurred_at) === d.key);
        const paise =
          scope === 'family'
            ? calculateFamilySpendingPaise(dayTxs)
            : calculatePersonalSpendingPaise(dayTxs, sharesByTxId, userId, null, expenses);
        return { ...d, paise };
      });
    }
    return getMonthCalendarBuckets(monthKey).map((b) => {
      const bTxs = monthTxs.filter((e) => {
        const day = Number(getIstDateKey(e.occurred_at).slice(8, 10));
        return day >= b.min && day <= b.max;
      });
      const paise =
        scope === 'family'
          ? calculateFamilySpendingPaise(bTxs)
          : calculatePersonalSpendingPaise(bTxs, sharesByTxId, userId, null, expenses);
      return { key: b.key, shortLabel: b.shortLabel, fullLabel: b.fullLabel, paise };
    });
  }, [windowMode, scope, expenses, monthKey, monthTxs, sharesByTxId, userId, selectedDayKey, todayKey]);

  const maxBarPaise = useMemo(() => Math.max(1, ...barSeries.map((b) => b.paise)), [barSeries]);
  const activeBar = useMemo(() => {
    if (!barSeries.length) return null;
    if (selectedBarKey) {
      return barSeries.find((b) => b.key === selectedBarKey) ?? barSeries[barSeries.length - 1];
    }
    return barSeries[barSeries.length - 1];
  }, [barSeries, selectedBarKey]);

  const windowTotalPaise = useMemo(() => {
    return scope === 'family'
      ? calculateFamilySpendingPaise(windowTxs)
      : calculatePersonalSpendingPaise(windowTxs, sharesByTxId, userId, null, expenses);
  }, [scope, windowTxs, sharesByTxId, userId, expenses]);

  const categoryRows = useMemo(
    () => getCategorySpending(windowTxs, sharesByTxId, scope, userId, null, expenses),
    [windowTxs, sharesByTxId, scope, userId, expenses]
  );

  const treemapBlocks = useMemo(
    () =>
      categoryRows.map((c) => ({
        key: c.categoryId ?? c.categoryName,
        categoryId: c.categoryId,
        label: c.categoryName,
        spentPaise: c.paise,
        sharePercent: c.percent,
        isPrivateGroup: c.categoryName === 'Private',
      })),
    [categoryRows]
  );

  const dailyHeatmapMap = useMemo(
    () => getMonthlyDailyHeatmap(expenses, sharesByTxId, heatmapMonthKey, scope, userId),
    [heatmapMonthKey, expenses, sharesByTxId, scope, userId]
  );

  const merchantRows = useMemo(
    () => getMerchantSpending(windowTxs, scope, userId, null, sharesByTxId, expenses),
    [windowTxs, scope, userId, sharesByTxId, expenses]
  );

  const paymentRows = useMemo(
    () => getPaymentMethodSpending(windowTxs, scope, userId, null, sharesByTxId, expenses, 'allocated'),
    [windowTxs, scope, userId, sharesByTxId, expenses]
  );

  const secondBreakdown = useMemo(() => {
    if (scope === 'family') {
      const contribs = calculateMemberContributions(
        windowTxs,
        sharesByTxId,
        members.map((m) => ({ user_id: m.user_id, profile_name: m.profile_name }))
      );
      return contribs
        .filter((c) => c.paidPaise > 0)
        .sort((a, b) => b.paidPaise - a.paidPaise)
        .map((c) => ({
          id: c.userId,
          label: c.userId === userId ? `${c.name} (You)` : c.name,
          paise: c.paidPaise,
          memberId: c.userId,
        }));
    }
    const p = calculatePersonalBreakdown(windowTxs, sharesByTxId, userId, null, expenses);
    return [
      { id: 'direct', label: 'Paid directly', paise: p.individualPaise, memberId: null },
      { id: 'split', label: 'Your share of splits', paise: p.splitSharesPaise, memberId: null },
      { id: 'private', label: 'Private expenses', paise: p.privatePaise, memberId: null },
    ].filter((r) => r.paise > 0);
  }, [scope, windowTxs, sharesByTxId, members, userId, expenses]);

  const noSpendStats = useMemo(
    () => getNoSpendDays(expenses, monthKey, scope, userId, todayKey),
    [expenses, monthKey, scope, userId, todayKey]
  );

  const recurringCandidates = useMemo(() => getRecurringExpenses(expenses), [expenses]);

  const insightText = useMemo(() => {
    const currMonthPaise =
      scope === 'family'
        ? calculateFamilySpendingPaise(expenses, monthKey)
        : calculatePersonalSpendingPaise(expenses, sharesByTxId, userId, monthKey);
    const prevMonthPaise =
      scope === 'family'
        ? calculateFamilySpendingPaise(expenses, prevMonthKey)
        : calculatePersonalSpendingPaise(expenses, sharesByTxId, userId, prevMonthKey);
    const cmp = compareMonthsPaise(currMonthPaise, prevMonthPaise);
    const topCat = categoryRows[0];
    if (!topCat) return 'Add expenses to unlock spending insights.';
    const avgDaily =
      noSpendStats.elapsedDays > 0
        ? Math.round(currMonthPaise / noSpendStats.elapsedDays)
        : 0;
    const pctText =
      cmp.percentChange === null
        ? ''
        : cmp.percentChange === 0
          ? ' Month-over-month spend is flat.'
          : ` Monthly spend is ${Math.abs(cmp.percentChange)}% ${cmp.percentChange < 0 ? 'lower' : 'higher'} than last month.`;
    return `Top category: ${topCat.categoryName} (${formatIndianCurrency(topCat.paise)}). Avg daily: ${formatIndianCurrency(avgDaily)} · ${noSpendStats.noSpendDays} no-spend days this month.${pctText}`;
  }, [scope, expenses, sharesByTxId, userId, monthKey, prevMonthKey, categoryRows, noSpendStats]);

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
      <View style={[styles.topBar, { paddingHorizontal: spacing.lg, paddingVertical: spacing.sm }]}>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.back()}
          style={[styles.backBtn, { minHeight: theme.touchTarget.minSize }]}
        >
          <ArrowLeft size={20} color={colors.primary} />
          <Text style={[styles.backText, { color: colors.primary, fontFamily: fonts.bold }]}>
            Home
          </Text>
        </Pressable>
        <Text style={[styles.screenTitle, { color: colors.text, fontFamily: fonts.bold }]}>
          Spend analysis
        </Text>
        <View style={{ width: 64 }} />
      </View>

      <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.lg, paddingBottom: 96 }}>
        {/* Family | Personal Toggle */}
        <View
          style={[
            styles.segmentWrap,
            { backgroundColor: colors.surfaceAlt, borderRadius: radii.md, padding: 3 },
          ]}
        >
          {(['family', 'personal'] as const).map((s) => {
            const active = scope === s;
            return (
              <Pressable
                key={s}
                onPress={() => setScope(s)}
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
                  {s === 'family' ? 'Family' : 'Personal'}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* Time Window & Interactive Bar Chart */}
        <Card tone="surface">
          <View style={{ gap: spacing.md }}>
            <View style={styles.rowBetween}>
              <View>
                <Text style={[styles.eyebrow, { color: colors.textMuted, fontFamily: fonts.medium }]}>
                  {windowMode === 'day'
                    ? `Day: ${selectedDayKey}`
                    : windowMode === '7d'
                      ? 'Last 7 days total'
                      : 'This month total'}
                </Text>
                <Text style={[styles.heroTotal, { color: colors.text, fontFamily: fonts.bold }]}>
                  {formatIndianCurrency(windowTotalPaise)}
                </Text>
              </View>
              <View
                style={[
                  styles.miniSeg,
                  { backgroundColor: colors.surfaceAlt, borderRadius: radii.sm, padding: 2 },
                ]}
              >
                {(
                  [
                    { key: 'day', label: 'Day' },
                    { key: '7d', label: '7D' },
                    { key: 'month', label: 'Month' },
                  ] as const
                ).map((w) => {
                  const active = windowMode === w.key;
                  return (
                    <Pressable
                      key={w.key}
                      onPress={() => {
                        setWindowMode(w.key);
                        setSelectedBarKey(null);
                      }}
                      style={[
                        styles.miniSegBtn,
                        { backgroundColor: active ? colors.surface : 'transparent', borderRadius: 6 },
                      ]}
                    >
                      <Text
                        style={[
                          styles.miniSegText,
                          {
                            color: active ? colors.text : colors.textMuted,
                            fontFamily: active ? fonts.bold : fonts.medium,
                          },
                        ]}
                      >
                        {w.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {windowMode === 'day' ? (
              <CalendarStrip
                selectedDateKey={selectedDayKey}
                onSelectDate={(dk) => {
                  setSelectedDayKey(dk);
                  setSelectedBarKey(dk);
                }}
              />
            ) : null}

            {activeBar ? (
              <Text style={[styles.barDetail, { color: colors.primary, fontFamily: fonts.semibold }]}>
                {activeBar.fullLabel}: {formatIndianCurrency(activeBar.paise)}
              </Text>
            ) : null}

            <View style={styles.barsContainer}>
              {barSeries.map((bar) => {
                const isSelected =
                  windowMode === 'day' ? bar.key === selectedDayKey : activeBar?.key === bar.key;
                const pct = Math.max(8, Math.round((bar.paise / maxBarPaise) * 100));
                const accent = scope === 'family' ? colors.walletCard : colors.personalCard;
                return (
                  <Pressable
                    key={bar.key}
                    onPress={() => {
                      setSelectedBarKey(bar.key);
                      if (windowMode === 'day') {
                        setSelectedDayKey(bar.key);
                      }
                    }}
                    style={styles.barCol}
                  >
                        <View style={styles.barTrack}>
                          <View
                            style={[
                              styles.barFill,
                              {
                                height: `${bar.paise === 0 ? 6 : pct}%`,
                                backgroundColor: bar.paise === 0 ? colors.border : accent,
                                opacity: isSelected || bar.paise === 0 ? 1 : 0.42,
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
          </View>
        </Card>

        {/* Breakdown Selector */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {(
            [
              { key: 'category', label: 'Categories' },
              { key: 'treemap', label: 'Treemap' },
              { key: 'heatmap', label: 'Heatmap' },
              { key: 'merchants', label: 'Merchants' },
              { key: 'payment', label: 'Payment' },
              { key: 'second', label: scope === 'family' ? 'Paid by' : 'My share' },
            ] as const
          ).map((tab) => {
            const active = breakdownMode === tab.key;
            return (
              <Pressable
                key={tab.key}
                onPress={() => setBreakdownMode(tab.key)}
                style={[
                  styles.tabChip,
                  {
                    backgroundColor: active ? colors.primary : colors.surface,
                    borderColor: active ? colors.primary : colors.border,
                    borderRadius: 999,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.tabChipText,
                    { color: active ? '#FFFFFF' : colors.text, fontFamily: active ? fonts.bold : fonts.medium },
                  ]}
                >
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {/* Selected Visualization */}
        <Card tone="surface">
          {breakdownMode === 'heatmap' ? (
            <CalendarHeatmap
              monthKey={heatmapMonthKey}
              onChangeMonth={setHeatmapMonthKey}
              dailyPaiseMap={dailyHeatmapMap}
              selectedDateKey={heatmapSelectedDay}
              onSelectDate={setHeatmapSelectedDay}
            />
          ) : breakdownMode === 'treemap' ? (
            treemapBlocks.length > 0 ? (
              <Treemap
                blocks={treemapBlocks}
                onSelectBlock={(b) => {
                  if (b.categoryId) {
                    router.push({ pathname: '/(tabs)/activity', params: { categoryId: b.categoryId } });
                  }
                }}
              />
            ) : (
              <Text style={[styles.emptyText, { color: colors.textMuted, fontFamily: fonts.medium }]}>
                No category spending in this period.
              </Text>
            )
          ) : breakdownMode === 'merchants' ? (
            merchantRows.length === 0 ? (
              <Text style={[styles.emptyText, { color: colors.textMuted, fontFamily: fonts.medium }]}>
                No merchant notes recorded in this period.
              </Text>
            ) : (
              <View style={{ gap: spacing.sm }}>
                {merchantRows.slice(0, 10).map((m) => (
                  <View key={m.merchant} style={styles.breakdownRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.rowLabel, { color: colors.text, fontFamily: fonts.semibold }]}>
                        {m.merchant}
                      </Text>
                      <Text style={[styles.rowSub, { color: colors.textMuted, fontFamily: fonts.medium }]}>
                        {m.count} purchase{m.count > 1 ? 's' : ''} · avg {formatIndianCurrency(m.avgPaise)}
                      </Text>
                    </View>
                    <Text style={[styles.rowAmount, { color: colors.text, fontFamily: fonts.bold }]}>
                      {formatIndianCurrency(m.paise)}
                    </Text>
                  </View>
                ))}
              </View>
            )
          ) : breakdownMode === 'payment' ? (
            paymentRows.length === 0 ? (
              <Text style={[styles.emptyText, { color: colors.textMuted, fontFamily: fonts.medium }]}>
                No payment data in this period.
              </Text>
            ) : (
              <View style={{ gap: spacing.sm }}>
                {paymentRows.map((p) => (
                  <View key={p.method} style={styles.breakdownRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.rowLabel, { color: colors.text, fontFamily: fonts.semibold }]}>
                        {p.method}
                      </Text>
                      <Text style={[styles.rowSub, { color: colors.textMuted, fontFamily: fonts.medium }]}>
                        {p.percent === 0.5 ? '<1' : p.percent}% · {p.count} txn{p.count > 1 ? 's' : ''}
                      </Text>
                    </View>
                    <Text style={[styles.rowAmount, { color: colors.text, fontFamily: fonts.bold }]}>
                      {formatIndianCurrency(p.paise)}
                    </Text>
                  </View>
                ))}
              </View>
            )
          ) : breakdownMode === 'second' ? (
            secondBreakdown.length === 0 ? (
              <Text style={[styles.emptyText, { color: colors.textMuted, fontFamily: fonts.medium }]}>
                No data in this period.
              </Text>
            ) : (
              <View style={{ gap: spacing.sm }}>
                {secondBreakdown.map((row, idx) => (
                  <Pressable
                    key={row.id}
                    disabled={!row.memberId}
                    onPress={() => {
                      if (row.memberId) {
                        router.push({ pathname: '/(tabs)/activity', params: { memberId: row.memberId } });
                      }
                    }}
                    style={styles.breakdownRow}
                  >
                    <View style={styles.breakdownLeft}>
                      <View style={[styles.dot, { backgroundColor: CHART_PALETTE[idx % CHART_PALETTE.length] }]} />
                      <Text style={[styles.rowLabel, { color: colors.text, fontFamily: fonts.semibold }]}>
                        {row.label}
                      </Text>
                    </View>
                    <View style={styles.breakdownRight}>
                      <Text style={[styles.rowAmount, { color: colors.text, fontFamily: fonts.bold }]}>
                        {formatIndianCurrency(row.paise)}
                      </Text>
                      {row.memberId ? <ChevronRight size={16} color={colors.textMuted} /> : null}
                    </View>
                  </Pressable>
                ))}
              </View>
            )
          ) : categoryRows.length === 0 ? (
            <Text style={[styles.emptyText, { color: colors.textMuted, fontFamily: fonts.medium }]}>
              No spending recorded in this period.
            </Text>
          ) : (
            <View style={{ gap: spacing.sm }}>
              {categoryRows.map((c, idx) => (
                <Pressable
                  key={c.categoryId ?? c.categoryName}
                  disabled={!c.categoryId}
                  onPress={() => {
                    if (c.categoryId) {
                      router.push({ pathname: '/(tabs)/activity', params: { categoryId: c.categoryId } });
                    }
                  }}
                  style={styles.breakdownRow}
                >
                  <View style={styles.breakdownLeft}>
                    <View style={[styles.dot, { backgroundColor: CHART_PALETTE[idx % CHART_PALETTE.length] }]} />
                    {c.categoryId ? <CategoryIconBadge categoryName={c.categoryName} size={28} /> : null}
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.rowLabel, { color: colors.text, fontFamily: fonts.semibold }]}>
                        {c.categoryName}
                      </Text>
                      <Text style={[styles.rowSub, { color: colors.textMuted, fontFamily: fonts.medium }]}>
                        {c.percent === 0.5 ? '<1' : c.percent}% · {c.count} expense{c.count > 1 ? 's' : ''}
                      </Text>
                    </View>
                  </View>
                  <View style={styles.breakdownRight}>
                    <Text style={[styles.rowAmount, { color: colors.text, fontFamily: fonts.bold }]}>
                      {formatIndianCurrency(c.paise)}
                    </Text>
                    {c.categoryId ? <ChevronRight size={16} color={colors.textMuted} /> : null}
                  </View>
                </Pressable>
              ))}
            </View>
          )}
        </Card>

        {/* Deterministic Insights + Recurring Detection */}
        <Card tone="surface">
          <View style={styles.insightRow}>
            <View style={[styles.insightIcon, { backgroundColor: colors.softPrimary }]}>
              <Sparkles size={18} color={colors.primary} />
            </View>
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={[styles.eyebrow, { color: colors.textMuted, fontFamily: fonts.bold }]}>
                SPENDING INSIGHT
              </Text>
              <Text style={[styles.insightText, { color: colors.text, fontFamily: fonts.medium }]}>
                {insightText}
              </Text>
              {recurringCandidates.length > 0 ? (
                <Text style={[styles.rowSub, { color: colors.primary, fontFamily: fonts.semibold }]}>
                  Detected {recurringCandidates.length} recurring pattern ({recurringCandidates[0].merchant} · {recurringCandidates[0].frequency})
                </Text>
              ) : null}
            </View>
          </View>
        </Card>
      </ScrollView>
      <FloatingAIButton bottomOffset={18} onPress={() => router.push('/ask-ai')} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  backBtn: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  backText: { fontSize: 16 },
  screenTitle: { fontSize: 17 },
  segmentWrap: { flexDirection: 'row', gap: 4 },
  segmentBtn: { flex: 1, paddingVertical: 8, alignItems: 'center', justifyContent: 'center' },
  segmentText: { fontSize: 14 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  eyebrow: { fontSize: 12 },
  heroTotal: { fontSize: 28, lineHeight: 34, letterSpacing: -0.6 },
  miniSeg: { flexDirection: 'row', gap: 2 },
  miniSegBtn: { paddingHorizontal: 10, paddingVertical: 5 },
  miniSegText: { fontSize: 12 },
  barDetail: { fontSize: 13 },
  barsContainer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    height: 108,
    gap: 8,
  },
  barCol: { flex: 1, alignItems: 'center', gap: 6, height: '100%', justifyContent: 'flex-end' },
  barTrack: { width: '100%', flex: 1, justifyContent: 'flex-end', alignItems: 'center' },
  barFill: { width: '68%', borderRadius: 6, minHeight: 4 },
  barLabel: { fontSize: 11 },
  tabChip: { paddingHorizontal: 14, paddingVertical: 8, borderWidth: 1 },
  tabChipText: { fontSize: 13 },
  emptyText: { fontSize: 14, textAlign: 'center', paddingVertical: 12 },
  breakdownRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 6,
    gap: 10,
  },
  breakdownLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  breakdownRight: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  rowLabel: { fontSize: 15 },
  rowSub: { fontSize: 12 },
  rowAmount: { fontSize: 15 },
  insightRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  insightIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  insightText: { fontSize: 14, lineHeight: 20 },
});
