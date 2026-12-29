import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../theme/ThemeProvider';
import { Button } from './Button';
import { Card } from './Card';

export interface EmptyStateProps {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  icon?: React.ReactNode;
  testID?: string;
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
  icon,
  testID,
}: EmptyStateProps) {
  const { theme } = useTheme();
  const { colors, fonts, spacing } = theme;

  return (
    <Card testID={testID} tone="surface">
      <View style={styles.container}>
        {icon ? (
          <View
            style={[
              styles.iconBox,
              {
                backgroundColor: colors.yellow,
                borderColor: colors.border,
                borderWidth: theme.borders.thin,
                borderRadius: theme.radii.md,
              },
            ]}
          >
            {icon}
          </View>
        ) : null}
        <Text
          style={[
            styles.title,
            { color: colors.text, fontFamily: fonts.bold, marginTop: icon ? spacing.md : 0 },
          ]}
        >
          {title}
        </Text>
        <Text
          style={[
            styles.description,
            { color: colors.textMuted, fontFamily: fonts.regular, marginTop: spacing.xs },
          ]}
        >
          {description}
        </Text>
        {actionLabel && onAction ? (
          <View style={{ marginTop: spacing.lg }}>
            <Button label={actionLabel} onPress={onAction} variant="primary" />
          </View>
        ) : null}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'flex-start',
  },
  iconBox: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 18,
  },
  description: {
    fontSize: 14,
    lineHeight: 20,
  },
});
