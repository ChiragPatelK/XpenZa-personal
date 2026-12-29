import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Tabs, useFocusEffect, usePathname, useRouter } from 'expo-router';
import { useAuth } from '../../src/auth/AuthProvider';
import { useBudgets } from '../../src/budgets/BudgetsProvider';
import {
  AskAISheet,
  CaptureAction,
  FloatingAIButton,
  QuickCaptureSheet,
  TabBar,
  TabKey,
  Toast,
} from '../../src/components';
import { useExpenses } from '../../src/expenses/ExpensesProvider';
import { useFamily } from '../../src/family/FamilyProvider';
import {
  registerAiContextSnapshot,
  setAiReturnToSheet,
  setAiSheetOpen,
  useAiChatStore,
} from '../../src/insights/aiChatStore';
import { useTheme } from '../../src/theme/ThemeProvider';

function pathToTab(pathname: string): TabKey {
  if (pathname.includes('/activity')) return 'activity';
  if (pathname.includes('/budget')) return 'budget';
  if (pathname.includes('/family')) return 'family';
  return 'index';
}

export default function TabsLayout() {
  const router = useRouter();
  const pathname = usePathname();
  const { theme } = useTheme();
  const { user } = useAuth();
  const { family, members, myRole } = useFamily();
  const {
    expenses,
    sharesByTxId,
    categories,
    lastDeleted,
    undoLastDelete,
    clearLastDeleted,
  } = useExpenses();
  const { budgets } = useBudgets();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const { returnToSheetOnClose, sheetOpen: aiSheetOpen } = useAiChatStore();

  useEffect(() => {
    if (user?.id && family?.id) {
      registerAiContextSnapshot({
        userId: user.id,
        familyId: family.id,
        expenses,
        sharesByTxId,
        categories,
        members: members.map((m) => ({ user_id: m.user_id, profile_name: m.profile_name })),
        budgets,
        reminders: [],
        isHead: myRole === 'primary_head' || myRole === 'co_head',
      });
    } else {
      registerAiContextSnapshot(null);
    }
  }, [user?.id, family?.id, expenses, sharesByTxId, categories, members, budgets, myRole]);

  useFocusEffect(
    useCallback(() => {
      if (returnToSheetOnClose) {
        setAiReturnToSheet(false);
        setAiSheetOpen(true);
      }
    }, [returnToSheetOnClose])
  );

  const activeTab = pathToTab(pathname);

  const handleSelectTab = (tab: TabKey) => {
    if (tab === 'index') {
      router.replace('/');
    } else {
      router.replace(`/${tab}`);
    }
  };

  const handleSelectCapture = (action: CaptureAction, label: string) => {
    setSheetOpen(false);
    if (action === 'cash') {
      router.push('/expense/add');
      return;
    }
    if (action === 'split') {
      router.push('/expense/add?mode=split');
      return;
    }
    if (action === 'private') {
      router.push('/expense/add?mode=private');
      return;
    }
    if (action === 'text') {
      router.push('/expense/text');
      return;
    }
    if (action === 'bill') {
      router.push('/expense/bill');
      return;
    }
    if (action === 'screenshot') {
      router.push('/expense/screenshot');
      return;
    }
    if (action === 'sms') {
      router.push('/expense/sms');
      return;
    }
    if (action === 'statement') {
      router.push('/expense/statement');
      return;
    }
    setToastMessage(`${label} opens in its capture phase.`);
  };

  return (
    <View style={[styles.root, { backgroundColor: theme.colors.background }]}>
      <Tabs
        screenOptions={{ headerShown: false }}
        tabBar={() => (
          <TabBar
            activeTab={activeTab}
            onSelectTab={handleSelectTab}
            onPressAdd={() => setSheetOpen(true)}
            onLongPressAdd={() => router.push('/expense/add')}
          />
        )}
      >
        <Tabs.Screen name="index" options={{ title: 'Home' }} />
        <Tabs.Screen name="activity" options={{ title: 'Activity' }} />
        <Tabs.Screen name="budget" options={{ title: 'Budget' }} />
        <Tabs.Screen name="family" options={{ title: 'Family' }} />
      </Tabs>

      <FloatingAIButton onPress={() => setAiSheetOpen(true)} />

      <AskAISheet
        visible={aiSheetOpen}
        activeTab={activeTab}
        onClose={() => setAiSheetOpen(false)}
        onExpand={() => {
          setAiReturnToSheet(true);
          setAiSheetOpen(false);
          router.push('/ask-ai');
        }}
        onNavigate={(p, prms) => router.push({ pathname: p as never, params: prms })}
      />

      {lastDeleted ? (
        <View style={styles.toastOverlay}>
          <Toast
            visible
            tone="green"
            message={`Deleted ₹${lastDeleted.amount}`}
            actionLabel="Undo"
            onAction={() => void undoLastDelete()}
            onDismiss={clearLastDeleted}
          />
        </View>
      ) : toastMessage ? (
        <View style={styles.toastOverlay}>
          <Toast
            visible
            tone="yellow"
            message={toastMessage}
            onDismiss={() => setToastMessage(null)}
          />
        </View>
      ) : null}

      <QuickCaptureSheet
        visible={sheetOpen}
        onClose={() => setSheetOpen(false)}
        onSelectAction={handleSelectCapture}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  toastOverlay: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 92,
  },
});
