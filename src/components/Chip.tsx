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
  const { colors, borders, radii, shadows, fonts, touchTarget } = theme;

  const activeColor = colors[tone];
  const backgroundColor = selected ? activeColor : colors.surface;
  const textColor = selected ? colors.onAccent : colors.text;

  return (
    <View style={[styles.wrapper, style]}>
      {selected ? (
        <View
          pointerEvents="none"
          style={[
            styles.shadowLayer,
            {
              backgroundColor: colors.shadow,
              borderRadius: radii.md,
              top: shadows.smallOffsetY,
              left: shadows.smallOffsetX,
              right: -shadows.smallOffsetX,
              bottom: -shadows.smallOffsetY,
            },
          ]}
        />
      ) : null}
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
            borderColor: colors.border,
            borderWidth: borders.thin,
            borderRadius: radii.md,
            transform:
              pressed && onPress
                ? [{ translateX: shadows.smallOffsetX }, { translateY: shadows.smallOffsetY }]
                : [{ translateX: 0 }, { translateY: 0 }],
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
