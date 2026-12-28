import React, { useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { GitMerge, ListOrdered, Lock, Plus, X } from 'lucide-react-native';
import { useAuth } from '../../src/auth/AuthProvider';
import { useBudgets } from '../../src/budgets/BudgetsProvider';
import { computeBudgetDashboard, getIstMonthKey } from '../../src/budgets/calculations';
import {
  Amount,
  BottomSheet,
  Button,
  Card,
  Chip,
  EmptyState,
  Input,
  Toast,
  Treemap,
} from '../../src/components';
import { useExpenses } from '../../src/expenses/ExpensesProvider';
import {
  ActivityTypeFilter,
  calculateTotalsPaise,
  filterTransactions,
  getTransactionPresentation,
  isMaskedPrivateEntry,
} from '../../src/expenses/history';
import { formatIstDateTime } from '../../src/expenses/money';
import { useTheme } from '../../src/theme/ThemeProvider';

export default function ActivityTabScreen() {
  const params = useLocalSearchParams<{
    categoryId?: string;
    monthKey?: string;
    memberId?: string;
    budgetDrilldown?: string;
  }>();
  const router = useRouter();
  const { theme } = useTheme();
  const { colors, fonts, spacing } = theme;
  const { user } = useAuth();
  const { expenses, categories, loading, loadError, refreshExpenses, mergeTransactions, createCustomCategory } =
    useExpenses();

  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<ActivityTypeFilter>('all');
  const [showSpendMap, setShowSpendMap] = useState(false);
  const [categoryId, setCategoryId] = useState<string | null>(params.categoryId ?? null);
  const [monthKeyFilter, setMonthKeyFilter] = useState<string | null>(params.monthKey ?? null);
  const [memberIdFilter, setMemberIdFilter] = useState<string | null>(
    params.memberId ? params.memberId : null
  );
  const [budgetDrilldown, setBudgetDrilldown] = useState<boolean>(params.budgetDrilldown === '1');
  const paramSignature = `${params.categoryId ?? ''}|${params.monthKey ?? ''}|${params.memberId ?? ''}|${params.budgetDrilldown ?? ''}`;
  const [lastParamSig, setLastParamSig] = useState<string>(paramSignature);

  if (paramSignature !== lastParamSig) {
    setLastParamSig(paramSignature);
    setShowSpendMap(false);
    setCategoryId(params.categoryId ?? null);
    setMonthKeyFilter(params.monthKey ?? null);
    setMemberIdFilter(params.memberId ? params.memberId : null);
    setBudgetDrilldown(params.budgetDrilldown === '1');
  }
  const [privateOnly, setPrivateOnly] = useState(false);
  const { budgets } = useBudgets();

  const [mergeMode, setMergeMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [merging, setMerging] = useState(false);

  const [catSheetOpen, setCatSheetOpen] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [savingCat, setSavingCat] = useState(false);
  const [toast, setToast] = useState<{ message: string; tone: 'green' | 'red' | 'yellow' } | null>(
    null
  );

  const filtered = useMemo(
    () =>
      filterTransactions(
        expenses,
        {
          query,
          typeFilter,
          categoryId,
          privateOnly,
          monthKey: monthKeyFilter,
          memberId: memberIdFilter,
          budgetDrilldown,
        },
        user?.id ?? null
      ),
    [expenses, query, typeFilter, categoryId, privateOnly, monthKeyFilter, memberIdFilter, budgetDrilldown, user?.id]
  );

  const { netExpensePaise, incomePaise } = useMemo(
    () => calculateTotalsPaise(filtered),
    [filtered]
  );

  const treemapBlocks = useMemo(
    () =>
      computeBudgetDashboard({
        transactions: expenses,
        budgets,
        categories,
        monthKey: getIstMonthKey(),
        scope: 'family',
        currentUserId: user?.id ?? null,
      }).treemap,
    [expenses, budgets, categories, user?.id]
  );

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

  const handleCreateCategory = async () => {
    if (!newCategoryName.trim()) {
      setToast({ message: 'Enter a category name', tone: 'red' });
      return;
    }
    setSavingCat(true);
    try {
      const res = await createCustomCategory(newCategoryName);
      if (res.error) {
        setToast({ message: res.error, tone: 'red' });
      } else {
        setNewCategoryName('');
        setCatSheetOpen(false);
        setToast({ message: 'Custom category added', tone: 'green' });
      }
    } finally {
      setSavingCat(false);
    }
  };

  const listHeader = (
    <View style={{ gap: spacing.md }}>
      <View style={styles.headerRow}>
          <Text style={[styles.title, { color: colors.text, fontFamily: fonts.bold }]}>
            Activity
          </Text>
          <View style={styles.headerActions}>
            <Button
              label={mergeMode ? 'Cancel merge' : 'Merge'}
              variant={mergeMode ? 'red' : 'surface'}
              icon={
                <GitMerge
                  size={18}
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
            <View style={styles.rowBetween}>
              <Text style={[styles.mergeText, { color: colors.onAccent, fontFamily: fonts.medium, flex: 1 }]}>
                {loadError}
              </Text>
              <Button label="Retry" variant="surface" onPress={() => void refreshExpenses()} />
            </View>
          </Card>
        ) : null}

        {toast ? (
          <Toast
            visible
            message={toast.message}
            tone={toast.tone}
            onDismiss={() => setToast(null)}
          />
        ) : null}

        <Input
          placeholder="Search notes, categories, amounts..."
          value={query}
          onChangeText={setQuery}
          testID="activity-search-input"
          rightElement={
            query.length > 0 ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Clear search"
                onPress={() => setQuery('')}
              >
                <X size={18} color={colors.textMuted} strokeWidth={2} />
              </Pressable>
            ) : undefined
          }
        />

        <View style={styles.wrapRow}>
          {(['all', 'expense', 'income'] as const).map((t) => (
            <Chip
              key={t}
              label={t === 'all' ? 'All' : t === 'expense' ? 'Expenses' : 'Income'}
              tone="yellow"
              selected={!showSpendMap && typeFilter === t}
              onPress={() => {
                setShowSpendMap(false);
                setTypeFilter(t);
              }}
            />
          ))}
          <Chip
            label="Spend map"
            tone="green"
            selected={showSpendMap}
            onPress={() => setShowSpendMap(true)}
          />
          <Chip
            label="Private"
            tone="pink"
            selected={privateOnly}
            icon={
              <Lock
                size={15}
                color={privateOnly ? colors.onAccent : colors.text}
                strokeWidth={2.5}
              />
            }
            onPress={() => {
              setShowSpendMap(false);
              setPrivateOnly((p) => !p);
            }}
          />
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View style={styles.catRow}>
            <Chip
              label="All categories"
              tone="blue"
              selected={categoryId === null}
              onPress={() => setCategoryId(null)}
            />
            {categories.map((cat) => (
              <Chip
                key={cat.id}
                label={cat.name}
                tone="blue"
                selected={categoryId === cat.id}
                onPress={() => setCategoryId(categoryId === cat.id ? null : cat.id)}
              />
            ))}
            <Chip
              label="+ Category"
              tone="green"
              selected
              icon={<Plus size={15} color={colors.onAccent} strokeWidth={2.5} />}
              onPress={() => setCatSheetOpen(true)}
            />
          </View>
        </ScrollView>

        {monthKeyFilter || memberIdFilter || budgetDrilldown ? (
          <View style={styles.wrapRow}>
            {monthKeyFilter ? (
              <Chip
                label={`Month: ${monthKeyFilter} ×`}
                tone="yellow"
                selected
                onPress={() => setMonthKeyFilter(null)}
              />
            ) : null}
            {memberIdFilter ? (
              <Chip
                label="Member scope ×"
                tone="pink"
                selected
                onPress={() => setMemberIdFilter(null)}
              />
            ) : null}
            {budgetDrilldown ? (
              <Chip
                label="Excludes private & flagged ×"
                tone="blue"
                selected
                onPress={() => setBudgetDrilldown(false)}
              />
            ) : null}
            <Chip
              label="Clear all"
              tone="red"
              onPress={() => {
                setCategoryId(null);
                setMonthKeyFilter(null);
                setMemberIdFilter(null);
                setBudgetDrilldown(false);
                setPrivateOnly(false);
                setTypeFilter('all');
                setQuery('');
              }}
            />
          </View>
        ) : null}

        <Card tone="surface">
          <View style={styles.rowBetween}>
            <View>
              <Text style={[styles.subText, { color: colors.textMuted, fontFamily: fonts.medium }]}>
                Filtered net spend ({filtered.length} entries)
              </Text>
              <Amount value={netExpensePaise / 100} size="lg" polarity="expense" showSign />
            </View>
            {incomePaise > 0 ? (
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={[styles.subText, { color: colors.textMuted, fontFamily: fonts.medium }]}>
                  Income
                </Text>
                <Amount value={incomePaise / 100} size="md" polarity="income" showSign />
              </View>
            ) : null}
          </View>
        </Card>

        {mergeMode ? (() => {
          const keepTx = selectedIds[0] ? expenses.find((e) => e.id === selectedIds[0]) : null;
          const mergeTx = selectedIds[1] ? expenses.find((e) => e.id === selectedIds[1]) : null;
          return (
            <Card tone="blue">
              <View style={{ gap: spacing.sm }}>
                <Text style={[styles.mergeText, { color: colors.onAccent, fontFamily: fonts.bold }]}>
                  Duplicate consolidation ({selectedIds.length}/2 selected) — kept entry retains its amount.
                </Text>
                {keepTx ? (
                  <Text style={[styles.subText, { color: colors.onAccent, fontFamily: fonts.medium }]}>
                    Keep: ₹{keepTx.amount} · {keepTx.category_name ?? 'Other'} ({formatIstDateTime(keepTx.occurred_at)})
                  </Text>
                ) : null}
                {mergeTx ? (
                  <Text style={[styles.subText, { color: colors.onAccent, fontFamily: fonts.medium }]}>
                    Consolidate duplicate: ₹{mergeTx.amount} · {mergeTx.category_name ?? 'Other'} ({formatIstDateTime(mergeTx.occurred_at)})
                  </Text>
                ) : null}
                {selectedIds.length === 2 ? (
                  <Button
                    label="Confirm duplicate merge"
                    variant="primary"
                    fullWidth
                    loading={merging}
                    onPress={handleMerge}
                  />
                ) : null}
              </View>
            </Card>
          );
        })() : null}

        {showSpendMap ? (
          treemapBlocks.length === 0 ? (
            <EmptyState
              icon={<ListOrdered size={24} color={colors.onAccent} strokeWidth={2.5} />}
              title="No spend this month"
              description="Add expenses to see your category spend map."
            />
          ) : (
            <View style={{ gap: spacing.sm }}>
              <Text style={[styles.subText, { color: colors.textMuted, fontFamily: fonts.medium }]}>
                This month&apos;s spend treemap · Tap a block to open its entries
              </Text>
              <Treemap
                blocks={treemapBlocks}
                onSelectBlock={(block) => {
                  setShowSpendMap(false);
                  setTypeFilter('expense');
                  if (block.isPrivateGroup) {
                    setCategoryId(null);
                    setPrivateOnly(true);
                  } else {
                    setPrivateOnly(false);
                    setCategoryId(block.categoryId);
                  }
                }}
              />
            </View>
          )
        ) : null}
    </View>
  );

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top']}>
      <FlatList
        data={showSpendMap ? [] : filtered}
        keyExtractor={(item) => item.id}
        keyboardShouldPersistTaps="handled"
        initialNumToRender={15}
        maxToRenderPerBatch={15}
        windowSize={7}
        removeClippedSubviews
        refreshControl={
          <RefreshControl refreshing={loading} onRefresh={() => void refreshExpenses()} />
        }
        contentContainerStyle={[
          styles.scroll,
          { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xxl },
        ]}
        ListHeaderComponent={listHeader}
        ListEmptyComponent={
          showSpendMap ? undefined : (
            <EmptyState
              icon={<ListOrdered size={24} color={colors.onAccent} strokeWidth={2.5} />}
              title="No matching entries"
              description="Try clearing your search or filters, or tap + to add an expense."
              actionLabel="Add expense"
              onAction={() => router.push('/expense/add')}
            />
          )
        }
        renderItem={({ item, index }) => {
          const masked = isMaskedPrivateEntry(item, user?.id ?? null);
          const isSelected = selectedIds.includes(item.id);
          return (
            <Pressable
              onPress={() => {
                if (mergeMode) {
                  toggleMergeSelect(item.id, item.user_id);
                } else {
                  router.push({ pathname: '/expense/[id]', params: { id: item.id } });
                }
              }}
              style={[
                styles.timelineRow,
                {
                  backgroundColor: isSelected ? colors.yellow : colors.surface,
                  borderTopWidth: index === 0 ? 1 : 0,
                  borderBottomWidth: 1,
                  borderColor: colors.border,
                  paddingHorizontal: spacing.lg,
                  paddingVertical: spacing.md,
                },
              ]}
            >
              <View style={styles.rowBetween}>
                <View style={{ flex: 1 }}>
                  <View style={styles.titleRow}>
                    <Text
                      numberOfLines={1}
                      style={[
                        styles.catText,
                        {
                          color: isSelected ? '#171717' : colors.text,
                          fontFamily: fonts.bold,
                        },
                      ]}
                    >
                      {masked
                        ? 'Private expense'
                        : !masked && item.note
                          ? item.note
                          : (item.category_name ?? 'Uncategorised')}
                    </Text>
                    {item.is_private ? (
                      <Lock
                        size={14}
                        color={isSelected ? '#171717' : colors.textMuted}
                        strokeWidth={2}
                      />
                    ) : null}
                  </View>
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.subText,
                      {
                        color: isSelected ? '#171717' : colors.textMuted,
                        fontFamily: fonts.regular,
                      },
                    ]}
                  >
                    {masked ? item.owner_name : `${item.category_name ?? 'Other'} · ${item.owner_name}`} · {formatIstDateTime(item.occurred_at)}
                    {!masked && item.payment_method ? ` · ${item.payment_method}` : ''}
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
                      onAccentBackground={false}
                    />
                  );
                })()}
              </View>
            </Pressable>
          );
        }}
      />

      <BottomSheet
        visible={catSheetOpen}
        title="Add custom category"
        onClose={() => setCatSheetOpen(false)}
      >
        <View style={{ gap: spacing.md }}>
          <Input
            label="Category name"
            placeholder="e.g. Pets, Gym, Gifts"
            value={newCategoryName}
            onChangeText={setNewCategoryName}
          />
          <Button
            label="Create category"
            variant="primary"
            fullWidth
            loading={savingCat}
            onPress={handleCreateCategory}
          />
        </View>
      </BottomSheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { flexGrow: 1 },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontSize: 28 },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  catRow: { flexDirection: 'row', gap: 8, paddingVertical: 2 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  catText: { fontSize: 16 },
  subText: { fontSize: 13, marginTop: 2 },
  noteText: { fontSize: 13, marginTop: 2 },
  mergeText: { fontSize: 14 },
  timelineRow: {},
});
