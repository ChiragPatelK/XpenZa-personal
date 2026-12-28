import React from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { useTheme } from '../theme/ThemeProvider';

export type CardTone = 'surface' | 'yellow' | 'blue' | 'pink' | 'green' | 'red' | 'wallet';

export interface CardProps {
  children: React.ReactNode;
  tone?: CardTone;
  padded?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export function Card({
  children,
  tone = 'surface',
  padded = true,
  style,
  testID,
}: CardProps) {
  const { theme } = useTheme();
  const { colors, borders, radii, spacing } = theme;

  const bgMap: Record<CardTone, string> = {
    surface: colors.surface,
    yellow: colors.yellow,
    blue: colors.blue,
    pink: colors.pink,
    green: colors.green,
    red: colors.red,
    wallet: colors.walletCard,
  };

  return (
    <View
      testID={testID}
      style={[
        styles.card,
        {
          backgroundColor: bgMap[tone],
          borderColor: tone === 'surface' ? colors.border : 'transparent',
          borderWidth: tone === 'surface' ? borders.thin : 0,
          borderRadius: tone === 'wallet' ? radii.xl : radii.lg,
          padding: padded ? spacing.lg : 0,
          shadowColor: colors.shadow,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    overflow: 'hidden',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
});
