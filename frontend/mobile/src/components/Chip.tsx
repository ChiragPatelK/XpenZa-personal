import React from 'react';
import { Pressable, StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { useTheme } from '../theme/ThemeProvider';

export type ChipTone = 'yellow' | 'blue' | 'pink' | 'green' | 'red';

export interface ChipProps {
  label: string;
  selected?: boolean;
  tone?: ChipTone;
  onPress?: () => void;
  icon?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export function Chip({
  label,
  selected = false,
  tone = 'yellow',
  onPress,
  icon,
  style,
  testID,
}: ChipProps) {
  const { theme } = useTheme();
  const { colors, borders, radii, fonts, touchTarget } = theme;

  const activeColor = tone === 'yellow' ? colors.yellow : tone === 'pink' ? colors.walletCardAlt : colors[tone];
  const backgroundColor = selected ? activeColor : colors.surface;
  const textColor = selected
    ? tone === 'yellow'
      ? '#171717'
      : tone === 'pink'
        ? colors.text
        : colors.onAccent
    : colors.text;

  return (
    <View style={[styles.wrapper, style]}>
      <Pressable
        testID={testID}
        accessibilityRole={onPress ? 'button' : 'text'}
        accessibilityState={onPress ? { selected } : undefined}
        disabled={!onPress}
        onPress={onPress}
        style={({ pressed }) => [
          styles.chip,
          {
            minHeight: touchTarget.minSize,
            minWidth: touchTarget.minSize,
            backgroundColor,
            borderColor: selected ? 'transparent' : colors.border,
            borderWidth: selected ? 0 : borders.thin,
            borderRadius: radii.md,
            opacity: pressed && onPress ? 0.85 : 1,
            transform: pressed && onPress ? [{ scale: 0.97 }] : [{ scale: 1 }],
          },
        ]}
      >
        {icon ? <View style={styles.icon}>{icon}</View> : null}
        <Text style={[styles.label, { color: textColor, fontFamily: fonts.bold }]}>
          {label}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'relative',
    alignSelf: 'flex-start',
    marginRight: 2,
    marginBottom: 2,
  },
  shadowLayer: {
    position: 'absolute',
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  icon: {
    marginRight: 6,
  },
  label: {
    fontSize: 14,
  },
});
