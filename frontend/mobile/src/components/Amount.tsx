import React from 'react';
import { StyleProp, Text, TextStyle } from 'react-native';
import { useTheme } from '../theme/ThemeProvider';

export type AmountSize = 'hero' | 'lg' | 'md' | 'sm';
export type AmountPolarity = 'neutral' | 'expense' | 'income';

export interface AmountProps {
  value: number;
  size?: AmountSize;
  polarity?: AmountPolarity;
  showSign?: boolean;
  onAccentBackground?: boolean;
  style?: StyleProp<TextStyle>;
  testID?: string;
}

export function formatInr(value: number, showSign = false, polarity: AmountPolarity = 'neutral'): string {
  const abs = Math.abs(value);
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: abs % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(abs);

  const prefix =
    showSign || value < 0
      ? polarity === 'expense' || value < 0
        ? '−'
        : polarity === 'income'
          ? '+'
          : ''
      : '';

  return `${prefix}₹${formatted}`;
}

export function Amount({
  value,
  size = 'md',
  polarity = 'neutral',
  showSign = false,
  onAccentBackground = false,
  style,
  testID,
}: AmountProps) {
  const { theme, hideAmounts } = useTheme();
  const { colors, fonts } = theme;

  const fontSizeMap: Record<AmountSize, number> = {
    hero: 36,
    lg: 26,
    md: 17,
    sm: 14,
  };

  const color = onAccentBackground
    ? colors.walletCardText
    : polarity === 'expense'
      ? colors.red
      : polarity === 'income'
        ? colors.green
        : colors.text;

  return (
    <Text
      testID={testID}
      accessibilityLabel={hideAmounts ? 'Amount hidden' : undefined}
      numberOfLines={1}
      adjustsFontSizeToFit
      style={[
        {
          color,
          fontFamily: fonts.bold,
          fontSize: fontSizeMap[size],
          lineHeight: fontSizeMap[size] * 1.15,
          fontVariant: ['tabular-nums'],
        },
        style,
      ]}
    >
      {hideAmounts ? '₹••••••' : formatInr(value, showSign, polarity)}
    </Text>
  );
}
