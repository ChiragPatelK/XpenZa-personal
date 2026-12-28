import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  Banknote,
  Camera,
  ChevronRight,
  FileSpreadsheet,
  Image as ImageIcon,
  MessageSquareText,
} from 'lucide-react-native';
import { useTheme } from '../theme/ThemeProvider';
import { BottomSheet } from './BottomSheet';

export type CaptureAction = 'cash' | 'income' | 'text' | 'bill' | 'screenshot' | 'sms' | 'statement';

export interface QuickCaptureSheetProps {
  visible: boolean;
  onClose: () => void;
  onSelectAction: (action: CaptureAction, label: string) => void;
}

const ACTIONS: {
  key: CaptureAction;
  label: string;
  subtitle: string;
  icon: (color: string) => React.ReactNode;
}[] = [
  {
    key: 'cash',
    label: 'Add expense',
    subtitle: '3-tap quick entry',
    icon: (c) => <Banknote size={20} color={c} strokeWidth={2} />,
  },
  {
    key: 'income',
    label: 'Add income',
    subtitle: 'Salary, bonus, or family income',
    icon: (c) => <Banknote size={20} color={c} strokeWidth={2} />,
  },
  {
    key: 'bill',
    label: 'Scan receipt',
    subtitle: 'Camera or gallery bill split',
    icon: (c) => <Camera size={20} color={c} strokeWidth={2} />,
  },
  {
    key: 'screenshot',
    label: 'Import screenshot',
    subtitle: 'Share from any UPI app',
    icon: (c) => <ImageIcon size={20} color={c} strokeWidth={2} />,
  },
  {
    key: 'text',
    label: 'Paste transaction text',
    subtitle: 'English, Hindi, or Hinglish',
    icon: (c) => <MessageSquareText size={20} color={c} strokeWidth={2} />,
  },
  {
    key: 'statement',
    label: 'Import statement',
    subtitle: 'PDF or CSV bank statement',
    icon: (c) => <FileSpreadsheet size={20} color={c} strokeWidth={2} />,
  },
  {
    key: 'sms',
    label: 'Sync bank SMS',
    subtitle: 'Read recent bank & UPI alerts',
    icon: (c) => <MessageSquareText size={20} color={c} strokeWidth={2} />,
  },
];

export function QuickCaptureSheet({
  visible,
  onClose,
  onSelectAction,
}: QuickCaptureSheetProps) {
  const { theme } = useTheme();
  const { colors, fonts, radii, touchTarget } = theme;

  return (
    <BottomSheet visible={visible} title="Add entry" onClose={onClose} testID="quick-capture-sheet">
      <View
        style={[
          styles.group,
          {
            backgroundColor: colors.background,
            borderColor: colors.border,
            borderRadius: radii.lg,
          },
        ]}
      >
        {ACTIONS.map((item, idx) => (
          <Pressable
            key={item.key}
            accessibilityRole="button"
            accessibilityLabel={item.label}
            onPress={() => onSelectAction(item.key, item.label)}
            style={({ pressed }) => [
              styles.row,
              {
                minHeight: touchTarget.minSize,
                borderTopWidth: idx > 0 ? 1 : 0,
                borderTopColor: colors.border,
                opacity: pressed ? 0.7 : 1,
              },
            ]}
          >
            <View style={[styles.iconBadge, { backgroundColor: colors.walletCardAlt }]}>
              {item.icon(colors.primary)}
            </View>
            <View style={styles.textCol}>
              <Text style={[styles.label, { color: colors.text, fontFamily: fonts.bold }]}>
                {item.label}
              </Text>
              <Text style={[styles.subtitle, { color: colors.textMuted, fontFamily: fonts.regular }]}>
                {item.subtitle}
              </Text>
            </View>
            <ChevronRight size={18} color={colors.textMuted} strokeWidth={2} />
          </Pressable>
        ))}
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  group: {
    borderWidth: 1,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 12,
  },
  iconBadge: {
    width: 38,
    height: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textCol: {
    flex: 1,
  },
  label: {
    fontSize: 16,
  },
  subtitle: {
    fontSize: 13,
    marginTop: 1,
  },
});
