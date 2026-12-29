import React, { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ArrowLeft, ChevronRight } from 'lucide-react-native';
import { useAuth } from '../../../src/auth/AuthProvider';
import { getIstMonthKey } from '../../../src/budgets/calculations';
import { Amount, Card, CategoryIconBadge, EmptyState, FloatingAIButton } from '../../../src/components';
import { useExpenses } from '../../../src/expenses/ExpensesProvider';
import {
  calculateAmountPaidPaise,
  formatIndianCurrency,
  getCategorySpending,
  getMemberAllocatedShare,
} from '../../../src/expenses/financialEngine';
import { getIstDateKey } from '../../../src/expenses/history';
import { useFamily } from '../../../src/family/FamilyProvider';
import { useTheme } from '../../../src/theme/ThemeProvider';

export default function MemberDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { theme } = useTheme();
  const { colors, fonts, spacing } = theme;
  const { user } = useAuth();
  const { members } = useFamily();
  const { expenses, sharesByTxId } = useExpenses();

  const member = members.find((m) => m.user_id === id);
  const monthKey = getIstMonthKey();

  const stats = useMemo(() => {
    if (!member) return null;
    const paidPaise = calculateAmountPaidPaise(expenses, member.user_id, monthKey);
    const sharePaise = getMemberAllocatedShare(expenses, sharesByTxId, member.user_id, monthKey);
    const eligibleTxs = expenses.filter((t) => {
      if (t.deleted_at || t.is_demo || t.status === 'flagged') return false;
      if (t.type !== 'expense') return false;
      if (t.is_private && t.user_id !== user?.id) return false;
      if (!getIstDateKey(t.occurred_at).startsWith(monthKey)) return false;
      const payer = t.paid_by ?? t.user_id;
      const shares = sharesByTxId.get(t.id) ?? [];
      return payer === member.user_id || shares.some((s) => s.userId === member.user_id);
    });
    const sharedCount = eligibleTxs.filter(
      (t) => t.split_method && t.split_method !== 'none'
    ).length;
    const cats = getCategorySpending(eligibleTxs, sharesByTxId, 'personal', member.user_id);
    return {
      paidPaise,
      sharePaise,
      count: eligibleTxs.length,
      sharedCount,
      topCategory: cats[0]?.categoryName ?? '—',
      recent: eligibleTxs.slice(0, 8),
    };
  }, [member, expenses, sharesByTxId, monthKey, user?.id]);

  if (!member || !stats) {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
        <View style={{ padding: spacing.lg }}>
          <EmptyState
            title="Member not found"
            description="This member may have left the family."
            actionLabel="Back"
            onAction={() => router.back()}
          />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
      <View style={[styles.topBar, { paddingHorizontal: spacing.lg, paddingVertical: spacing.sm }]}>
        <Pressable onPress={() => router.back()} style={styles.backBtn}>
          <ArrowLeft size={20} color={colors.primary} />
          <Text style={[styles.backText, { color: colors.primary, fontFamily: fonts.bold }]}>
            Family
          </Text>
        </Pressable>
        <Text style={[styles.title, { color: colors.text, fontFamily: fonts.bold }]}>
          {member.profile_name}
        </Text>
        <View style={{ width: 64 }} />
      </View>

      <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.lg, paddingBottom: 40 }}>
        <Card tone="wallet">
          <View style={{ gap: 8 }}>
            <Text style={{ color: 'rgba(255,255,255,0.85)', fontFamily: fonts.semibold, fontSize: 13 }}>
              {member.role.replace('_', ' ')} {member.relation ? `· ${member.relation}` : ''} · {monthKey}
            </Text>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 }}>
              <View>
                <Text style={{ color: 'rgba(255,255,255,0.75)', fontSize: 12, fontFamily: fonts.medium }}>
                  Paid for family
                </Text>
                <Text style={{ color: '#FFFFFF', fontSize: 24, fontFamily: fonts.bold }}>
                  {formatIndianCurrency(stats.paidPaise)}
                </Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={{ color: 'rgba(255,255,255,0.75)', fontSize: 12, fontFamily: fonts.medium }}>
                  Allocated share
                </Text>
                <Text style={{ color: '#FFFFFF', fontSize: 24, fontFamily: fonts.bold }}>
                  {formatIndianCurrency(stats.sharePaise)}
                </Text>
              </View>
            </View>
          </View>
        </Card>

        <Card tone="surface">
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <View style={{ gap: 2 }}>
              <Text style={{ color: colors.textMuted, fontSize: 12, fontFamily: fonts.medium }}>
                Expenses
              </Text>
              <Text style={{ color: colors.text, fontSize: 17, fontFamily: fonts.bold }}>
                {stats.count} ({stats.sharedCount} split)
              </Text>
            </View>
            <View style={{ alignItems: 'flex-end', gap: 2 }}>
              <Text style={{ color: colors.textMuted, fontSize: 12, fontFamily: fonts.medium }}>
                Top category
              </Text>
              <Text style={{ color: colors.primary, fontSize: 17, fontFamily: fonts.bold }}>
                {stats.topCategory}
              </Text>
            </View>
          </View>
        </Card>

        <View style={{ gap: spacing.sm }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={{ color: colors.text, fontSize: 17, fontFamily: fonts.bold }}>
              Recent activity
            </Text>
            <Pressable
              onPress={() =>
                router.push({ pathname: '/(tabs)/activity', params: { memberId: member.user_id } })
              }
            >
              <Text style={{ color: colors.primary, fontSize: 14, fontFamily: fonts.bold }}>
                View all
              </Text>
            </Pressable>
          </View>

          <Card tone="surface" padded={false}>
            {stats.recent.length === 0 ? (
              <Text style={{ color: colors.textMuted, padding: 16, fontFamily: fonts.medium }}>
                No expenses this month.
              </Text>
            ) : (
              stats.recent.map((tx, idx) => (
                <Pressable
                  key={tx.id}
                  onPress={() => router.push({ pathname: '/expense/[id]', params: { id: tx.id } })}
                  style={[
                    styles.txRow,
                    idx > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
                  ]}
                >
                  <CategoryIconBadge categoryName={tx.category_name} size={32} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: colors.text, fontSize: 15, fontFamily: fonts.semibold }} numberOfLines={1}>
                      {tx.note?.trim() || tx.category_name || 'Expense'}
                    </Text>
                    <Text style={{ color: colors.textMuted, fontSize: 12, fontFamily: fonts.medium }}>
                      {getIstDateKey(tx.occurred_at)}
                    </Text>
                  </View>
                  <Amount value={Number(tx.amount)} size="md" />
                  <ChevronRight size={16} color={colors.textMuted} />
                </Pressable>
              ))
            )}
          </Card>
        </View>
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
  title: { fontSize: 17 },
  txRow: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12 },
});
