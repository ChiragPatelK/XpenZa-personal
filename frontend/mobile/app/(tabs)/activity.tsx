import React, { useCallback, useMemo, useState } from 'react';
import {
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { GitMerge, ListOrdered, Lock, Plus, SlidersHorizontal, X } from 'lucide-react-native';
import { useAuth } from '../../src/auth/AuthProvider';
import { getIstMonthKey, getPreviousMonthKey } from '../../src/budgets/calculations';
import {
  Amount,
  BottomSheet,
  Button,
  Card,
  CategoryCreatorSheet,
  CategoryIconBadge,
  Chip,
  EmptyState,
  Input,
  Toast,
  Treemap,
} from '../../src/components';
import { useExpenses, type ExpenseListItem } from '../../src/expenses/ExpensesProvider';
import { formatIndianCurrency, resolvePersonalTxDeltaPaise } from '../../src/expenses/financialEngine';
import {
  ActivityTypeFilter,
  calculateTotalsPaise,
  filterTransactions,
  getIstDateKey,
  getTransactionPresentation,
  groupByIstDay,
  isMaskedPrivateEntry,
} from '../../src/expenses/history';
import { formatIstDateTime, parseAmountToPaise } from '../../src/expenses/money';
import { useFamily } from '../../src/family/FamilyProvider';
import { useTheme } from '../../src/theme/ThemeProvider';

type DatePreset = 'all' | 'this_month' | 'last_month' | 'last_7_days' | 'custom';
const PAYMENT_METHODS = ['UPI', 'Cash', 'Card', 'Bank'] as const;

export default function ActivityTabScreen() {
  const params = useLocalSearchParams<{
    categoryId?: string;
    monthKey?: string;
    memberId?: string;
    budgetDrilldown?: string;
    splitOnly?: string;
    privateOnly?: string;
    minAmount?: string;
    maxAmount?: string;
    strictMin?: string;
    strictMax?: string;
    paymentMethod?: string;
    search?: string;
  }>();
  const router = useRouter();
  const { theme } = useTheme();
  const { colors, fonts, radii, spacing } = theme;
  const { user } = useAuth();
  const { members } = useFamily();
  const {
    expenses,
    sharesByTxId,
    categories,
    loading,
    loadError,
    refreshExpenses,
    mergeTransactions,
    createCustomCategory,
  } = useExpenses();

  const [query, setQuery] = useState(params.search ?? '');
  const [typeFilter, setTypeFilter] = useState<ActivityTypeFilter>('all');
  const [privateOnly, setPrivateOnly] = useState(params.privateOnly === '1');
  const [showSpendMap, setShowSpendMap] = useState(false);

  const [categoryId, setCategoryId] = useState<string | null>(params.categoryId ?? null);
  const [monthKeyFilter, setMonthKeyFilter] = useState<string | null>(params.monthKey ?? null);
  const [memberIdFilter, setMemberIdFilter] = useState<string | null>(
    params.memberId ? params.memberId : null
  );
  const [memberMatchMode, setMemberMatchMode] = useState<'owner' | 'paid_by' | 'has_share'>(
    params.budgetDrilldown === '1' ? 'has_share' : 'paid_by'
  );
  const [budgetDrilldown, setBudgetDrilldown] = useState<boolean>(params.budgetDrilldown === '1');
  const [datePreset, setDatePreset] = useState<DatePreset>(params.monthKey ? 'custom' : 'all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [paymentMethodFilter, setPaymentMethodFilter] = useState<string | null>(params.paymentMethod ?? null);
  const [minAmountText, setMinAmountText] = useState(params.minAmount ?? '');
  const [maxAmountText, setMaxAmountText] = useState(params.maxAmount ?? '');
  const [strictMin, setStrictMin] = useState(params.strictMin === '1');
  const [strictMax, setStrictMax] = useState(params.strictMax === '1');
  const [splitOnly, setSplitOnly] = useState(params.splitOnly === '1');

  const paramSignature = `${params.categoryId ?? ''}|${params.monthKey ?? ''}|${params.memberId ?? ''}|${params.budgetDrilldown ?? ''}|${params.splitOnly ?? ''}|${params.privateOnly ?? ''}|${params.minAmount ?? ''}|${params.maxAmount ?? ''}|${params.strictMin ?? ''}|${params.strictMax ?? ''}|${params.paymentMethod ?? ''}|${params.search ?? ''}`;
  const [lastParamSig, setLastParamSig] = useState<string>(paramSignature);

  if (paramSignature !== lastParamSig) {
    setLastParamSig(paramSignature);
    setShowSpendMap(false);
    setQuery(params.search ?? '');
    setPrivateOnly(params.privateOnly === '1');
    setCategoryId(params.categoryId ?? null);
    setMonthKeyFilter(params.monthKey ?? null);
    setMemberIdFilter(params.memberId ? params.memberId : null);
    setBudgetDrilldown(params.budgetDrilldown === '1');
    setMemberMatchMode(params.budgetDrilldown === '1' ? 'has_share' : 'paid_by');
    setPaymentMethodFilter(params.paymentMethod ?? null);
    setMinAmountText(params.minAmount ?? '');
    setMaxAmountText(params.maxAmount ?? '');
    setStrictMin(params.strictMin === '1');
    setStrictMax(params.strictMax === '1');
    setSplitOnly(params.splitOnly === '1');
    setDatePreset(params.monthKey ? 'custom' : 'all');
  }

  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [mergeMode, setMergeMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [merging, setMerging] = useState(false);

  const [catSheetOpen, setCatSheetOpen] = useState(false);
  const [toast, setToast] = useState<{ message: string; tone: 'green' | 'red' | 'yellow' } | null>(
    null
  );

  const resolvedDateRange = useMemo(() => {
    if (monthKeyFilter) {
      return { monthKey: monthKeyFilter, from: null, to: null };
    }
    if (datePreset === 'this_month') {
      return { monthKey: getIstMonthKey(), from: null, to: null };
    }
    if (datePreset === 'last_month') {
      return { monthKey: getPreviousMonthKey(getIstMonthKey()), from: null, to: null };
    }
    if (datePreset === 'last_7_days') {
      const now = new Date();
      const from = getIstDateKey(new Date(now.getTime() - 6 * 86400000));
      const to = getIstDateKey(now);
      return { monthKey: null, from, to };
    }
    if (datePreset === 'custom') {
      return {
        monthKey: null,
        from: dateFrom.trim() || null,
        to: dateTo.trim() || null,
      };
    }
    return { monthKey: null, from: null, to: null };
  }, [monthKeyFilter, datePreset, dateFrom, dateTo]);

  const minPaise = useMemo(() => parseAmountToPaise(minAmountText), [minAmountText]);
  const maxPaise = useMemo(() => parseAmountToPaise(maxAmountText), [maxAmountText]);

  const filtered = useMemo(
    () =>
      filterTransactions(
        expenses,
        {
          query,
          typeFilter,
          categoryId,
          privateOnly,
          monthKey: resolvedDateRange.monthKey,
          dateFrom: resolvedDateRange.from,
          dateTo: resolvedDateRange.to,
          memberId: memberIdFilter,
          memberMatchMode,
          paymentMethod: paymentMethodFilter,
          minPaise,
          maxPaise,
          strictMin,
          strictMax,
          splitOnly,
          budgetDrilldown,
        },
        user?.id ?? null,
        sharesByTxId
      ),
    [
      expenses,
      query,
      typeFilter,
      categoryId,
      privateOnly,
      resolvedDateRange,
      memberIdFilter,
      memberMatchMode,
      paymentMethodFilter,
      minPaise,
      maxPaise,
      strictMin,
      strictMax,
      splitOnly,
      budgetDrilldown,
      user?.id,
      sharesByTxId,
    ]
  );

  const allTxMap = useMemo(() => new Map(expenses.map((e) => [e.id, e])), [expenses]);

  const getDisplaySignedPaise = useCallback(
    (item: ExpenseListItem): number => {
      if (budgetDrilldown && memberIdFilter) {
        return resolvePersonalTxDeltaPaise(item, sharesByTxId, memberIdFilter, allTxMap).delta;
      }
      const amt = Math.round(Number(item.amount) * 100);
      return item.type === 'refund' ? -amt : item.type === 'expense' ? amt : 0;
    },
    [budgetDrilldown, memberIdFilter, sharesByTxId, allTxMap]
  );

  const netExpensePaise = useMemo(() => {
    if (budgetDrilldown && memberIdFilter) {
      let sum = 0;
      for (const item of filtered) {
        if (item.deleted_at || item.status === 'flagged') continue;
        if (item.type !== 'expense' && item.type !== 'refund') continue;
        sum += getDisplaySignedPaise(item);
      }
      return sum;
    }
    return calculateTotalsPaise(filtered).netExpensePaise;
  }, [filtered, budgetDrilldown, memberIdFilter, getDisplaySignedPaise]);

  const dayGroups = useMemo(() => {
    const groups = groupByIstDay(filtered);
    if (!(budgetDrilldown && memberIdFilter)) return groups;
    return groups.map((g) => ({
      ...g,
      dayNetExpensePaise: g.items.reduce(
        (s, it) =>
          it.deleted_at || it.status === 'flagged' || (it.type !== 'expense' && it.type !== 'refund')
            ? s
            : s + getDisplaySignedPaise(it),
        0
      ),
    }));
  }, [filtered, budgetDrilldown, memberIdFilter, getDisplaySignedPaise]);

  const categoryById = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories]
  );

  const treemapBlocks = useMemo(() => {
    const scope = privateOnly ? 'personal' : 'family';
    const catMap = new Map<string, { categoryId: string | null; label: string; paise: number }>();
    for (const tx of filtered) {
      if (tx.deleted_at || tx.is_demo || tx.status === 'flagged') continue;
      if (tx.type !== 'expense' && tx.type !== 'refund') continue;
      if (scope === 'family' && !budgetDrilldown && tx.is_private) continue;
      if (scope === 'personal' && tx.is_private && tx.user_id !== user?.id) continue;
      const delta = getDisplaySignedPaise(tx);
      const catId = tx.category_id ?? null;
      const label = tx.category_name ?? 'Other';
      const key = catId ?? label;
      const prev = catMap.get(key) ?? { categoryId: catId, label, paise: 0 };
      prev.paise += delta;
      catMap.set(key, prev);
    }
    const positive = Array.from(catMap.entries())
      .map(([key, v]) => ({ key, categoryId: v.categoryId, label: v.label, spentPaise: v.paise }))
      .filter((b) => b.spentPaise > 0)
      .sort((a, b) => b.spentPaise - a.spentPaise);
    const total = positive.reduce((s, b) => s + b.spentPaise, 0);
    return positive.map((b) => ({
      ...b,
      sharePercent: total > 0 ? Math.round((b.spentPaise * 100) / total) : 0,
      isPrivateGroup: false,
    }));
  }, [filtered, privateOnly, user?.id, budgetDrilldown, getDisplaySignedPaise]);

  const activeAdvancedCount = useMemo(() => {
    let count = 0;
    if (categoryId) count++;
    if (monthKeyFilter || datePreset !== 'all') count++;
    if (paymentMethodFilter) count++;
    if (minPaise !== null || maxPaise !== null) count++;
    if (splitOnly) count++;
    if (memberIdFilter && memberMatchMode === 'has_share') count++;
    return count;
  }, [
    categoryId,
    monthKeyFilter,
    datePreset,
    paymentMethodFilter,
    minPaise,
    maxPaise,
    splitOnly,
    memberIdFilter,
    memberMatchMode,
  ]);

  const memberNameMap = useMemo(
    () => new Map(members.map((m) => [m.user_id, m.profile_name])),
    [members]
  );

  const clearAllFilters = () => {
    setQuery('');
    setTypeFilter('all');
    setPrivateOnly(false);
    setCategoryId(null);
    setMonthKeyFilter(null);
    setMemberIdFilter(null);
    setMemberMatchMode('paid_by');
    setBudgetDrilldown(false);
    setDatePreset('all');
    setDateFrom('');
    setDateTo('');
    setPaymentMethodFilter(null);
    setMinAmountText('');
    setMaxAmountText('');
    setStrictMin(false);
    setStrictMax(false);
    setSplitOnly(false);
  };

  const toggleMergeSelect = (id: string, ownerId: string) => {
    if (!user || ownerId !== user.id) {
      setToast({ message: 'You can only merge your own entries', tone: 'red' });
      return;
    }
    setSelectedIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 2) return [prev[1], id];
      return [...prev, id];
    });
  };

  const handleMerge = async () => {
    if (selectedIds.length !== 2) return;
    setMerging(true);
    try {
      const res = await mergeTransactions(selectedIds[0], selectedIds[1]);
      if (res.error) {
        setToast({ message: res.error, tone: 'red' });
      } else {
        setSelectedIds([]);
        setMergeMode(false);
        setToast({ message: 'Entries merged (tap kept entry to Split anytime)', tone: 'green' });
      }
    } finally {
      setMerging(false);
    }
  };

  const listHeader = (
    <View style={{ gap: spacing.md }}>
      <View style={styles.headerRow}>
        <Text style={[styles.title, { color: colors.text, fontFamily: fonts.bold }]}>
          Activity
        </Text>
        <View style={styles.headerActions}>
          <Pressable
            testID="activity-filters-button"
            onPress={() => setFilterSheetOpen(true)}
            style={[
              styles.filterBtn,
              {
                backgroundColor: activeAdvancedCount > 0 ? colors.softPrimary : colors.surface,
                borderColor: activeAdvancedCount > 0 ? colors.primary : colors.border,
                borderWidth: theme.borders.thin,
                borderRadius: radii.md,
              },
            ]}
          >
            <SlidersHorizontal
              size={16}
              color={activeAdvancedCount > 0 ? colors.primary : colors.text}
            />
            <Text
              style={[
                styles.filterBtnText,
                {
                  color: activeAdvancedCount > 0 ? colors.primary : colors.text,
                  fontFamily: fonts.semibold,
                },
              ]}
            >
              Filters{activeAdvancedCount > 0 ? ` (${activeAdvancedCount})` : ''}
            </Text>
          </Pressable>

          <Button
            label={mergeMode ? 'Cancel' : 'Merge'}
            variant={mergeMode ? 'red' : 'surface'}
            icon={
              <GitMerge
                size={16}
                color={mergeMode ? colors.onAccent : colors.text}
                strokeWidth={2.5}
              />
            }
            onPress={() => {
              setMergeMode((p) => !p);
              setSelectedIds([]);
            }}
          />
        </View>
      </View>

      {loadError ? (
        <Card tone="red">
          <Text style={[styles.bannerText, { color: colors.onAccent, fontFamily: fonts.bold }]}>
            {loadError}
          </Text>
        </Card>
      ) : null}

      {/* Full-Width Large Total Expenses Above Search & Tabs */}
      <Card tone="surface">
        <View style={{ gap: 2 }}>
          <Text style={[styles.totalLabel, { color: colors.textMuted, fontFamily: fonts.bold }]}>
            TOTAL EXPENSES ({filtered.length} MATCHING)
          </Text>
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            style={[styles.fullTotalAmt, { color: colors.text, fontFamily: fonts.bold }]}
          >
            {formatIndianCurrency(netExpensePaise)}
          </Text>
        </View>
      </Card>

      <Input
        placeholder="Search by note, category, member, or amount…"
        value={query}
        onChangeText={setQuery}
        returnKeyType="search"
      />

      {/* All | Expenses | Split | Private Segmented Control */}
      <View
        style={[
          styles.segmentWrap,
          { backgroundColor: colors.surfaceAlt, borderRadius: radii.md, padding: 3 },
        ]}
      >
        {(
          [
            { key: 'all', label: 'All' },
            { key: 'expense', label: 'Expenses' },
            { key: 'split', label: 'Split' },
            { key: 'private', label: 'Private' },
          ] as const
        ).map((seg) => {
          const active =
            seg.key === 'private'
              ? privateOnly
              : !privateOnly && typeFilter === seg.key;
          return (
            <Pressable
              key={seg.key}
              onPress={() => {
                if (seg.key === 'private') {
                  setPrivateOnly(true);
                  setTypeFilter('all');
                } else {
                  setPrivateOnly(false);
                  setTypeFilter(seg.key);
                }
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

      {/* Horizontal Everyone | Member Filter Chips */}
      {members.length > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.memberStrip}
        >
          <Pressable
            onPress={() => setMemberIdFilter(null)}
            style={[
              styles.memberChip,
              {
                backgroundColor: !memberIdFilter ? colors.primary : colors.surface,
                borderColor: !memberIdFilter ? colors.primary : colors.border,
                borderWidth: theme.borders.thin,
              },
            ]}
          >
            <Text
              style={[
                styles.memberChipText,
                {
                  color: !memberIdFilter ? '#FFFFFF' : colors.text,
                  fontFamily: !memberIdFilter ? fonts.bold : fonts.medium,
                },
              ]}
            >
              Everyone
            </Text>
          </Pressable>
          {members.map((m) => {
            const active = memberIdFilter === m.user_id;
            const firstName = m.profile_name.split(' ')[0];
            return (
              <Pressable
                key={m.user_id}
                onPress={() => setMemberIdFilter(active ? null : m.user_id)}
                style={[
                  styles.memberChip,
                  {
                    backgroundColor: active ? colors.primary : colors.surface,
                    borderColor: active ? colors.primary : colors.border,
                    borderWidth: theme.borders.thin,
                  },
                ]}
              >
                <View
                  style={[
                    styles.memberAvatar,
                    { backgroundColor: active ? 'rgba(255,255,255,0.22)' : colors.softPrimary },
                  ]}
                >
                  <Text
                    style={[
                      styles.memberAvatarText,
                      {
                        color: active ? '#FFFFFF' : colors.primary,
                        fontFamily: fonts.bold,
                      },
                    ]}
                  >
                    {m.profile_name.charAt(0).toUpperCase()}
                  </Text>
                </View>
                <Text
                  style={[
                    styles.memberChipText,
                    {
                      color: active ? '#FFFFFF' : colors.text,
                      fontFamily: active ? fonts.bold : fonts.medium,
                    },
                  ]}
                >
                  {m.user_id === user?.id ? `${firstName} (You)` : firstName}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}

      {/* Active Contextual Filter Banner */}
      {categoryId || monthKeyFilter || budgetDrilldown || splitOnly || paymentMethodFilter ? (
        <Card tone="surface">
          <View style={styles.contextRow}>
            <View style={styles.contextChips}>
              {categoryId ? (
                <Chip
                  label={categories.find((c) => c.id === categoryId)?.name ?? 'Category'}
                  selected
                  onPress={() => setCategoryId(null)}
                  icon={<X size={12} color={colors.primary} />}
                />
              ) : null}
              {monthKeyFilter ? (
                <Chip
                  label={monthKeyFilter}
                  selected
                  onPress={() => setMonthKeyFilter(null)}
                  icon={<X size={12} color={colors.primary} />}
                />
              ) : null}
              {splitOnly ? (
                <Chip
                  label="Split only"
                  selected
                  onPress={() => setSplitOnly(false)}
                  icon={<X size={12} color={colors.primary} />}
                />
              ) : null}
              {paymentMethodFilter ? (
                <Chip
                  label={paymentMethodFilter}
                  selected
                  onPress={() => setPaymentMethodFilter(null)}
                  icon={<X size={12} color={colors.primary} />}
                />
              ) : null}
              {budgetDrilldown ? (
                <Chip
                  label="Budget scope"
                  selected
                  onPress={() => setBudgetDrilldown(false)}
                  icon={<X size={12} color={colors.primary} />}
                />
              ) : null}
            </View>
            <Pressable onPress={clearAllFilters}>
              <Text style={[styles.clearText, { color: colors.primary, fontFamily: fonts.bold }]}>
                Clear all
              </Text>
            </Pressable>
          </View>
        </Card>
      ) : null}

      <View style={styles.rowBetween}>
        <Pressable
          onPress={() => setShowSpendMap((s) => !s)}
          style={styles.mapToggle}
        >
          <ListOrdered size={14} color={colors.primary} />
          <Text style={[styles.clearText, { color: colors.primary, fontFamily: fonts.bold }]}>
            {showSpendMap ? 'Hide spend map' : 'Show category spend map'}
          </Text>
        </Pressable>
        <Pressable onPress={() => setCatSheetOpen(true)} style={styles.mapToggle}>
          <Plus size={14} color={colors.primary} />
          <Text style={[styles.clearText, { color: colors.primary, fontFamily: fonts.bold }]}>
            New category
          </Text>
        </Pressable>
      </View>

      {showSpendMap && treemapBlocks.length > 0 ? (
        <Card tone="surface">
          <Treemap
            blocks={treemapBlocks}
            onSelectBlock={(b) => {
              if (b.categoryId) {
                setCategoryId(b.categoryId);
                setShowSpendMap(false);
              }
            }}
          />
        </Card>
      ) : null}

      {mergeMode ? (
        <Card tone="blue">
          <View style={styles.rowBetween}>
            <Text style={[styles.bannerText, { color: colors.onAccent, fontFamily: fonts.bold, flex: 1 }]}>
              Select 2 of your entries to merge ({selectedIds.length}/2)
            </Text>
            <Button
              label={merging ? 'Merging…' : 'Merge'}
              variant="surface"
              disabled={selectedIds.length !== 2 || merging}
              loading={merging}
              onPress={() => void handleMerge()}
            />
          </View>
        </Card>
      ) : null}
    </View>
  );

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top']}>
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

      <FlatList
        data={dayGroups}
        keyExtractor={(group) => group.dateKey}
        ListHeaderComponent={listHeader}
        initialNumToRender={10}
        maxToRenderPerBatch={10}
        windowSize={7}
        removeClippedSubviews
        refreshControl={
          <RefreshControl refreshing={loading} onRefresh={() => void refreshExpenses()} />
        }
        contentContainerStyle={{
          padding: spacing.lg,
          gap: spacing.md,
          paddingBottom: 132,
        }}
        ListEmptyComponent={
          <EmptyState
            title="No matching entries"
            description="Try clearing a filter or adding a new expense."
            actionLabel={activeAdvancedCount > 0 || query ? 'Clear filters' : 'Add expense'}
            onAction={() => {
              if (activeAdvancedCount > 0 || query) clearAllFilters();
              else router.push('/expense/add');
            }}
          />
        }
        renderItem={({ item: group }) => (
          <View style={{ gap: spacing.xs }}>
            <View style={styles.rowBetween}>
              <Text style={[styles.totalLabel, { color: colors.textMuted, fontFamily: fonts.bold }]}>
                {group.label}
              </Text>
              <Text style={[styles.totalLabel, { color: colors.textMuted, fontFamily: fonts.bold }]}>
                {formatIndianCurrency(group.dayNetExpensePaise)}
              </Text>
            </View>
            <Card tone="surface" padded={false}>
              {group.items.map((item, idx) => {
                const masked = isMaskedPrivateEntry(item, user?.id ?? null);
                const pres = getTransactionPresentation(item);
                const isSelected = selectedIds.includes(item.id);
                const payerId = item.paid_by ?? item.user_id;
                const payerName =
                  payerId === user?.id ? 'You' : memberNameMap.get(payerId) ?? item.owner_name;
                const isSplit = item.split_method && item.split_method !== 'none';
                const rowTitle = masked
                  ? `${item.owner_name} · Private`
                  : item.note?.trim() || item.category_name || 'Expense';

                const rowPaise = Math.abs(getDisplaySignedPaise(item));
                const fullPaise = Math.round(Number(item.amount) * 100);
                const isShareView = budgetDrilldown && memberIdFilter && rowPaise > 0 && rowPaise !== fullPaise;

                return (
                  <Pressable
                    key={item.id}
                    onPress={() => {
                      if (mergeMode) {
                        toggleMergeSelect(item.id, item.user_id);
                      } else {
                        router.push({ pathname: '/expense/[id]', params: { id: item.id } });
                      }
                    }}
                    style={[
                      styles.txCard,
                      {
                        backgroundColor: isSelected ? colors.softPrimary : 'transparent',
                        borderTopWidth: idx > 0 ? StyleSheet.hairlineWidth : 0,
                        borderTopColor: colors.border,
                      },
                    ]}
                  >
                    <View style={styles.txLeft}>
                      {masked ? (
                        <View style={[styles.privateBadge, { backgroundColor: colors.surfaceAlt }]}>
                          <Lock size={16} color={colors.textMuted} />
                        </View>
                      ) : (
                        <CategoryIconBadge
                          categoryName={item.category_name}
                          iconName={item.category_id ? categoryById.get(item.category_id)?.icon : null}
                          customColor={item.category_id ? categoryById.get(item.category_id)?.color : null}
                        />
                      )}
                      <View style={{ flex: 1 }}>
                        <Text
                          style={[styles.txTitle, { color: colors.text, fontFamily: fonts.semibold }]}
                          numberOfLines={1}
                        >
                          {rowTitle}
                        </Text>
                        <Text
                          style={[styles.txSub, { color: colors.textMuted, fontFamily: fonts.medium }]}
                          numberOfLines={1}
                        >
                          {masked ? 'Private' : `Paid by ${payerName}`}
                          {isSplit ? ' · Split' : ''}
                          {isShareView ? ` · Share of ${formatIndianCurrency(fullPaise)}` : ''}
                          {!masked && item.payment_method ? ` · ${item.payment_method}` : ''}
                          {' · '}
                          {formatIstDateTime(item.occurred_at)}
                        </Text>
                      </View>
                    </View>
                    <Amount
                      value={rowPaise / 100}
                      size="md"
                      polarity={pres.polarity}
                      showSign={pres.showSign}
                    />
                  </Pressable>
                );
              })}
            </Card>
          </View>
        )}
      />

      {/* Advanced Filters BottomSheet */}
      <BottomSheet
        visible={filterSheetOpen}
        onClose={() => setFilterSheetOpen(false)}
        title="Filter activity"
      >
        <ScrollView style={{ maxHeight: 460 }}>
          <View style={{ gap: spacing.md, paddingBottom: spacing.md }}>
            <View style={{ gap: spacing.xs }}>
              <Text style={[styles.sheetLabel, { color: colors.textMuted, fontFamily: fonts.bold }]}>
                DATE RANGE
              </Text>
              <View style={styles.chipWrap}>
                {(
                  [
                    { key: 'all', label: 'All time' },
                    { key: 'this_month', label: 'This month' },
                    { key: 'last_month', label: 'Last month' },
                    { key: 'last_7_days', label: 'Last 7 days' },
                    { key: 'custom', label: 'Custom' },
                  ] as const
                ).map((p) => (
                  <Chip
                    key={p.key}
                    label={p.label}
                    selected={!monthKeyFilter && datePreset === p.key}
                    onPress={() => {
                      setMonthKeyFilter(null);
                      setDatePreset(p.key);
                    }}
                  />
                ))}
              </View>
              {datePreset === 'custom' ? (
                <View style={styles.twoCol}>
                  <View style={{ flex: 1 }}>
                    <Input
                      label="From (YYYY-MM-DD)"
                      placeholder="2026-12-01"
                      value={dateFrom}
                      onChangeText={setDateFrom}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Input
                      label="To (YYYY-MM-DD)"
                      placeholder="2026-12-31"
                      value={dateTo}
                      onChangeText={setDateTo}
                    />
                  </View>
                </View>
              ) : null}
            </View>

            {memberIdFilter ? (
              <View style={{ gap: spacing.xs }}>
                <Text style={[styles.sheetLabel, { color: colors.textMuted, fontFamily: fonts.bold }]}>
                  MEMBER MATCH BY
                </Text>
                <View style={styles.chipWrap}>
                  <Chip
                    label="Paid by"
                    selected={memberMatchMode === 'paid_by'}
                    onPress={() => setMemberMatchMode('paid_by')}
                  />
                  <Chip
                    label="Has a share"
                    selected={memberMatchMode === 'has_share'}
                    onPress={() => setMemberMatchMode('has_share')}
                  />
                </View>
              </View>
            ) : null}

            <View style={{ gap: spacing.xs }}>
              <Text style={[styles.sheetLabel, { color: colors.textMuted, fontFamily: fonts.bold }]}>
                CATEGORY
              </Text>
              <View style={styles.chipWrap}>
                <Chip
                  label="All"
                  selected={!categoryId}
                  onPress={() => setCategoryId(null)}
                />
                {categories.map((c) => (
                  <Chip
                    key={c.id}
                    label={c.name}
                    selected={categoryId === c.id}
                    onPress={() => setCategoryId(categoryId === c.id ? null : c.id)}
                  />
                ))}
              </View>
            </View>

            <View style={{ gap: spacing.xs }}>
              <Text style={[styles.sheetLabel, { color: colors.textMuted, fontFamily: fonts.bold }]}>
                PAYMENT METHOD
              </Text>
              <View style={styles.chipWrap}>
                <Chip
                  label="All"
                  selected={!paymentMethodFilter}
                  onPress={() => setPaymentMethodFilter(null)}
                />
                {PAYMENT_METHODS.map((pm) => (
                  <Chip
                    key={pm}
                    label={pm}
                    selected={paymentMethodFilter === pm}
                    onPress={() => setPaymentMethodFilter(paymentMethodFilter === pm ? null : pm)}
                  />
                ))}
              </View>
            </View>

            <View style={styles.twoCol}>
              <View style={{ flex: 1 }}>
                <Input
                  label="Min ₹"
                  keyboardType="decimal-pad"
                  placeholder="0"
                  value={minAmountText}
                  onChangeText={setMinAmountText}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Input
                  label="Max ₹"
                  keyboardType="decimal-pad"
                  placeholder="50000"
                  value={maxAmountText}
                  onChangeText={setMaxAmountText}
                />
              </View>
            </View>

            <View style={styles.chipWrap}>
              <Chip
                label="Split expenses only"
                selected={splitOnly}
                onPress={() => setSplitOnly((v) => !v)}
              />
            </View>

            <View style={styles.twoCol}>
              <Button
                label="Reset"
                variant="surface"
                onPress={() => {
                  clearAllFilters();
                  setFilterSheetOpen(false);
                }}
                style={{ flex: 1 }}
              />
              <Button
                label="Apply"
                variant="primary"
                onPress={() => setFilterSheetOpen(false)}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        </ScrollView>
      </BottomSheet>

      <CategoryCreatorSheet
        visible={catSheetOpen}
        onClose={() => setCatSheetOpen(false)}
        onCreate={async (nameVal, iconVal, colorVal) => {
          const res = await createCustomCategory(nameVal, iconVal, colorVal);
          if (!res.error) setToast({ message: `Added "${nameVal}"`, tone: 'green' });
          return res;
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  title: { fontSize: 28, lineHeight: 34, letterSpacing: -0.6 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  filterBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  filterBtnText: { fontSize: 13 },
  bannerText: { fontSize: 13 },
  segmentWrap: { flexDirection: 'row', gap: 4 },
  segmentBtn: { flex: 1, paddingVertical: 8, alignItems: 'center', justifyContent: 'center' },
  segmentText: { fontSize: 13 },
  memberStrip: { gap: 8, paddingVertical: 2 },
  memberChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
  },
  memberAvatar: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  memberAvatarText: { fontSize: 11 },
  memberChipText: { fontSize: 13 },
  contextRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  contextChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, flex: 1 },
  clearText: { fontSize: 13 },
  fullTotalAmt: { fontSize: 34, lineHeight: 40, letterSpacing: -0.6 },
  totalLabel: { fontSize: 11, letterSpacing: 0.5 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  mapToggle: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  txCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 12,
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
  txTitle: { fontSize: 15 },
  txSub: { fontSize: 12, marginTop: 2 },
  sheetLabel: { fontSize: 11, letterSpacing: 0.6 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  twoCol: { flexDirection: 'row', gap: 10 },
});
