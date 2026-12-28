import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  Banknote,
  Camera,
  FileSpreadsheet,
  Image as ImageIcon,
  MessageSquareText,
} from 'lucide-react-native';
import { useTheme } from '../theme/ThemeProvider';
import { BottomSheet } from './BottomSheet';
import { Button, ButtonVariant } from './Button';

export type CaptureAction = 'cash' | 'text' | 'bill' | 'screenshot' | 'sms' | 'statement';

export interface QuickCaptureSheetProps {
  visible: boolean;
  onClose: () => void;
  onSelectAction: (action: CaptureAction, label: string) => void;
}

const ACTIONS: {
  key: CaptureAction;
  label: string;
  subtitle: string;
  variant: ButtonVariant;
  icon: (color: string) => React.ReactNode;
}[] = [
  {
    key: 'cash',
    label: 'Cash',
    subtitle: 'Add a manual expense or quick template',
    variant: 'primary',
    icon: (c) => <Banknote size={20} color={c} strokeWidth={2.5} />,
  },
  {
    key: 'text',
    label: 'Text',
    subtitle: 'Type in English, Hindi, or Hinglish',
    variant: 'blue',
    icon: (c) => <MessageSquareText size={20} color={c} strokeWidth={2.5} />,
  },
  {
    key: 'bill',
    label: 'Scan bill',
    subtitle: 'Camera or gallery receipt split',
    variant: 'green',
    icon: (c) => <Camera size={20} color={c} strokeWidth={2.5} />,
  },
  {
    key: 'screenshot',
    label: 'Share a screenshot',
    subtitle: 'How to share from any payment app',
    variant: 'pink',
    icon: (c) => <ImageIcon size={20} color={c} strokeWidth={2.5} />,
  },
  {
    key: 'sms',
    label: 'Sync bank SMS',
    subtitle: 'Read recent bank & UPI alerts',
    variant: 'primary',
    icon: (c) => <MessageSquareText size={20} color={c} strokeWidth={2.5} />,
  },
  {
    key: 'statement',
    label: 'Import statement',
    subtitle: 'Upload bank PDF or CSV',
    variant: 'surface',
    icon: (c) => <FileSpreadsheet size={20} color={c} strokeWidth={2.5} />,
  },
];

export function QuickCaptureSheet({
  visible,
  onClose,
  onSelectAction,
}: QuickCaptureSheetProps) {
  const { theme } = useTheme();
  const { colors, fonts, spacing } = theme;

  return (
    <BottomSheet visible={visible} title="Add entry" onClose={onClose} testID="quick-capture-sheet">
      <View style={{ gap: spacing.md }}>
        {ACTIONS.map((item) => {
          const iconColor = item.variant === 'surface' ? colors.text : colors.onAccent;
          return (
            <View key={item.key} style={styles.itemBlock}>
              <Button
                label={item.label}
                variant={item.variant}
                fullWidth
                icon={item.icon(iconColor)}
                onPress={() => onSelectAction(item.key, item.label)}
              />
              <Text style={[styles.subtitle, { color: colors.textMuted, fontFamily: fonts.regular }]}>
                {item.subtitle}
              </Text>
            </View>
          );
        })}
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  itemBlock: {
    gap: 4,
  },
  subtitle: {
    fontSize: 13,
    paddingLeft: 4,
  },
});
