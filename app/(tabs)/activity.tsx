import React from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { ListOrdered, Lock } from 'lucide-react-native';
import { Amount, Card, EmptyState } from '../../src/components';
import { useExpenses } from '../../src/expenses/ExpensesProvider';
import { formatIstDateTime } from '../../src/expenses/money';
import { useTheme } from '../../src/theme/ThemeProvider';

export default function ActivityTabScreen() {
  const router = useRouter();
  const { theme } = useTheme();
  const { colors, fonts, spacing } = theme;
  const { expenses, loading, refreshExpenses } = useExpenses();

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top']}>
      <ScrollView
        refreshControl={
          <RefreshControl refreshing={loading} onRefresh={() => void refreshExpenses()} />
        }
        contentContainerStyle={[
          styles.scroll,
          { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xxl },
        ]}
      >
        <Text style={[styles.title, { color: colors.text, fontFamily: fonts.bold }]}>
          Activity
        </Text>

        {expenses.length === 0 ? (
          <EmptyState
            icon={<ListOrdered size={24} color={colors.onAccent} strokeWidth={2.5} />}
            title="No expenses yet"
            description="Tap the + button below and choose Cash to add your first expense."
            actionLabel="Add expense"
            onAction={() => router.push('/expense/add')}
          />
        ) : (
          expenses.map((item) => {
            const masked = item.is_private && item.category_name === null;
            return (
              <Pressable
                key={item.id}
                onPress={() =>
                  router.push({ pathname: '/expense/[id]', params: { id: item.id } })
                }
              >
                <Card tone="surface">
                  <View style={styles.row}>
                    <View style={{ flex: 1 }}>
                      <View style={styles.titleRow}>
                        <Text style={[styles.catText, { color: colors.text, fontFamily: fonts.bold }]}>
                          {masked ? 'Private expense' : (item.category_name ?? 'Uncategorised')}
                        </Text>
                        {item.is_private ? (
                          <Lock size={14} color={colors.textMuted} strokeWidth={2.5} />
                        ) : null}
                      </View>
                      <Text
                        style={[
                          styles.subText,
                          { color: colors.textMuted, fontFamily: fonts.regular },
                        ]}
                      >
                        {item.owner_name} · {formatIstDateTime(item.occurred_at)}
                        {!masked && item.payment_method ? ` · ${item.payment_method}` : ''}
                      </Text>
                      {!masked && item.note ? (
                        <Text
                          numberOfLines={1}
                          style={[
                            styles.noteText,
                            { color: colors.textMuted, fontFamily: fonts.medium },
                          ]}
                        >
                          {item.note}
                        </Text>
                      ) : null}
                    </View>
                    <Amount value={item.amount} size="md" polarity="expense" showSign />
                  </View>
                </Card>
              </Pressable>
            );
          })
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { flexGrow: 1 },
  title: { fontSize: 28, marginBottom: 4 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  catText: { fontSize: 16 },
  subText: { fontSize: 13, marginTop: 2 },
  noteText: { fontSize: 13, marginTop: 2 },
});
