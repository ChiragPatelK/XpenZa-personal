import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { ArrowLeft, ChevronRight, Sparkles } from 'lucide-react-native';
import { useAuth } from '../src/auth/AuthProvider';
import { compareMonthsPaise, getIstMonthKey, getPreviousMonthKey } from '../src/budgets/calculations';
import { Card, CategoryIconBadge } from '../src/components';
import { useExpenses } from '../src/expenses/ExpensesProvider';
import {
  calculateFamilySpendingPaise,
  calculateMemberContributions,
  calculatePersonalBreakdown,
  calculatePersonalSpendingPaise,
  formatIndianCurrency,
} from '../src/expenses/financialEngine';
import { getIstDateKey, isMaskedPrivateEntry } from '../src/expenses/history';
import { amountNumberToPaise } from '../src/expenses/money';
import { useFamily } from '../src/family/FamilyProvider';
import { useTheme } from '../src/theme/ThemeProvider';

type ScopeMode = 'family' | 'personal';
type TimeWindow = '7d' | 'month';
type BreakdownMode = 'category' | 'second';

const CHART_PALETTE = [
  '#006B67',
  '#066AFA',
  '#5A4E97',
  '#D97706',
  '#058065',
  '#B83111',
  '#616875',
];

function getIstDaysBack(count: number): { key: string; shortLabel: string; fullLabel: string }[] {
  const days: { key: string; shortLabel: string; fullLabel: string }[] = [];
  const now = new Date();
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(now.getTime() - i * 86400000);
    const key = getIstDateKey(d);
    const shortLabel =
      count <= 7
        ? new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short' })
            .format(d)
            .slice(0, 3)
        : new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric' }).format(d);
    const fullLabel = new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: 'numeric',
      month: 'short',
    }).format(d);
    days.push({ key, shortLabel, fullLabel });
  }
  return days;
}

