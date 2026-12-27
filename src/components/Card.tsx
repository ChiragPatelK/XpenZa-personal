import React from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { useTheme } from '../theme/ThemeProvider';

export type CardTone = 'surface' | 'yellow' | 'blue' | 'pink' | 'green' | 'red';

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
  const { colors, borders, radii, shadows, spacing } = theme;

  const bgMap: Record<CardTone, string> = {
    surface: colors.surface,
    yellow: colors.yellow,
    blue: colors.blue,
    pink: colors.pink,
    green: colors.green,
    red: colors.red,
  };

  return (
    <View testID={testID} style={[styles.wrapper, style]}>
      <View
        pointerEvents="none"
        style={[
          styles.shadowLayer,
          {
            backgroundColor: colors.shadow,
            borderRadius: radii.lg,
            top: shadows.offsetY,
            left: shadows.offsetX,
            right: -shadows.offsetX,
            bottom: -shadows.offsetY,
          },
        ]}
      />
      <View
        style={[
          styles.card,
          {
            backgroundColor: bgMap[tone],
            borderColor: colors.border,
            borderWidth: borders.thick,
            borderRadius: radii.lg,
            padding: padded ? spacing.lg : 0,
          },
        ]}
      >
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'relative',
    marginRight: 4,
    marginBottom: 4,
  },
  shadowLayer: {
    position: 'absolute',
  },
  card: {
    overflow: 'hidden',
  },
});
