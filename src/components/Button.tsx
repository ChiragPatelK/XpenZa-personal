import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from 'react-native';
import { useTheme } from '../theme/ThemeProvider';

export type ButtonVariant = 'primary' | 'secondary' | 'blue' | 'pink' | 'green' | 'red' | 'surface';

export interface ButtonProps {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  disabled?: boolean;
  loading?: boolean;
  fullWidth?: boolean;
  icon?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export function Button({
  label,
  onPress,
  variant = 'primary',
  disabled = false,
  loading = false,
  fullWidth = false,
  icon,
  style,
  testID,
}: ButtonProps) {
  const { theme } = useTheme();
  const { colors, borders, radii, shadows, fonts, touchTarget } = theme;

  const bgMap: Record<ButtonVariant, string> = {
    primary: colors.yellow,
    secondary: colors.surfaceAlt,
    blue: colors.blue,
    pink: colors.pink,
    green: colors.green,
    red: colors.red,
    surface: colors.surface,
  };

  const isColored = variant !== 'secondary' && variant !== 'surface';
  const textColor = isColored ? colors.onAccent : colors.text;
  const isDisabled = disabled || loading;

  return (
    <View style={[styles.wrapper, fullWidth && styles.fullWidth, style]}>
      <View
        pointerEvents="none"
        style={[
          styles.shadowLayer,
          {
            backgroundColor: colors.shadow,
            borderRadius: radii.md,
            top: shadows.offsetY,
            left: shadows.offsetX,
            right: -shadows.offsetX,
            bottom: -shadows.offsetY,
            opacity: isDisabled ? 0.35 : 1,
          },
        ]}
      />
      <Pressable
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ disabled: isDisabled, busy: loading }}
        disabled={isDisabled}
        onPress={onPress}
        style={({ pressed }) => [
          styles.button,
          {
            minHeight: touchTarget.minSize,
            backgroundColor: bgMap[variant],
            borderColor: colors.border,
            borderWidth: borders.thick,
            borderRadius: radii.md,
            opacity: isDisabled ? 0.6 : 1,
            transform: pressed && !isDisabled
              ? [{ translateX: shadows.offsetX }, { translateY: shadows.offsetY }]
              : [{ translateX: 0 }, { translateY: 0 }],
          },
        ]}
      >
        {loading ? (
          <ActivityIndicator color={textColor} size="small" />
        ) : (
          <View style={styles.content}>
            {icon ? <View style={styles.icon}>{icon}</View> : null}
            <Text
              style={[
                styles.label,
                {
                  color: textColor,
                  fontFamily: fonts.bold,
                },
              ]}
            >
              {label}
            </Text>
          </View>
        )}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'relative',
    alignSelf: 'flex-start',
    marginRight: 4,
    marginBottom: 4,
  },
  fullWidth: {
    alignSelf: 'stretch',
  },
  shadowLayer: {
    position: 'absolute',
  },
  button: {
    paddingHorizontal: 18,
    paddingVertical: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  icon: {
    marginRight: 8,
  },
  label: {
    fontSize: 16,
    letterSpacing: 0.2,
  },
});
