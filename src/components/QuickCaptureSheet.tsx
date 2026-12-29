import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import {
  Banknote,
  Camera,
  FileSpreadsheet,
  Image as ImageIcon,
  Lock,
  MessageSquare,
  MessageSquareText,
  Split,
  Zap,
} from 'lucide-react-native';
import { useTheme } from '../theme/ThemeProvider';
import type { QuickTemplate } from '../types/database';
import { BottomSheet } from './BottomSheet';

export type CaptureAction =
  | 'cash'
  | 'split'
  | 'private'
  | 'bill'
  | 'screenshot'
  | 'text'
  | 'statement'
  | 'sms';

export interface QuickCaptureSheetProps {
  visible: boolean;
  onClose: () => void;
  onSelectAction: (action: CaptureAction, label: string) => void;
  templates?: QuickTemplate[];
  onSelectTemplate?: (template: QuickTemplate) => void;
}

interface QuickActionDef {
  key: CaptureAction;
  label: string;
  icon: (color: string) => React.ReactNode;
}

const ROW_1: QuickActionDef[] = [
  { key: 'cash', label: 'Expense', icon: (c) => <Banknote size={20} color={c} strokeWidth={2} /> },
  { key: 'split', label: 'Split', icon: (c) => <Split size={20} color={c} strokeWidth={2} /> },
  { key: 'private', label: 'Private', icon: (c) => <Lock size={20} color={c} strokeWidth={2} /> },
];

const ROW_2: QuickActionDef[] = [
  { key: 'bill', label: 'Scan bill', icon: (c) => <Camera size={20} color={c} strokeWidth={2} /> },
  { key: 'screenshot', label: 'Screenshot', icon: (c) => <ImageIcon size={20} color={c} strokeWidth={2} /> },
  { key: 'text', label: 'Text entry', icon: (c) => <MessageSquareText size={20} color={c} strokeWidth={2} /> },
];

const ROW_3: QuickActionDef[] = [
  { key: 'statement', label: 'Statement', icon: (c) => <FileSpreadsheet size={20} color={c} strokeWidth={2} /> },
  { key: 'sms', label: 'Bank SMS', icon: (c) => <MessageSquare size={20} color={c} strokeWidth={2} /> },
];

export function QuickCaptureSheet({
  visible,
  onClose,
  onSelectAction,
  templates,
  onSelectTemplate,
}: QuickCaptureSheetProps) {
  const { theme } = useTheme();
  const { colors, fonts, radii, spacing } = theme;

  const renderTile = (item: QuickActionDef, accent = false) => (
    <Pressable
      key={item.key}
      testID={`quick-add-${item.key}`}
      accessibilityRole="button"
      accessibilityLabel={item.label}
      onPress={() => onSelectAction(item.key, item.label)}
      style={({ pressed }) => [
        styles.tile,
        {
          backgroundColor: accent ? colors.softPrimary : colors.background,
          borderColor: accent ? colors.primary : colors.border,
          borderRadius: radii.lg,
          opacity: pressed ? 0.78 : 1,
        },
      ]}
    >
      <View
        style={[
          styles.iconCircle,
          { backgroundColor: accent ? colors.primary : colors.surfaceAlt },
        ]}
      >
        {item.icon(accent ? '#FFFFFF' : colors.primary)}
      </View>
      <Text
        numberOfLines={1}
        style={[
          styles.tileLabel,
          {
            color: colors.text,
            fontFamily: fonts.semibold,
          },
        ]}
      >
        {item.label}
      </Text>
    </Pressable>
  );

  return (
    <BottomSheet visible={visible} title="Add expense" onClose={onClose} testID="quick-capture-sheet">
      <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 420 }}>
        <View style={{ gap: spacing.sm, paddingBottom: spacing.xs }}>
          <View style={styles.row3}>{ROW_1.map((item) => renderTile(item, true))}</View>
          <View style={styles.row3}>{ROW_2.map((item) => renderTile(item, false))}</View>
          <View style={styles.row2}>{ROW_3.map((item) => renderTile(item, false))}</View>

          {templates && templates.length > 0 && onSelectTemplate ? (
            <View style={{ gap: 6, marginTop: 4 }}>
              <Text style={[styles.sectionEyebrow, { color: colors.textMuted, fontFamily: fonts.bold }]}>
                FREQUENTLY USED
              </Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                {templates.slice(0, 4).map((t) => (
                  <Pressable
                    key={t.id}
                    onPress={() => onSelectTemplate(t)}
                    style={[
                      styles.tplPill,
                      {
                        backgroundColor: colors.surfaceAlt,
                        borderColor: colors.border,
                        borderRadius: 999,
                      },
                    ]}
                  >
                    <Zap size={13} color={colors.primary} />
                    <Text style={[styles.tplText, { color: colors.text, fontFamily: fonts.semibold }]}>
                      {t.label} · ₹{Number(t.amount).toFixed(0)}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>
            </View>
          ) : null}
        </View>
      </ScrollView>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  row3: { flexDirection: 'row', gap: 10 },
  row2: { flexDirection: 'row', gap: 10 },
  tile: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    paddingHorizontal: 6,
    borderWidth: 1,
    gap: 8,
    minHeight: 82,
  },
  iconCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileLabel: { fontSize: 13 },
  sectionEyebrow: { fontSize: 11, letterSpacing: 0.6 },
  tplPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
  },
  tplText: { fontSize: 12 },
});
