import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { X } from 'lucide-react-native';
import { useTheme } from '../theme/ThemeProvider';

export type ToastTone = 'green' | 'red' | 'yellow' | 'blue';

export interface ToastProps {
  visible: boolean;
  message: string;
  tone?: ToastTone;
  actionLabel?: string;
  onAction?: () => void;
  onDismiss: () => void;
  testID?: string;
}

export function Toast({
  visible,
  message,
  tone = 'green',
  actionLabel,
  onAction,
  onDismiss,
  testID,
}: ToastProps) {
  const { theme } = useTheme();
  const { colors, borders, radii, shadows, fonts, touchTarget } = theme;

  if (!visible) return null;

  return (
    <View testID={testID} style={styles.wrapper}>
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
          },
        ]}
      />
      <View
        style={[
          styles.toast,
          {
            minHeight: touchTarget.minSize,
            backgroundColor: colors[tone],
            borderColor: colors.border,
            borderWidth: borders.thick,
            borderRadius: radii.md,
          },
        ]}
      >
        <Text style={[styles.message, { color: colors.onAccent, fontFamily: fonts.bold }]}>
          {message}
        </Text>
        {actionLabel && onAction ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={actionLabel}
            onPress={onAction}
            style={[
              styles.actionBtn,
              {
                minHeight: touchTarget.minSize,
                minWidth: touchTarget.minSize,
                borderColor: colors.border,
                borderWidth: borders.thin,
                borderRadius: radii.sm,
                backgroundColor: colors.surface,
              },
            ]}
          >
            <Text style={[styles.actionText, { color: colors.text, fontFamily: fonts.bold }]}>
              {actionLabel}
            </Text>
          </Pressable>
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Dismiss notification"
          onPress={onDismiss}
          style={[
            styles.closeBtn,
            {
              minHeight: touchTarget.minSize,
              minWidth: touchTarget.minSize,
            },
          ]}
        >
          <X size={20} color={colors.onAccent} strokeWidth={2.5} />
        </Pressable>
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
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 14,
    paddingRight: 4,
  },
  message: {
    flex: 1,
    fontSize: 14,
    paddingVertical: 10,
  },
  actionBtn: {
    paddingHorizontal: 12,
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 8,
  },
  actionText: {
    fontSize: 13,
  },
  closeBtn: {
    justifyContent: 'center',
    alignItems: 'center',
  },
});
