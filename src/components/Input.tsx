import React, { useState } from 'react';
import {
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  View,
  ViewStyle,
} from 'react-native';
import { useTheme } from '../theme/ThemeProvider';

export interface InputProps extends TextInputProps {
  label?: string;
  error?: string;
  hint?: string;
  leftElement?: React.ReactNode;
  rightElement?: React.ReactNode;
  containerStyle?: StyleProp<ViewStyle>;
}

export function Input({
  label,
  error,
  hint,
  leftElement,
  rightElement,
  containerStyle,
  style,
  onFocus,
  onBlur,
  ...rest
}: InputProps) {
  const { theme } = useTheme();
  const { colors, borders, radii, fonts, touchTarget } = theme;
  const [focused, setFocused] = useState(false);

  const borderColor = error ? colors.red : focused ? colors.blue : colors.border;

  return (
    <View style={[styles.container, containerStyle]}>
      {label ? (
        <Text style={[styles.label, { color: colors.text, fontFamily: fonts.bold }]}>
          {label}
        </Text>
      ) : null}
      <View
        style={[
          styles.fieldWrapper,
          {
            minHeight: touchTarget.minSize,
            backgroundColor: colors.surface,
            borderColor,
            borderWidth: borders.thick,
            borderRadius: radii.md,
          },
        ]}
      >
        {leftElement ? <View style={styles.adornment}>{leftElement}</View> : null}
        <TextInput
          placeholderTextColor={colors.textMuted}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          style={[
            styles.input,
            {
              color: colors.text,
              fontFamily: fonts.medium,
            },
            style,
          ]}
          {...rest}
        />
        {rightElement ? <View style={styles.adornment}>{rightElement}</View> : null}
      </View>
      {error ? (
        <Text style={[styles.helper, { color: colors.red, fontFamily: fonts.semibold }]}>
          {error}
        </Text>
      ) : hint ? (
        <Text style={[styles.helper, { color: colors.textMuted, fontFamily: fonts.regular }]}>
          {hint}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
  },
  label: {
    fontSize: 14,
    marginBottom: 6,
  },
  fieldWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
  },
  adornment: {
    marginHorizontal: 4,
  },
  input: {
    flex: 1,
    fontSize: 16,
    paddingVertical: 12,
  },
  helper: {
    fontSize: 13,
    marginTop: 6,
  },
});
