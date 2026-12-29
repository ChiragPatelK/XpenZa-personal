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
  const { colors, borders, radii, fonts, touchTarget } = theme;

  const bgMap: Record<ButtonVariant, string> = {
    primary: colors.primary,
    secondary: colors.softPrimary,
    blue: colors.blue,
    pink: colors.pink,
    green: colors.green,
    red: colors.red,
    surface: colors.surface,
  };

  const isColored = variant !== 'surface';
  const textColor =
    variant === 'secondary'
      ? colors.primary
      : isColored
        ? colors.onAccent
        : colors.text;
  const isDisabled = disabled || loading;

  return (
    <View style={[styles.wrapper, fullWidth && styles.fullWidth, style]}>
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
            borderColor: variant === 'surface' ? colors.border : 'transparent',
            borderWidth: variant === 'surface' ? borders.thin : 0,
            borderRadius: radii.md,
            opacity: isDisabled ? 0.55 : pressed ? 0.88 : 1,
            transform: pressed && !isDisabled ? [{ scale: 0.985 }] : [{ scale: 1 }],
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
