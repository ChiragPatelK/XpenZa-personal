import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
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
}

const LEFT_TABS: { key: TabKey; label: string }[] = [
  { key: 'index', label: 'Home' },
  { key: 'activity', label: 'Activity' },
];

const RIGHT_TABS: { key: TabKey; label: string }[] = [
  { key: 'budget', label: 'Budget' },
  { key: 'family', label: 'Family' },
];

export function TabBar({ activeTab, onSelectTab, onPressAdd }: TabBarProps) {
  const insets = useSafeAreaInsets();
  const { theme } = useTheme();
  const { colors, borders, radii, shadows, fonts, touchTarget } = theme;

  const renderIcon = (key: TabKey, color: string) => {
    switch (key) {
      case 'index':
        return <Home size={20} color={color} strokeWidth={2.5} />;
      case 'activity':
        return <ListOrdered size={20} color={color} strokeWidth={2.5} />;
      case 'budget':
        return <PiggyBank size={20} color={color} strokeWidth={2.5} />;
      case 'family':
        return <Users size={20} color={color} strokeWidth={2.5} />;
    }
  };

  const renderTab = (tab: { key: TabKey; label: string }) => {
    const focused = activeTab === tab.key;
    const textColor = focused ? colors.onAccent : colors.text;

    return (
      <Pressable
        key={tab.key}
        testID={`tab-${tab.key}`}
        accessibilityRole="tab"
        accessibilityState={{ selected: focused }}
        accessibilityLabel={tab.label}
        onPress={() => onSelectTab(tab.key)}
        style={[
          styles.tabItem,
          {
            minHeight: touchTarget.minSize,
            backgroundColor: focused ? colors.yellow : 'transparent',
            borderColor: focused ? colors.border : 'transparent',
            borderWidth: focused ? borders.thin : 0,
            borderRadius: radii.md,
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
      style={[
        styles.container,
        {
          backgroundColor: colors.background,
          borderTopColor: colors.border,
          borderTopWidth: borders.thick,
          paddingBottom: Math.max(insets.bottom, 8),
        },
      ]}
    >
      <View style={styles.row}>
        {LEFT_TABS.map(renderTab)}

        <View style={styles.addWrapper}>
          <View
            pointerEvents="none"
            style={[
              styles.addShadow,
              {
                backgroundColor: colors.shadow,
                borderRadius: radii.md,
                top: shadows.offsetY,
                left: shadows.offsetX,
                right: -shadows.offsetX,
                bottom: -shadows.offsetY,
              },
            ]}
          />
          <Pressable
            testID="tab-add-button"
            accessibilityRole="button"
            accessibilityLabel="Add entry"
            onPress={onPressAdd}
            style={({ pressed }) => [
              styles.addButton,
              {
                minWidth: touchTarget.minSize,
                minHeight: touchTarget.minSize,
                backgroundColor: colors.yellow,
                borderColor: colors.border,
                borderWidth: borders.thick,
                borderRadius: radii.md,
                transform: pressed
                  ? [{ translateX: shadows.offsetX }, { translateY: shadows.offsetY }]
                  : [{ translateX: 0 }, { translateY: 0 }],
              },
            ]}
          >
            <Plus size={28} color={colors.onAccent} strokeWidth={3} />
          </Pressable>
        </View>

        {RIGHT_TABS.map(renderTab)}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingTop: 8,
    paddingHorizontal: 8,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 6,
    paddingHorizontal: 4,
    gap: 2,
  },
  tabLabel: {
    fontSize: 12,
  },
  addWrapper: {
    position: 'relative',
    marginHorizontal: 4,
    marginRight: 8,
    marginBottom: 4,
  },
  addShadow: {
    position: 'absolute',
  },
  addButton: {
    width: 58,
    height: 58,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