export default function SpendAnalysisScreen() {
  const router = useRouter();
  const { theme } = useTheme();
  const { colors, fonts, radii, spacing } = theme;
  const { user } = useAuth();
  const { members } = useFamily();
  const { expenses, sharesByTxId } = useExpenses();

  const [scope, setScope] = useState<ScopeMode>('family');
  const [windowMode, setWindowMode] = useState<TimeWindow>('7d');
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
    if (windowMode === 'month') return monthTxs;
    return expenses.filter((e) => sevenDayKeys.has(getIstDateKey(e.occurred_at)));
  }, [windowMode, monthTxs, expenses, sevenDayKeys]);

  const barSeries = useMemo(() => {
    if (windowMode === '7d') {
      return getIstDaysBack(7).map((d) => {
        const dayTxs = expenses.filter((e) => getIstDateKey(e.occurred_at) === d.key);
        const paise =
          scope === 'family'
            ? calculateFamilySpendingPaise(dayTxs)
            : calculatePersonalSpendingPaise(dayTxs, sharesByTxId, userId);
        return { ...d, paise };
      });
    }
    // 4 buckets for current month: Days 1-7, 8-14, 15-21, 22-31
    const buckets = [
      { key: 'w1', shortLabel: 'W1', fullLabel: 'Days 1–7', min: 1, max: 7 },
      { key: 'w2', shortLabel: 'W2', fullLabel: 'Days 8–14', min: 8, max: 14 },
      { key: 'w3', shortLabel: 'W3', fullLabel: 'Days 15–21', min: 15, max: 21 },
      { key: 'w4', shortLabel: 'W4', fullLabel: 'Days 22–31', min: 22, max: 31 },
    ];
    return buckets.map((b) => {
      const bTxs = monthTxs.filter((e) => {
        const day = Number(getIstDateKey(e.occurred_at).slice(8, 10));
        return day >= b.min && day <= b.max;
      });
      const paise =
        scope === 'family'
          ? calculateFamilySpendingPaise(bTxs)
          : calculatePersonalSpendingPaise(bTxs, sharesByTxId, userId);
      return { key: b.key, shortLabel: b.shortLabel, fullLabel: b.fullLabel, paise };
    });
  }, [windowMode, scope, expenses, monthTxs, sharesByTxId, userId]);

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
      : calculatePersonalSpendingPaise(windowTxs, sharesByTxId, userId);
  }, [scope, windowTxs, sharesByTxId, userId]);

  const categoryBreakdown = useMemo(() => {
    const map = new Map<string, { label: string; categoryId: string | null; paise: number }>();
    for (const tx of windowTxs) {
      if (tx.deleted_at || tx.status === 'flagged' || tx.is_demo) continue;
      if (tx.type !== 'expense') continue;
      const masked = isMaskedPrivateEntry(tx, userId);

      let paise = 0;
      if (scope === 'family') {
        paise = amountNumberToPaise(tx.amount);
      } else {
        const shares = sharesByTxId.get(tx.id);
        if (shares && shares.length > 0) {
          paise = shares.find((s) => s.userId === userId)?.sharePaise ?? 0;
        } else {
          const payer = tx.paid_by ?? tx.user_id;
          paise = payer === userId ? amountNumberToPaise(tx.amount) : 0;
        }
      }
      if (paise <= 0) continue;

      const label = masked ? 'Private' : tx.category_name ?? 'Other';
      const catId = masked ? null : tx.category_id;
      const key = masked ? '__private__' : catId ?? label;
      const prev = map.get(key) ?? { label, categoryId: catId, paise: 0 };
      prev.paise += paise;
      map.set(key, prev);
    }
    return Array.from(map.values()).sort((a, b) => b.paise - a.paise);
  }, [windowTxs, scope, userId, sharesByTxId]);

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
    const p = calculatePersonalBreakdown(windowTxs, sharesByTxId, userId);
    return [
      { id: 'direct', label: 'Paid directly', paise: p.individualPaise, memberId: null },
      { id: 'split', label: 'Your share of splits', paise: p.splitSharesPaise, memberId: null },
      { id: 'private', label: 'Private expenses', paise: p.privatePaise, memberId: null },
    ].filter((r) => r.paise > 0);
  }, [scope, windowTxs, sharesByTxId, members, userId]);

  const activeRows =
    breakdownMode === 'category'
      ? categoryBreakdown.map((c, idx) => ({
          id: c.categoryId ?? c.label,
          label: c.label,
          paise: c.paise,
          color: CHART_PALETTE[idx % CHART_PALETTE.length],
          categoryId: c.categoryId,
          memberId: null as string | null,
        }))
      : secondBreakdown.map((s, idx) => ({
          id: s.id,
          label: s.label,
          paise: s.paise,
          color: CHART_PALETTE[idx % CHART_PALETTE.length],
          categoryId: null as string | null,
          memberId: s.memberId,
        }));

  const breakdownSum = Math.max(
    1,
    activeRows.reduce((sum, r) => sum + r.paise, 0)
  );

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
    const topCat = categoryBreakdown[0];
    if (!topCat) return 'Add expenses to unlock spending insights.';
    const pctText =
      cmp.percentChange === null
        ? ''
        : cmp.percentChange === 0
          ? ' Month-over-month spend is flat.'
          : ` Overall monthly spend is ${Math.abs(cmp.percentChange)}% ${cmp.percentChange < 0 ? 'lower' : 'higher'} than last month.`;
    return `Top category is ${topCat.label} at ${formatIndianCurrency(topCat.paise)}.${pctText}`;
  }, [scope, expenses, sharesByTxId, userId, monthKey, prevMonthKey, categoryBreakdown]);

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

      <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.lg, paddingBottom: 40 }}>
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
                  {windowMode === '7d' ? 'Last 7 days total' : 'This month total'}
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

            {activeBar ? (
              <Text style={[styles.barDetail, { color: colors.primary, fontFamily: fonts.semibold }]}>
                {activeBar.fullLabel}: {formatIndianCurrency(activeBar.paise)}
              </Text>
            ) : null}

            <View style={styles.barsContainer}>
              {barSeries.map((bar) => {
                const isSelected = activeBar?.key === bar.key;
                const pct = Math.max(8, Math.round((bar.paise / maxBarPaise) * 100));
                const accent = scope === 'family' ? colors.walletCard : colors.personalCard;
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

        {/* Breakdown: Category | Paid by (or Share type) */}
        <Card tone="surface">
          <View style={{ gap: spacing.md }}>
            <View
              style={[
                styles.segmentWrap,
                { backgroundColor: colors.surfaceAlt, borderRadius: radii.md, padding: 3 },
              ]}
            >
              <Pressable
                onPress={() => setBreakdownMode('category')}
                style={[
                  styles.segmentBtn,
                  {
                    backgroundColor: breakdownMode === 'category' ? colors.surface : 'transparent',
                    borderRadius: radii.sm,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.segmentText,
                    {
                      color: breakdownMode === 'category' ? colors.text : colors.textMuted,
                      fontFamily: breakdownMode === 'category' ? fonts.bold : fonts.medium,
                    },
                  ]}
                >
                  Category
                </Text>
              </Pressable>
              <Pressable
                onPress={() => setBreakdownMode('second')}
                style={[
                  styles.segmentBtn,
                  {
                    backgroundColor: breakdownMode === 'second' ? colors.surface : 'transparent',
                    borderRadius: radii.sm,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.segmentText,
                    {
                      color: breakdownMode === 'second' ? colors.text : colors.textMuted,
                      fontFamily: breakdownMode === 'second' ? fonts.bold : fonts.medium,
                    },
                  ]}
                >
                  {scope === 'family' ? 'Paid by' : 'Share type'}
                </Text>
              </Pressable>
            </View>

            {/* Stacked Proportional Bar */}
            {activeRows.length > 0 ? (
              <View style={[styles.stackedBar, { backgroundColor: colors.surfaceAlt }]}>
                {activeRows.map((row) => (
                  <View
                    key={row.id}
                    style={{
                      flex: Math.max(1, row.paise),
                      backgroundColor: row.color,
                      height: '100%',
                    }}
                  />
                ))}
              </View>
            ) : null}

            {activeRows.length === 0 ? (
              <Text style={[styles.emptyText, { color: colors.textMuted, fontFamily: fonts.medium }]}>
                No spending recorded in this period.
              </Text>
            ) : (
              <View style={{ gap: spacing.sm }}>
                {activeRows.map((row) => {
                  const pct = Math.round((row.paise / breakdownSum) * 100);
                  const canDrill = Boolean(row.categoryId || row.memberId);
                  return (
                    <Pressable
                      key={row.id}
                      disabled={!canDrill}
                      onPress={() => {
                        if (row.categoryId) {
                          router.push({
                            pathname: '/(tabs)/activity',
                            params: { categoryId: row.categoryId },
                          });
                        } else if (row.memberId) {
                          router.push({
                            pathname: '/(tabs)/activity',
                            params: { memberId: row.memberId },
                          });
                        }
                      }}
                      style={styles.breakdownRow}
                    >
                      <View style={styles.breakdownLeft}>
                        <View style={[styles.dot, { backgroundColor: row.color }]} />
                        {breakdownMode === 'category' && row.categoryId ? (
                          <CategoryIconBadge categoryName={row.label} size={28} />
                        ) : null}
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.rowLabel, { color: colors.text, fontFamily: fonts.semibold }]}>
                            {row.label}
                          </Text>
                          <Text style={[styles.rowSub, { color: colors.textMuted, fontFamily: fonts.medium }]}>
                            {pct}% of total
                          </Text>
                        </View>
                      </View>
                      <View style={styles.breakdownRight}>
                        <Text style={[styles.rowAmount, { color: colors.text, fontFamily: fonts.bold }]}>
                          {formatIndianCurrency(row.paise)}
                        </Text>
                        {canDrill ? <ChevronRight size={16} color={colors.textMuted} /> : null}
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            )}
          </View>
        </Card>

        {/* Deterministic Insights */}
        <Card tone="surface">
          <View style={styles.insightRow}>
            <View style={[styles.insightIcon, { backgroundColor: colors.softPrimary }]}>
              <Sparkles size={18} color={colors.primary} />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={[styles.eyebrow, { color: colors.textMuted, fontFamily: fonts.bold }]}>
                SPENDING INSIGHT
              </Text>
              <Text style={[styles.insightText, { color: colors.text, fontFamily: fonts.medium }]}>
                {insightText}
              </Text>
            </View>
          </View>
        </Card>
      </ScrollView>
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
  stackedBar: {
    height: 12,
    borderRadius: 999,
    overflow: 'hidden',
    flexDirection: 'row',
    gap: 2,
  },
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
