import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { ArrowLeft, CheckCheck } from 'lucide-react-native';
import { useAuth } from '../src/auth/AuthProvider';
import { Amount, Button, Card, EmptyState, Toast } from '../src/components';
import { useExpenses } from '../src/expenses/ExpensesProvider';
import { formatIstDateTime } from '../src/expenses/money';
import { useTheme } from '../src/theme/ThemeProvider';

export default function ReviewQueueScreen() {
  const router = useRouter();
  const { theme } = useTheme();
  const { colors, fonts, spacing } = theme;
  const { user } = useAuth();
  const { expenses, approveFlagged, rejectFlagged } = useExpenses();

  const [approvingAll, setApprovingAll] = useState(false);
  const [toast, setToast] = useState<{ message: string; tone: 'green' | 'red' } | null>(null);

  const flaggedOwn = useMemo(
    () => expenses.filter((e) => e.status === 'flagged' && user && e.user_id === user.id),
    [expenses, user]
  );

  const handleApproveAll = async () => {
    if (approvingAll || flaggedOwn.length === 0) return;
    setApprovingAll(true);
    let approved = 0;
    let failed = 0;
    try {
      for (const item of flaggedOwn) {
        const res = await approveFlagged(item.id);
        if (res.error) failed += 1;
        else approved += 1;
      }
      if (failed > 0) {
        setToast({ message: `Approved ${approved}, failed ${failed}`, tone: 'red' });
      } else {
        setToast({ message: `Approved all ${approved} entries`, tone: 'green' });
      }
    } finally {
      setApprovingAll(false);
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
      <View style={[styles.headerRow, { paddingHorizontal: spacing.lg, paddingVertical: spacing.sm }]}>
        <Button
          label="Back"
          variant="surface"
          icon={<ArrowLeft size={18} color={colors.text} strokeWidth={2.5} />}
          onPress={() => router.back()}
        />
        <Text style={[styles.title, { color: colors.text, fontFamily: fonts.bold }]}>
          Needs review ({flaggedOwn.length})
        </Text>
        {flaggedOwn.length > 0 ? (
          <Button
            label={approvingAll ? 'Approving…' : 'Approve all'}
            variant="green"
            loading={approvingAll}
            disabled={approvingAll}
            icon={<CheckCheck size={16} color={colors.onAccent} />}
            onPress={() => void handleApproveAll()}
          />
        ) : (
          <View style={{ width: 72 }} />
        )}
      </View>

      {toast ? (
        <View style={{ paddingHorizontal: spacing.lg }}>
          <Toast visible message={toast.message} tone={toast.tone} onDismiss={() => setToast(null)} />
        </View>
      ) : null}

      <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.sm, paddingBottom: 40 }}>
        {flaggedOwn.length === 0 ? (
          <EmptyState
            title="All caught up"
            description="No expenses waiting for your review."
            actionLabel="Back to Home"
            onAction={() => router.back()}
          />
        ) : (
          flaggedOwn.map((item) => (
            <Pressable
              key={item.id}
              onPress={() => router.push({ pathname: '/expense/[id]', params: { id: item.id } })}
            >
              <Card tone="pink">
                <View style={{ gap: spacing.sm }}>
                  <View style={styles.rowBetween}>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.itemTitle, { color: colors.onAccent, fontFamily: fonts.bold }]}>
                        {item.category_name ?? 'Uncategorised'}
                      </Text>
                      <Text style={[styles.itemSub, { color: colors.onAccent, fontFamily: fonts.medium }]}>
                        {item.note ?? 'Unclear entry'} · {formatIstDateTime(item.occurred_at)} · Tap to edit
                      </Text>
                    </View>
                    <Amount value={Number(item.amount)} size="md" onAccentBackground />
                  </View>
                  <View style={styles.flagActions}>
                    <Button
                      label="Approve"
                      variant="green"
                      disabled={approvingAll}
                      onPress={async () => {
                        const res = await approveFlagged(item.id);
                        if (res.error) setToast({ message: res.error, tone: 'red' });
                        else setToast({ message: 'Entry approved', tone: 'green' });
                      }}
                      style={{ flex: 1 }}
                    />
                    <Button
                      label="Reject"
                      variant="surface"
                      disabled={approvingAll}
                      onPress={async () => {
                        const res = await rejectFlagged(item.id);
                        if (res.error) setToast({ message: res.error, tone: 'red' });
                      }}
                      style={{ flex: 1 }}
                    />
                  </View>
                </View>
              </Card>
            </Pressable>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  title: { fontSize: 17, flex: 1, textAlign: 'center' },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  itemTitle: { fontSize: 15 },
  itemSub: { fontSize: 12, marginTop: 2 },
  flagActions: { flexDirection: 'row', gap: 8 },
});
