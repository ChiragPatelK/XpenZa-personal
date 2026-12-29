import React from 'react';
import { Platform, Pressable, StyleSheet, Text, Vibration, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Home,
  ListOrdered,
  PiggyBank,
  Plus,
  Users,
} from 'lucide-react-native';
import { useTheme } from '../theme/ThemeProvider';

export type TabKey = 'index' | 'activity' | 'budget' | 'family';

export interface TabBarProps {
  activeTab: TabKey;
  onSelectTab: (tab: TabKey) => void;
  onPressAdd: () => void;
  onLongPressAdd?: () => void;
}

const LEFT_TABS: { key: TabKey; label: string }[] = [
  { key: 'index', label: 'Home' },
  { key: 'activity', label: 'Activity' },
];

const RIGHT_TABS: { key: TabKey; label: string }[] = [
  { key: 'budget', label: 'Budget' },
  { key: 'family', label: 'Family' },
];

function triggerSelectionHaptic() {
  if (Platform.OS === 'web') return;
  try {
    Vibration.vibrate(10);
  } catch {
    // ignore
  }
}

export function TabBar({ activeTab, onSelectTab, onPressAdd, onLongPressAdd }: TabBarProps) {
  const insets = useSafeAreaInsets();
  const { theme } = useTheme();
  const { colors, fonts, mode } = theme;
  const isDark = mode === 'dark';

  const renderIcon = (key: TabKey, color: string) => {
    switch (key) {
      case 'index':
        return <Home size={20} color={color} strokeWidth={2.2} />;
      case 'activity':
        return <ListOrdered size={20} color={color} strokeWidth={2.2} />;
      case 'budget':
        return <PiggyBank size={20} color={color} strokeWidth={2.2} />;
      case 'family':
        return <Users size={20} color={color} strokeWidth={2.2} />;
    }
  };

  const renderTab = (tab: { key: TabKey; label: string }) => {
    const focused = activeTab === tab.key;
    const textColor = focused ? colors.primary : colors.textMuted;

    return (
      <Pressable
        key={tab.key}
        testID={`tab-${tab.key}`}
        accessibilityRole="tab"
        accessibilityState={{ selected: focused }}
        accessibilityLabel={tab.label}
        onPress={() => {
          triggerSelectionHaptic();
          onSelectTab(tab.key);
        }}
        style={[
          styles.tabItem,
          focused && {
            backgroundColor: isDark ? colors.surfaceAlt : colors.softPrimary,
            borderRadius: 26,
          },
        ]}
      >
        {renderIcon(tab.key, textColor)}
        <Text
          numberOfLines={1}
          style={[
            styles.tabLabel,
            {
              color: textColor,
              fontFamily: focused ? fonts.bold : fonts.medium,
            },
          ]}
        >
          {tab.label}
        </Text>
      </Pressable>
    );
  };

  return (
    <View
      pointerEvents="box-none"
      style={[
        styles.wrapper,
        {
          bottom: Math.max(insets.bottom, 10) + 6,
        },
      ]}
    >
      <View
        style={[
          styles.capsule,
          {
            backgroundColor: isDark ? '#191B20' : colors.surface,
            borderColor: isDark ? '#2E323A' : colors.border,
            shadowColor: '#000000',
          },
        ]}
      >
        {LEFT_TABS.map(renderTab)}

        <Pressable
          testID="tab-add-button"
          accessibilityRole="button"
          accessibilityLabel="Add expense"
          onPress={() => {
            triggerSelectionHaptic();
            onPressAdd();
          }}
          onLongPress={
            onLongPressAdd
              ? () => {
                  triggerSelectionHaptic();
                  onLongPressAdd();
                }
              : undefined
          }
          style={({ pressed }) => [
            styles.addButton,
            {
              backgroundColor: colors.primary,
              opacity: pressed ? 0.88 : 1,
            },
          ]}
        >
          <Plus size={22} color="#FFFFFF" strokeWidth={2.75} />
        </Pressable>

        {RIGHT_TABS.map(renderTab)}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: 16,
    right: 16,
    alignItems: 'center',
  },
  capsule: {
    width: '100%',
    height: 64,
    borderRadius: 32,
    borderWidth: 1,
    paddingHorizontal: 6,
    paddingVertical: 5,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 2,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.16,
    shadowRadius: 16,
    elevation: 10,
  },
  tabItem: {
    flex: 1,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    paddingHorizontal: 4,
  },
  tabLabel: {
    fontSize: 11,
    lineHeight: 13,
  },
  addButton: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
    marginHorizontal: 4,
  },
});
