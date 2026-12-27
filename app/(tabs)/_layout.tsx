import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Tabs, usePathname, useRouter } from 'expo-router';
import {
  CaptureAction,
  QuickCaptureSheet,
  TabBar,
  TabKey,
  Toast,
} from '../../src/components';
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
  const [sheetOpen, setSheetOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const activeTab = pathToTab(pathname);

  const handleSelectTab = (tab: TabKey) => {
    if (tab === 'index') {
      router.replace('/');
    } else {
      router.replace(`/${tab}`);
    }
  };

  const handleSelectCapture = (_action: CaptureAction, label: string) => {
    setSheetOpen(false);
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
          />
        )}
      >
        <Tabs.Screen name="index" options={{ title: 'Home' }} />
        <Tabs.Screen name="activity" options={{ title: 'Activity' }} />
        <Tabs.Screen name="budget" options={{ title: 'Budget' }} />
        <Tabs.Screen name="family" options={{ title: 'Family' }} />
      </Tabs>

      {toastMessage ? (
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
